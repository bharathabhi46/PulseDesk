import { Inbox, Search, X } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { TicketList } from "../components/TicketCard";
import { useFeed } from "../hooks/useFeed";
import { useAuth } from "../context/AuthContext";

const active = t => !["closed", "resolved"].includes(t.status);
const urgent = t => active(t) && ["urgent", "high"].includes(t.priority);
const rank = { urgent: 0, high: 1, medium: 2, low: 3 };

export const Tickets = () => {
  const { data, error } = useFeed("/tickets");
  const { user, isStaff } = useAuth();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [assignment, setAssignment] = useState("");
  const [sort, setSort] = useState("recent");
  const [topic, setTopic] = useState("");
  if (!data) return <p role="status">{error || "Loading tickets…"}</p>;
  const tickets = data.tickets;
  const views = [
    ["all", "All", () => true], ["active", "Active", active],
    isStaff ? ["priority", "High & urgent", urgent] :
      ["waiting", "Needs your reply", t => t.status === "waiting_on_customer"],
    ["done", "Completed", t => !active(t)],
  ];
  const view = views.find(([key]) => key === params.get("view")) || views[0];
  const topics = [...new Set(tickets.map(t=>t.ai?.topic).filter(Boolean))].sort();
  const filtered = tickets.filter(t => view[2](t) &&
    (!status || t.status === status) &&
    (!isStaff || !topic || t.ai?.topic === topic) &&
    (!isStaff || !assignment || (assignment === "mine" ? t.assignedTo?._id === user._id : !t.assignedTo)) &&
    [t.title,t.description,t._id,t.customer?.name,t.category,t.ai?.topic,t.assignedTo?.name]
      .join(" ").toLowerCase().includes(query.trim().toLowerCase().replace(/^#/,""))
  ).sort((a,b) => {
    if (sort === "priority" && a.priority !== b.priority) return rank[a.priority]-rank[b.priority];
    return sort === "old" ? new Date(a.createdAt)-new Date(b.createdAt) : new Date(b.updatedAt)-new Date(a.updatedAt);
  });
  function reset() {
    setParams({}); setQuery(""); setStatus(""); setAssignment(""); setTopic(""); setSort("recent");
  }
  if (!tickets.length) return <section className="panel emptyQueue">
    <Inbox size={34}/><h2>{isStaff ? "Your queue is clear" : "No support requests yet"}</h2>
    <p>{isStaff ? "New requests will appear here." : "Start a request and track updates here."}</p>
    <Link className="primary" to="/tickets/new">Create a ticket</Link>
  </section>;
  return <section className="panel queue">
    <nav aria-label="Ticket views">
      {views.map(([key,label,test]) => <button key={key} aria-pressed={view[0]===key}
        onClick={()=>{setParams({view:key});setStatus("");}}>
        {label} <b>{tickets.filter(test).length}</b>
      </button>)}
    </nav>
    <div className="tools">
      <label><Search size={16}/><input type="search" aria-label="Search tickets" placeholder="Search by subject or ID"
        value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <select aria-label="Status" value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="">All statuses</option>
        {["open","in_progress","waiting_on_customer","resolved","closed"].map(s=>
          <option key={s} value={s}>{s.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase())}</option>)}
      </select>
      {isStaff && <select aria-label="Assignment" value={assignment} onChange={e=>setAssignment(e.target.value)}>
        <option value="">All owners</option><option value="mine">Assigned to me</option><option value="free">Unassigned</option>
      </select>}
      {isStaff && topics.length>0 && <select aria-label="Analysis topic" value={topic} onChange={e=>setTopic(e.target.value)}>
        <option value="">All topics</option>{topics.map(t=><option key={t}>{t}</option>)}
      </select>}
      <select aria-label="Sort by" value={sort} onChange={e=>setSort(e.target.value)}>
        <option value="recent">Latest activity</option><option value="old">Oldest first</option><option value="priority">Priority first</option>
      </select>
    </div>
    <div className="results"><span role="status">{filtered.length} of {tickets.length} {tickets.length === 1 ? "ticket" : "tickets"}</span>
      {(query || assignment || status || topic || view[0]!=="all" || sort!=="recent") &&
        <button onClick={reset}><X size={14}/>Reset filters</button>}</div>
    {filtered.length ? <TicketList tickets={filtered}/> :
      <div className="emptyQueue"><Inbox/><h2>No matching tickets</h2><button onClick={reset}>Show all tickets</button></div>}
  </section>;
};
