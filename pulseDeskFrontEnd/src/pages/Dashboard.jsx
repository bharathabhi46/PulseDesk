import { Link } from "react-router-dom";
import { ArrowUpRight, Clock3, Layers, CheckCircle2, CircleDot } from "lucide-react";
import { TicketList } from "../components/TicketCard";
import { useFeed } from "../hooks/useFeed";
import { useAuth } from "../context/AuthContext";
import { humanize } from "../utils/format";

export function Dashboard() {
  const { data, error } = useFeed("/tickets");
  const { isStaff } = useAuth();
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
  const colors = ["#5665ec", "#f3aa62", "#93b7fa", "#30aa89", "#94a3b8"];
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
