import { Incidents, senior } from "./Intelligence";
import { Radar, Hourglass, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Clock3, Layers, CheckCircle2, CircleDot } from "lucide-react";
import { TicketList } from "../components/TicketCard";
import { useFeed } from "../hooks/useFeed";
import { useAuth } from "../context/AuthContext";
import { humanize } from "../utils/format";

export function Dashboard() {
  const { data, error } = useFeed("/tickets");
  const { isStaff, user } = useAuth();
  if (!data) return <p>{error || "Loading overview…"}</p>;
  const tickets = data.tickets;
  const count = (status) => tickets.filter((t) => t.status === status).length;
  const answered = tickets.filter((t) => t.firstResponseAt);
  const minutes = answered.length
    ? Math.round(
        answered.reduce((n, t) => n + (new Date(t.firstResponseAt) - new Date(t.createdAt)), 0) /
          answered.length /
          60000,
      )
    : null;
  const stats = [
    [Layers, "Total tickets", tickets.length],
    [CircleDot, "Open", count("open")],
    [CheckCircle2, "Resolved", count("resolved")],
    [Clock3, "Avg. first reply", minutes === null ? "—" : minutes === 0 ? "<1m" : minutes + "m"],
  ];
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - 6 + i);
    return {
      label: date.toLocaleDateString(undefined, { weekday: "short" }),
      value: tickets.filter((t) => new Date(t.createdAt).toDateString() === date.toDateString()).length,
    };
  });
  const max = Math.max(1, ...days.map((d) => d.value));
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow !text-teal-700">
            {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          </p>
          <h2 className="text-3xl mt-1 tracking-tight">
            {isStaff ? "Queue overview" : "Welcome, " + user.name.split(" ")[0]}
          </h2>
        </div>
        <Link to="/tickets?view=active" className="text-teal-800 font-medium">
          {tickets.filter((t) => !["closed", "resolved"].includes(t.status)).length} active tickets →
        </Link>
      </header>
      {senior(user.role) && <Incidents />}
      {isStaff && <RadarPanel tickets={tickets} groups={data.incidents || []} />}
      <section className="panel grid grid-cols-2 xl:grid-cols-4">
        {stats.map(([Icon, label, value]) => (
          <div className="stat" key={label}>
            <div className="flex gap-2 items-center text-slate-500">
              <Icon size={16} />
              {label}
            </div>
            <strong>{value}</strong>
          </div>
        ))}
      </section>
      <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr]">
        <div className="panel p-5 md:col-span-2 xl:col-span-1">
          <div className="flex flex-wrap gap-2 justify-between items-center">
            <h2>Incoming tickets</h2>
            <small>Last 7 days</small>
          </div>
          <div className="columns">
            {days.map((d) => (
              <div key={d.label}>
                {d.value}
                <i style={{ height: Math.max(2, (d.value / max) * 88), opacity: d.value ? 1 : 0.15 }} />
                {d.label}
              </div>
            ))}
          </div>
        </div>
        <Distribution
          title="By status"
          values={tickets.map((t) => t.status)}
          labels={["open", "in_progress", "waiting_on_customer", "resolved", "closed"]}
        />
        <Distribution
          title="By priority"
          values={tickets.map((t) => t.priority)}
          labels={["urgent", "high", "medium", "low"]}
        />
      </section>
      <section className="panel">
        <div className="flex items-center justify-between p-5">
          <h2>Recently updated</h2>
          <Link className="text-mint flex gap-1 items-center font-medium" to="/tickets">
            View all <ArrowUpRight size={16} />
          </Link>
        </div>
        <TicketList tickets={tickets.slice(0, 6)} />
      </section>
      {isStaff && (
        <div className="panel p-5">
          <h2>Customer sentiment</h2>
          <div className="flex flex-wrap gap-6 mt-4">
            {["positive", "neutral", "negative", "angry"].map((s) => (
              <span className="capitalize text-slate-500" key={s}>
                {s}{" "}
                <strong className="text-ink ml-2">
                  {tickets.filter((t) => t.ai?.sentiment?.label === s).length}
                </strong>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
function Distribution({ title, values, labels }) {
  const colors = title === "By priority" ? ["#cf4058","#ed8738","#5966d9","#94a3b8"]
    : ["#5061d9","#2394c7","#eea642","#16a581","#94a3b8"];
  const rows = labels.map((name, i) => ({
    name,
    color: colors[i],
    n: values.filter((v) => v === name).length,
  }));
  return (
    <div className="panel p-5">
      <h2>{title}</h2>
      <div className="flex rounded-full bg-slate-100 h-2 my-5 overflow-hidden">
        {rows.map((r) => (
          <div
            key={r.name}
            style={{ background: r.color, width: (r.n * 100) / (values.length || 1) + "%" }}
          />
        ))}
      </div>
      {rows.map((r) => (
        <div key={r.name} className="flex items-center gap-2 mt-2 text-[13px] capitalize text-slate-600">
          <i className="rounded-full w-2 h-2" style={{ background: r.color }} />
          {humanize(r.name)}
          <b className="ml-auto text-ink">{r.n}</b>
        </div>
      ))}
    </div>
  );
}

function RadarPanel({ tickets, groups }) {
  const byId = new Map(tickets.map((t) => [t._id, t]));
  const targets = { urgent: 30, high: 120, medium: 480, low: 1440 };
  const queue = tickets
    .filter((t) => !t.firstResponseAt && !["resolved", "closed"].includes(t.status))
    .map((t) => ({
      ...t,
      left: targets[t.priority] - Math.floor((Date.now() - new Date(t.createdAt)) / 60000),
    }))
    .sort((a, b) => a.left - b.left);
  return (
    <section className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
      <div className="panel">
        <div className="radar-head">
          <Radar size={23} />
          <div>
            <h2>Incident radar</h2>
            <p className="text-xs text-teal-100 mt-1">Related reports and previous cases</p>
          </div>
          <b className="ml-auto text-2xl">{groups.length}</b>
        </div>
        {groups.length === 0 && (
          <div className="p-6">
            <h2>No related reports yet</h2>
            <p className="text-slate-500 mt-2">
              New requests are compared with other tickets you can access. Similar reports and resolved cases
              will appear here.
            </p>
          </div>
        )}
        <div className="max-h-80 overflow-auto">
          {groups.map((g, i) => (
            <details key={g.anchor} open={i === 0} className="border-b border-line p-4">
              <summary className="cursor-pointer font-semibold">
                <span>{byId.get(g.anchor)?.title}</span>
                <span className="block ml-4 mt-1 text-xs font-medium text-slate-500">
                  {g.related.length + 1} active · {g.people} reporting accounts · {g.burst} in 24h
                </span>
              </summary>
              <div className="mt-3 ml-4 space-y-2">
                <Link className="text-teal-800 text-sm font-semibold" to={"/tickets/" + g.anchor}>
                  Review lead ticket →
                </Link>
                {[...g.related, ...g.history].map((m) => (
                  <Link
                    key={m.id}
                    to={"/tickets/" + m.id}
                    className="block bg-slate-50 rounded-lg p-3 hover:bg-teal-50"
                  >
                    <span className="flex gap-2">
                      <strong className="truncate">{byId.get(m.id)?.title}</strong>
                      <b className="ml-auto text-teal-800 whitespace-nowrap">{m.pattern || m.score+"% match"}</b>
                    </span>
                    <small>
                      {g.history.includes(m) ? "Past case" : "Related"} · {m.terms.join(" + ")}
                    </small>
                  </Link>
                ))}
              </div>
            </details>
          ))}
        </div>
        <p className="text-xs p-4 text-slate-500 border-t">
          Local TF-IDF · up to 300 recent tickets · scores measure text similarity
        </p>
      </div>
      <div className="panel">
        <div className="p-5 flex items-center gap-2">
          <Hourglass size={17} />
          <h2>First reply due</h2>
          <b className="ml-auto">{queue.length}</b>
        </div>
        {queue.length === 0 && <p className="px-5 pb-4 text-slate-500">No unanswered tickets.</p>}
        {queue.slice(0, 5).map((t) => (
          <Link
            key={t._id}
            to={"/tickets/" + t._id}
            className="flex items-center gap-3 px-5 py-3 border-t border-line hover:bg-slate-50"
          >
            <div className="min-w-0 flex-1">
              <strong className="block truncate">{t.title}</strong>
              <small className="capitalize">
                {t.priority} · {t.assignedTo?.name || "Unassigned"}
              </small>
            </div>
            <span className={t.left <= 0 ? "text-red-700" : "text-teal-800"}>
              {Math.abs(t.left) >= 60 ? Math.floor(Math.abs(t.left) / 60) + "h" : Math.abs(t.left) + "m"}{" "}
              {t.left <= 0 ? "late" : "left"}
            </span>
            <ChevronRight size={14} />
          </Link>
        ))}
        <p className="text-xs p-5 text-slate-500 border-t">
          Targets · urgent 30m / high 2h / medium 8h / low 24h
        </p>
      </div>
    </section>
  );
}
