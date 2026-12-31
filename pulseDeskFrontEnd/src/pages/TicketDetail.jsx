import { Guidance } from "./Intelligence";
import { useFeed } from "../hooks/useFeed";
import { Bot, Paperclip, Send, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { http } from "../api/http";
import { Badge } from "../components/Badge";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../hooks/useSocket";
import { formatDate, priorityClass, statusClass } from "../utils/format";

export const TicketDetail = () => {
  const { id } = useParams();
  const { isStaff, user } = useAuth();
  const socket = useSocket();
  const { data, error } = useFeed(`/tickets/${id}`);
  const { ticket, messages } = data || {};
  const [failure, fail] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [internal, setInternal] = useState(false);
  const [reply, setReply] = useState("");
  const [files, setFiles] = useState([]);
  const [typing, setTyping] = useState(null);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [staffList, setStaffList] = useState([]);

  useEffect(() => {
    if (isStaff && user.role !== "agent") {
      http
        .get("/auth/users")
        .then(({ data }) => {
          const staff = data.users.filter(
            (u) => u.isActive && ["superadmin", "admin", "manager", "agent"].includes(u.role),
          );
          setStaffList(staff);
        })
        .catch((err) => console.error("Failed to load staff list", err));
    }
  }, [isStaff, user.role]);

  useEffect(() => {
    if (!socket) return;
    const join = () => socket.emit("ticket:join", id);
    if (socket.connected) join();
    let timer;
    const onTyping = (e) => {
      if (e.ticketId !== id) return;
      clearTimeout(timer);
      setTyping(e.isTyping ? e.user.name : null);
      timer = setTimeout(() => setTyping(null), 3000);
    };
    socket.on("connect", join);
    socket.on("typing", onTyping);
    return () => {
      clearTimeout(timer);
      socket.off("connect", join);
      socket.off("typing", onTyping);
      socket.emit("ticket:leave", id);
    };
  }, [socket, id]);
  useEffect(() => {
    const thread = document.getElementById("thread");
    if (thread) thread.scrollTop = thread.scrollHeight;
  }, [messages?.length]);
  async function save(action) {
    fail("");
    try {
      await action();
      window.dispatchEvent(new Event("tickets:changed"));
      return true;
    } catch (err) {
      fail(err.response?.data?.message || "Unable to save changes. Try again.");
      return false;
    }
  }
  async function download(event, file) {
    if (file.url) return;
    event.preventDefault();
    fail("");
    try {
      const { data } = await http.get("/tickets/" + id + "/files/" + encodeURIComponent(file.publicId), {
        responseType: "blob",
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(data);
      a.download = file.originalName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      fail("Download failed. Check your ticket access and try again.");
    }
  }
  const sendReply = async (event) => {
    event.preventDefault();
    if (sending || (!reply.trim() && !files.length)) return;
    setSending(true);
    const payload = new FormData();
    payload.append("body", reply);
    if (isStaff && internal) payload.append("isInternal", "true");
    files.forEach((f) => payload.append("attachments", f));
    if (await save(() => http.post(`/tickets/${id}/messages`, payload, { timeout: 120000 }))) {
      setFiles([]);
      setReply("");
      setInternal(false);
      socket?.emit("typing", { ticketId: id, isTyping: false });
    }
    setSending(false);
  };
  const updateTicket = (key, value) => save(() => http.patch(`/tickets/${id}`, { [key]: value }));
  const handleAssignChange = (value) =>
    save(() => http.patch(`/tickets/${id}/assign`, { agentId: value || null }));
  async function saveEdit(event) {
    event.preventDefault();
    if (savingEdit) return;
    setSavingEdit(true);
    if (await save(() => http.patch("/tickets/" + id + "/request", draft))) setDraft(null);
    setSavingEdit(false);
  }
  const editable = user.role === "customer" && ticket?.customer?._id === user._id &&
    ticket.status === "open" && !ticket.assignedTo && !ticket.firstResponseAt;
  if (!ticket) return <p>{error || "Loading ticket…"}</p>;
  return (
    <div className={isStaff ? "grid gap-6 xl:grid-cols-[minmax(0,1fr)_354px]" : "max-w-4xl mx-auto"}>
      <section className="space-y-4 min-w-0">
        {failure && <p role="alert">{failure}</p>}
        {/* Ticket Header & Description */}
        <div className="border border-line bg-white p-5 shadow-soft">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-ink sm:text-2xl">{ticket.title}</h2>
              <p className="mt-2 text-sm text-ink/65 whitespace-pre-wrap">{ticket.description}</p>
            </div>
            <div className="flex gap-2">
              <Badge className={statusClass[ticket.status]}>{ticket.status}</Badge>
              <Badge className={priorityClass[ticket.priority]}>{ticket.priority}</Badge>
            </div>
          </div>

          <div className="mt-4 grid gap-3 text-sm text-ink/60 sm:grid-cols-2">
            <span>
              {isStaff ? <>Requester · <strong>{ticket.customer?.name}</strong></> : <strong>Submitted by you</strong>}
            </span>
            <span>
              Assigned: <strong>{ticket.assignedTo?.name || "Unassigned"}</strong>
            </span>
            <span>Created: {formatDate(ticket.createdAt)}</span>
            <span>Updated: {formatDate(ticket.updatedAt)}</span>
          </div>

          {!isStaff && (
            <div className="mt-4 border-t border-line pt-4">
              {editable && draft ? (
                <form className="space-y-3" onSubmit={saveEdit}>
                  <label className="block font-medium">Title
                    <input required maxLength={160} className="mt-1 w-full border p-2 font-normal"
                      value={draft.title} onChange={e => setDraft({...draft, title:e.target.value})} />
                  </label>
                  <label className="block font-medium">Description
                    <textarea required maxLength={20000} rows={5} className="mt-1 w-full border p-2 font-normal"
                      value={draft.description} onChange={e => setDraft({...draft, description:e.target.value})} />
                  </label>
                  <small>The original description stays in the conversation.</small>
                  <div className="flex gap-4">
                    <button className="primary" disabled={savingEdit || !draft.title.trim() || !draft.description.trim()}>
                      {savingEdit ? "Saving…" : "Save changes"}
                    </button>
                    <button type="button" disabled={savingEdit} onClick={() => { setDraft(null); fail(""); }}>Cancel</button>
                  </div>
                </form>
              ) : editable ? (
                <div className="flex flex-wrap gap-3 items-center">
                  <button type="button" className="border border-teal-700 px-4 py-2 text-teal-800 font-semibold"
                    onClick={() => setDraft({title:ticket.title, description:ticket.description, updatedAt:ticket.updatedAt})}>
                    Edit ticket
                  </button>
                  <small>You can edit the title and description until support takes the ticket or replies.</small>
                </div>
              ) : (
                <p className="text-sm text-slate-600">This request is locked for editing. Add a reply below to share corrections.</p>
              )}
            </div>
          )}
          {/* Ticket Level Attachments */}
          {ticket.attachments && ticket.attachments.length > 0 && (
            <div className="mt-5 border-t border-line pt-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Ticket Attachments
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {ticket.attachments.map((file, idx) => (
                  <a
                    key={idx}
                    href={file.url || "#download"}
                    onClick={(e) => download(e, file)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 border border-line bg-surface hover:bg-ink/5 px-2.5 py-1.5 text-xs font-medium text-ink transition rounded"
                  >
                    <span className="truncate max-w-40">{file.originalName || "Attachment"}</span>
                    <span className="text-[10px] text-slate-500">({Math.ceil(file.size / 1024)} KB)</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Chat / Messages Panel */}
        <div className="border border-line bg-white shadow-soft flex flex-col overflow-hidden">
          <div className="border-b border-line p-4 flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-ink">Conversation</h3>
              {typing && <p className="text-xs text-mint animate-pulse">{typing} is typing...</p>}
            </div>
          </div>

          {/* Scrollable messages */}
          <div
            id="thread"
            className="max-h-[500px] min-h-[220px] space-y-3 overflow-y-auto p-4 bg-surface/30"
          >
            {messages
              .filter(
                (m, i) => i !== 0 || m.body !== ticket.description || m.sender?._id !== ticket.customer?._id,
              )
              .map((message) => {
                const senderIsStaff = ["superadmin", "admin", "manager", "agent"].includes(
                  message.sender?.role,
                );
                return (
                  <div
                    key={message._id}
                    className={`max-w-[85%] p-3.5 border border-line ${
                      message.isInternal
                        ? "bg-amber-50 border-amber-200 ml-auto"
                        : senderIsStaff
                          ? "bg-white ml-auto"
                          : "bg-surface mr-auto"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 text-2xs text-slate-500">
                      <span className="font-bold capitalize text-ink">
                        {message.isInternal && "Internal note · "}
                        {message.sender?.name} · {message.sender?.role}
                      </span>
                      <span>{formatDate(message.createdAt)}</span>
                    </div>
                    <p className="mt-1.5 text-sm text-ink/80 whitespace-pre-wrap">{message.body}</p>

                    {/* Message Attachments */}
                    {message.attachments && message.attachments.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2 border-t border-line/40 pt-2">
                        {message.attachments.map((file, idx) => (
                          <a
                            key={idx}
                            href={file.url || "#download"}
                            onClick={(e) => download(e, file)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1 border border-line bg-white hover:bg-ink/5 px-2 py-1 text-2xs text-ink transition rounded"
                          >
                            <span className="truncate max-w-36">{file.originalName || "File"}</span>
                            <span className="text-[10px] text-slate-500">
                              ({Math.ceil(file.size / 1024)} KB)
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            {(!messages.length || (messages.length === 1 && messages[0].body === ticket.description)) && (
              <p className="text-center text-sm text-ink/50 py-8">No replies yet.</p>
            )}
          </div>

          {/* Form with Attachments Upload */}
          <form onSubmit={sendReply} className="border-t border-line p-4 space-y-2 bg-white">
            {isStaff && (
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={internal}
                  disabled={sending || files.length > 0}
                  onChange={(e) => {
                    setInternal(e.target.checked);
                    socket?.emit("typing", { ticketId: id, isTyping: false });
                  }}
                />
                Internal note · staff only, text only
              </label>
            )}
            {files.length > 0 && (
              <div className="flex flex-wrap gap-2 pb-2">
                {files.map((file, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 border border-line bg-surface px-2.5 py-1 text-xs text-ink rounded"
                  >
                    <span className="truncate max-w-40">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => setFiles(files.filter((_, i) => i !== idx))}
                      className="text-ink/50 hover:text-ink"
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <label
                title="Attach images, PDF or text up to 8 MB"
                hidden={internal}
                className={
                  internal
                    ? "hidden"
                    : "focus-ring flex items-center justify-center p-3 border border-line bg-surface hover:bg-ink/5 text-ink/65 hover:text-ink cursor-pointer transition rounded"
                }
              >
                <Paperclip size={18} />
                <input
                  type="file"
                  disabled={internal || sending}
                  multiple
                  className="hidden"
                  accept="image/*,.pdf,.txt"
                  onChange={(event) => {
                    const selected = [...files, ...event.target.files];
                    event.target.value = "";
                    if (selected.length > 5 || selected.some((f) => !f.size || f.size > 8 * 1024 * 1024))
                      return fail("Select up to five non-empty files, 8 MB each.");
                    fail("");
                    setFiles(selected);
                  }}
                />
              </label>
              <input
                className="focus-ring min-w-0 flex-1 border border-line bg-surface px-3 py-3 text-sm text-ink rounded"
                id="replyBox" aria-label={internal ? "Internal note" : "Reply"} placeholder={internal ? "Write a staff note…" : "Type a response…"}
                value={reply}
                onChange={(event) => {
                  setReply(event.target.value);
                  if (!internal)
                    socket?.emit("typing", { ticketId: id, isTyping: Boolean(event.target.value) });
                }}
                disabled={sending}
              />
              <button
                disabled={sending}
                className="focus-ring bg-ink hover:bg-ink/90 px-4 text-white disabled:opacity-60 transition rounded"
                aria-label={internal ? "Save note" : "Send reply"}
              >
                <Send size={18} />
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Sidebar AI assist & controls */}
      <aside className="flex min-w-0 flex-col gap-4">
        {/* AI Assist Box */}
        {isStaff && (
          <section className="panel analysis">
            <header><Sparkles size={17}/><h2>Ticket analysis</h2>
              <span>{ticket.ai?.source === "openai" ? "OpenAI" : ticket.ai?.topic ? "Local model" : "Legacy"}</span>
            </header>
            <div className="p-5">
              {ticket.ai?.topic && <h3 className="text-lg font-semibold">{ticket.ai.topic}</h3>}
              <p className="mt-1 text-slate-600">{ticket.ai?.summary || "Analyze this request to get a summary."}</p>
              {!!ticket.ai?.evidence?.length && <div className="signals" aria-label="Topic keywords">
                {ticket.ai.evidence.map(word => <span key={word}>{word}</span>)}
              </div>}
              <Info label="Suggested priority · Customer tone" value={
                <div className="flex items-center gap-3 capitalize">
                  <Badge className={priorityClass[ticket.ai?.detectedPriority]}>{ticket.ai?.detectedPriority || "medium"}</Badge>
                  {ticket.ai?.sentiment?.label || "Unknown"}
                </div>}/>
              {ticket.ai?.reason && <Info label="Why this priority" value={ticket.ai.reason}/>}
              {ticket.ai?.nextStep && <Info label="What to check" value={ticket.ai.nextStep}/>}
              {ticket.ai?.suggestedReply && <details className="draftReply">
                <summary>Review suggested reply</summary>
                <p>{ticket.ai.suggestedReply}</p>
                <button type="button" disabled={sending || internal} onClick={() => {
                  setReply(previous => previous.trim() ? previous + " " + ticket.ai.suggestedReply : ticket.ai.suggestedReply);
                  document.getElementById("replyBox")?.focus();
                }}><Bot size={16}/>{internal ? "Switch to public reply first" : reply ? "Append to draft" : "Insert into reply"}</button>
              </details>}
              <button className="rerun" type="button" disabled={analyzing}
                onClick={async () => {
                  setAnalyzing(true);
                  await save(() => http.post("/tickets/" + id + "/analysis"));
                  setAnalyzing(false);
                }}>{analyzing ? "Analyzing…" : ticket.ai?.topic ? "Refresh analysis" : "Analyze request"}</button>
            </div>
          </section>
        )}

        <Guidance key={ticket._id} ticket={ticket} user={user} disabled={sending||internal}
          append={text=>{setReply(prev=>prev.trim()?prev+" "+text:text);document.getElementById("replyBox")?.focus();}}/>
        {/* Ticket details for Staff */}
        {isStaff && (
          <div className="border border-line bg-white p-5 shadow-soft">
            <h3 className="font-semibold text-ink border-b border-line pb-2 mb-4">Ticket details</h3>
            <label className="block text-sm">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Status</span>
              <select
                className="focus-ring mt-1 w-full border border-line bg-surface px-3 py-2 rounded"
                value={ticket.status}
                onChange={(event) => updateTicket("status", event.target.value)}
              >
                <option value="open">Open</option>
                <option value="in_progress">In progress</option>
                <option value="waiting_on_customer">Waiting on customer</option>
                <option value="resolved">Resolved</option>
                {(user.role !== "agent" || ticket.status === "closed") && (
                  <option value="closed">Closed</option>
                )}
              </select>
            </label>
            <label className="mt-4 block text-sm">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Priority</span>
              <select
                className="focus-ring mt-1 w-full border border-line bg-surface px-3 py-2 rounded"
                value={ticket.priority}
                onChange={(event) => updateTicket("priority", event.target.value)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>
            <label className="mt-4 block text-sm">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Assigned To
              </span>
              <select
                className="focus-ring mt-1 w-full border border-line bg-surface px-3 py-2 rounded"
                disabled={user.role === "agent" && ticket.assignedTo && ticket.assignedTo._id !== user._id}
                value={ticket.assignedTo?._id || ticket.assignedTo || ""}
                onChange={(event) => handleAssignChange(event.target.value)}
              >
                <option value="">Unassigned</option>
                {user.role === "agent" && <option value={user._id}>Assign to me</option>}
                {ticket.assignedTo &&
                  ticket.assignedTo._id !== user._id &&
                  !staffList.some((s) => s._id === ticket.assignedTo._id) && (
                    <option disabled value={ticket.assignedTo._id}>
                      {ticket.assignedTo.name}
                    </option>
                  )}
                {staffList.map((staff) => (
                  <option key={staff._id} value={staff._id}>
                    {staff.name} ({staff.role})
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </aside>
    </div>
  );
};

const Info = ({ label, value }) => (
  <div className="border-b border-line/65 py-3 last:border-b-0">
    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
    <div className="mt-1 text-sm text-ink/75 whitespace-pre-wrap">{value}</div>
  </div>
);
