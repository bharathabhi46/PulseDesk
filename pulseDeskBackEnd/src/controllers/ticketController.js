import { syncIncident } from "../services/major.js";
import { incidents } from "../services/incidentService.js";
import { changed, checkTicket, ticketScope, notify } from "../utils/access.js";
import Message from "../models/Message.js";
import Notification from "../models/Notification.js";
import Ticket from "../models/Ticket.js";
import User from "../models/User.js";
import { analyzeTicket } from "../services/aiService.js";
import { sendMail } from "../services/mailService.js";
import { downloadFile, retainFiles, uploadFiles } from "../services/uploadService.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const visible = (ticket, user) => {
  if (user.role !== "customer") return ticket;
  const item = ticket.toObject();
  delete item.ai;
  return item;
};
const ticketPopulate = [
  { path: "customer", select: "name role avatarUrl" },
  { path: "assignedTo", select: "name role avatarUrl" },
];

export const createTicket = asyncHandler(async (req, res) => {
  if (
    ![req.body.title, req.body.description].every((s) => typeof s === "string" && s.trim()) ||
    req.body.title.length > 160
  )
    throw new ApiError(400, "Provide a title (up to 160 characters) and description");
  const attachments = await uploadFiles(req.files);
  const ai = await analyzeTicket(req.body);
  const priority = req.body.priority || ai.detectedPriority || "medium";

  const ticket = await Ticket.create({
    title: req.body.title,
    description: req.body.description,
    category: req.body.category || "General",
    customer: req.user._id,
    priority,
    tags: req.body.tags
      ? String(req.body.tags)
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
      : [],
    attachments,
    ai,
  });

  await Message.create({
    ticket: ticket._id,
    sender: req.user._id,
    body: req.body.description,
    attachments,
  });

  await retainFiles(attachments);
  await syncIncident(ticket,req.io);
  const staff = await User.find({
    isActive: true,
    role: { $in: ["superadmin", "admin", "manager", "agent"] },
  });
  const notifications = await Notification.insertMany(
    staff.map((user) => ({
      user: user._id,
      title: "New support ticket",
      body: ticket.title,
      type: "ticket",
      link: `/tickets/${ticket._id}`,
    })),
  );

  notifications.forEach((n) => notify(req.io, n));
  changed(req.io, ticket);
  res.status(201).json({ success: true, ticket: visible(await ticket.populate(ticketPopulate), req.user) });
});

export const listTickets = asyncHandler(async (req, res) => {
  const query = ticketScope(req.user);
  if (req.query.status) query.status = req.query.status;
  if (req.query.priority) query.priority = req.query.priority;

  const tickets = await Ticket.find(query).populate(ticketPopulate).sort({ updatedAt: -1 });
  res.json({
    success: true,
    incidents: req.user.role === "customer" ? undefined : incidents(tickets),
    tickets: tickets.map((ticket) => visible(ticket, req.user)),
  });
});

export const getTicket = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id).populate(ticketPopulate);
  checkTicket(ticket, req.user);
  const messages = await Message.find({
    ticket: ticket._id,
    ...(req.user.role === "customer" ? { isInternal: { $ne: true } } : {}),
  })
    .populate("sender", "name role avatarUrl")
    .sort({ createdAt: 1 });

  res.json({ success: true, ticket: visible(ticket, req.user), messages });
});

export const updateTicket = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id);
  checkTicket(ticket, req.user);

  if (
    req.user.role === "agent" &&
    (req.body.status === "closed" || req.body.category !== undefined || req.body.tags !== undefined)
  )
    throw new ApiError(403, "Only supervisors can close or reclassify tickets");
  const allowed = ["status", "priority", "category", "tags"];
  allowed.forEach((field) => {
    if (req.body[field] !== undefined) ticket[field] = req.body[field];
  });

  if (req.body.status && !["resolved", "closed"].includes(req.body.status)) ticket.resolvedAt = undefined;
  if (req.body.status === "resolved" && !ticket.resolvedAt) ticket.resolvedAt = new Date();
  await ticket.save();
  if (req.body.category !== undefined || req.body.status==="open") await syncIncident(ticket,req.io);

  const populated = await ticket.populate(ticketPopulate);
  changed(req.io, ticket);

  if (ticket.assignedTo) {
    const notification = await Notification.create({
      user: ticket.assignedTo,
      title: "Ticket updated",
      body: ticket.title,
      type: "ticket",
      link: `/tickets/${ticket._id}`,
    });
    notify(req.io, notification);
  }

  res.json({ success: true, ticket: populated });
});

