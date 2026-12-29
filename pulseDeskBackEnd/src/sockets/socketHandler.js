import { ticketScope } from "../utils/access.js";
import { verifyToken } from "../utils/jwt.js";
import User from "../models/User.js";
import Ticket from "../models/Ticket.js";
import { executeMessageCreation } from "../controllers/messageController.js";

export const registerSocketHandlers = (io) => {
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error("Unauthorized"));
      const decoded = verifyToken(token);
      const user = await User.findById(decoded.id);
      if (!user?.isActive || decoded.version !== user.sessionVersion) return next(new Error("Unauthorized"));
      socket.expires = decoded.exp;
      socket.user = user;
      next();
    } catch (error) {
      next(error);
    }
  });

  io.on("connection", (socket) => {
    const expiry = setTimeout(
      () => socket.disconnect(true),
      Math.min(2147483647, socket.expires * 1000 - Date.now()),
    );
    socket.once("disconnect", () => clearTimeout(expiry));
    socket.join(`user:${socket.user._id}`);

    // Support expanded staff roles
    const isStaff = ["superadmin", "admin", "manager", "agent"].includes(socket.user.role);
    if (isStaff) socket.join("staff");

    const allowed = async (id) =>
      typeof id === "string" &&
      /^[a-f0-9]{24}$/i.test(id) &&
      Ticket.exists({ _id: id, ...ticketScope(socket.user) }).catch(() => false);
    socket.on("ticket:join", async (id) => {
      if (await allowed(id)) socket.join(`ticket:${id}`);
    });
    socket.on("ticket:leave", (id) => socket.leave(`ticket:${id}`));
    socket.on("typing", async (payload) => {
      const { ticketId, isTyping } = payload || {};
      if (!(await allowed(ticketId))) return;
      socket.to(`ticket:${ticketId}`).emit("typing", {
        ticketId,
        user: { id: socket.user._id, name: socket.user.name, role: socket.user.role },
        isTyping,
      });
    });

    socket.on("message:send", async (payload) => {
      const { ticketId, body } = payload || {};
      if (typeof body !== "string" || !body.trim()) return;
      try {
        await executeMessageCreation({
          ticketId,
          sender: socket.user,
          body: body.trim(),
          attachments: [],
          isInternal: false,
          io,
        });
      } catch (err) {
        console.error("Socket message error:", err.message);
      }
    });
  });
};
