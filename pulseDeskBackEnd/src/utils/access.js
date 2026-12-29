import { ApiError } from "./apiError.js";

export const ticketScope = (user) => {
  if (user.role === "customer") return { customer: user._id };
  if (user.role === "agent")
    return { $or: [{ assignedTo: user._id }, { assignedTo: null }, { customer: user._id }] };
  return {};
};
export const checkTicket = (ticket, user) => {
  if (!ticket) throw new ApiError(404, "Ticket not found");
  const owner = String(ticket.customer?._id) === String(user._id);
  if (
    !owner &&
    (user.role === "customer" ||
      (user.role === "agent" && ticket.assignedTo && String(ticket.assignedTo._id) !== String(user._id)))
  )
    throw new ApiError(403, "You no longer have access to this ticket");
};

// Broadcast a change signal only. Clients fetch the scoped view over HTTP.
export const changed = (io, ticket) => {
  io?.to("staff").emit("tickets:changed");
  io?.to(`user:${ticket.customer._id}`).emit("tickets:changed");
};
export const notify = (io, notification) =>
  io?.to(`user:${notification.user}`).emit("notification:created", notification);