export const assignTicket = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id);
  checkTicket(ticket, req.user);

  const id = req.body.agentId;
  if (id !== null && (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)))
    throw new ApiError(400, "Choose a valid assignee");
  if (req.user.role === "agent") {
    if ((id && id !== req.user.id) || (ticket.assignedTo && String(ticket.assignedTo) !== req.user.id))
      throw new ApiError(403, "Agents can only claim or release their own work");
    ticket.$where = { assignedTo: ticket.assignedTo || null };
  }
  if (!req.body.agentId) {
    ticket.assignedTo = null;
    await ticket.save();
    const populated = await ticket.populate(ticketPopulate);
    changed(req.io, ticket);
    return res.json({ success: true, ticket: populated });
  }

  const agent = await User.findOne({
    _id: req.body.agentId,
    isActive: true,
    role: req.user.role === "manager" ? "agent" : { $in: ["superadmin", "admin", "manager", "agent"] },
  });
  if (!agent) throw new ApiError(400, "Assigned user must be a staff member");

  ticket.assignedTo = agent._id;
  ticket.status = ticket.status === "open" ? "in_progress" : ticket.status;
  await ticket.save();

  const notification = await Notification.create({
    user: agent._id,
    title: "Ticket assigned to you",
    body: ticket.title,
    type: "assignment",
    link: `/tickets/${ticket._id}`,
  });

  notify(req.io, notification);
  void sendMail({
    to: agent.email,
    subject: `PulseDesk assignment: ${ticket.title}`,
    html: `<p>You have been assigned a support ticket. Open PulseDesk to review it.</p>`,
  }).catch(() => console.warn("Assignment email unavailable"));

  const populated = await ticket.populate(ticketPopulate);
  changed(req.io, ticket);
  res.json({ success: true, ticket: populated });
});

export const getAnalytics = asyncHandler(async (req, res) => {
  const scope = { $match: ticketScope(req.user) };
  const [statusMetrics, priorityMetrics, sentimentMetrics, totals] = await Promise.all([
    Ticket.aggregate([scope, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    Ticket.aggregate([scope, { $group: { _id: "$priority", count: { $sum: 1 } } }]),
    Ticket.aggregate([scope, { $group: { _id: "$ai.sentiment.label", count: { $sum: 1 } } }]),
    Ticket.aggregate([
      scope,
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          open: { $sum: { $cond: [{ $eq: ["$status", "open"] }, 1, 0] } },
          resolved: { $sum: { $cond: [{ $eq: ["$status", "resolved"] }, 1, 0] } },
          avgResponseMs: {
            $avg: {
              $cond: [
                { $and: ["$firstResponseAt", "$createdAt"] },
                { $subtract: ["$firstResponseAt", "$createdAt"] },
                null,
              ],
            },
          },
        },
      },
    ]),
  ]);

  res.json({
    success: true,
    analytics: {
      totals: totals[0] || { total: 0, open: 0, resolved: 0, avgResponseMs: 0 },
      byStatus: statusMetrics,
      byPriority: priorityMetrics,
      bySentiment: sentimentMetrics,
    },
  });
});

export const attachment = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id);
  checkTicket(ticket, req.user);
  const { fileId } = req.params;
  const message = await Message.findOne({
    ticket: ticket._id,
    isInternal: { $ne: true },
    "attachments.publicId": fileId,
  });
  const file = [...ticket.attachments, ...(message?.attachments || [])].find((f) => f.publicId === fileId);
  if (!file) throw new ApiError(404, "File not found");
  await downloadFile(file, res);
});
