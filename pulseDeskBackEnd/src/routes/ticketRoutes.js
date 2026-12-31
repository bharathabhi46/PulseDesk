import operations from "../services/operations.js";
import { syncIncident } from "../services/major.js";
import express from "express";
import {
  attachment,
  assignTicket,
  createTicket,
  getAnalytics,
  getTicket,
  listTickets,
  updateTicket,
} from "../controllers/ticketController.js";
import { createMessage } from "../controllers/messageController.js";
import { authorize, protect } from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";

import Ticket from "../models/Ticket.js";
import { analyzeTicket } from "../services/aiService.js";
import { changed, ticketScope } from "../utils/access.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = express.Router();

router.use(protect);
router.use(operations);
router.get("/:id/files/:fileId", attachment);
router.get("/analytics", authorize("superadmin", "manager", "admin", "agent"), getAnalytics);
router.route("/").get(listTickets).post(upload.array("attachments", 5), createTicket);
router
  .route("/:id")
  .get(getTicket)
  .patch(authorize("superadmin", "manager", "admin", "agent"), updateTicket);
// Staff may refresh a legacy analysis without changing priority or ticket ownership.
router.post("/:id/analysis", authorize("superadmin", "admin", "manager", "agent"),
  asyncHandler(async (req, res) => {
    const filter = { _id: req.params.id, ...ticketScope(req.user) };
    const ticket = await Ticket.findOne(filter).select("title description updatedAt").lean();
    if (!ticket) throw new ApiError(404, "Ticket unavailable");
    const ai = await analyzeTicket(ticket);
    const updated = await Ticket.findOneAndUpdate(
      { ...filter, updatedAt: ticket.updatedAt }, { $set: { ai } },
      { new: true, runValidators: true, timestamps: false },
    );
    if (!updated) throw new ApiError(409, "Ticket changed. Refresh and try again.");
    changed(req.io, updated);
    res.sendStatus(204);
  }),
);

// Keep customer corrections separate from the staff workflow endpoint.
// Preserve the original submission in the conversation.
router.patch(
  "/:id/request",
  authorize("customer"),
  asyncHandler(async (req, res) => {
    const { title, description, updatedAt } = req.body;
    if (Object.keys(req.body).some((key) => !["title", "description", "updatedAt"].includes(key)))
      throw new ApiError(403, "Only the title and description can be edited");
    if (
      typeof title !== "string" || !title.trim() || title.length > 160 ||
      typeof description !== "string" || !description.trim() || description.length > 20000 ||
      typeof updatedAt !== "string" || !Number.isFinite(Date.parse(updatedAt))
    ) throw new ApiError(400, "Enter a title and description and reload if the ticket is outdated.");

    const filter = {
      _id: req.params.id, customer: req.user._id, status: "open",
      assignedTo: null, firstResponseAt: null, updatedAt: new Date(updatedAt),
    };
    const unavailable = () => new ApiError(409, "This request changed or is no longer editable. Refresh and add a reply instead.");
    if (!(await Ticket.exists(filter))) throw unavailable();
    const fields = { title: title.trim(), description: description.trim() };
    const ai = await analyzeTicket(fields);
    // Recheck ownership and state atomically after analysis.
    const ticket = await Ticket.findOneAndUpdate(filter, { $set: { ...fields, ai } },
      { new: true, runValidators: true });
    if (!ticket) throw unavailable();
    await syncIncident(ticket,req.io);
    changed(req.io, ticket);
    res.sendStatus(204);
  }),
);

router.patch("/:id/assign", authorize("superadmin", "manager", "admin", "agent"), assignTicket);
router.post("/:ticketId/messages", upload.array("attachments", 5), createMessage);

export default router;
