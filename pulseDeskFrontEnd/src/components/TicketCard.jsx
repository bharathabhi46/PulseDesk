import { Link } from "react-router-dom";
import { Badge } from "./Badge";
import { priorityClass, statusClass, formatDate } from "../utils/format";
import { Inbox } from "lucide-react";
export function TicketCard({ ticket: t }) {
  return (
    <Link className="ticketRow" to={"/tickets/" + t._id}>
      <div className="min-w-0">
        <strong className="block truncate">{t.title}</strong>
        <div className="truncate text-xs text-slate-500 mt-1">
          #{t._id.slice(-6).toUpperCase()} · {t.customer?.name} · {t.category}
        </div>
      </div>
      <Badge className={statusClass[t.status]}>{t.status}</Badge>
      <Badge className={priorityClass[t.priority]}>{t.priority}</Badge>
      <span className="text-slate-500 truncate text-xs">{t.assignedTo?.name || "Unassigned"}</span>
      <time className="text-slate-500 text-xs">{formatDate(t.updatedAt)}</time>
    </Link>
  );
}
export function TicketList({ tickets }) {
  return tickets.length ? (
    <div>
      <div className="ticketRow labels">
        <span>Subject</span>
        <span>Status</span>
        <span>Priority</span>
        <span>Owner</span>
        <span>Updated</span>
      </div>
      {tickets.map((ticket) => (
        <TicketCard ticket={ticket} key={ticket._id} />
      ))}
    </div>
  ) : (
    <div className="py-14 text-center text-slate-500">
      <Inbox size={30} className="mx-auto mb-3" />
      No tickets in this view
    </div>
  );
}
