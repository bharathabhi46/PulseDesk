import { useEffect, useState } from "react";
import { UserPlus, Search, KeyRound } from "lucide-react";
import { http } from "../api/http";
import { useAuth } from "../context/AuthContext";

const roles = {
  customer: "Own tickets, files and public replies",
  agent: "Shared queue and own assignments • claim, reply and resolve",
  manager: "All queues • assign agents, set priorities and close cases",
  admin: "All queues • manage customers, agents and managers",
  superadmin: "Full workspace • manage administrators and access",
};
const blank = { name: "", email: "", password: "", department: "", role: "agent" };
export function Team() {
  const { user } = useAuth();
  const [users, set] = useState([]),
    [query, search] = useState(""),
    [form, edit] = useState(blank);
  const [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [notice, tell] = useState("");
  const [link, show] = useState(null);
  const allowed = Object.keys(roles).filter(
    (role) => user.role === "superadmin" || !["admin", "superadmin"].includes(role),
  );
  async function load() {
    const { data } = await http.get("/auth/users");
    set(data.users);
  }
  useEffect(() => {
    load().catch(() => fail("Could not load accounts."));
  }, []);
  async function run(action) {
    lock(true);
    fail("");
    tell("");
    show(null);
    try {
      await action();
      await load();
    } catch (e) {
      fail(e.response?.data?.message || "Could not complete request.");
    } finally {
      lock(false);
    }
  }
  const patch = (u, change) =>
    run(async () => {
      await http.patch("/auth/users/" + u._id, change);
      tell("Updated " + u.name);
    });
  const filtered = users.filter((u) =>
    Object.hasOwn(roles, query)
      ? u.role === query
      : [u.name, u.email, u.role, u.department].join(" ").toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl">People & access</h2>
        <button
          disabled={busy}
          className="text-teal-800 float-right p-2 border"
          onClick={() =>
            run(async () => {
              await http.post("/auth/test-email");
              tell("Brevo accepted a test email for the configured sender. Check delivery in Brevo.");
            })
          }
        >
          Test sender inbox
        </button>
        <p className="text-slate-500 mt-1">
          Manage sign-in access and responsibilities. Account changes end existing sessions.
        </p>
      </div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-3">
        {Object.entries(roles).map(([role, summary]) => (
          <button
            key={role}
            className={
              "p-4 text-left border " +
              (query === role ? "border-indigo-500 bg-indigo-50" : "bg-white border-line")
            }
            onClick={() => search(query === role ? "" : role)}
          >
            <span className="flex justify-between font-semibold capitalize">
              {role}
              <b>{users.filter((u) => u.role === role && u.isActive).length} active</b>
            </span>
            <small className="block mt-2">{summary}</small>
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {link && (
        <div className="panel p-5 space-y-2">
          <h2>Private setup link for {link.name}</h2>
          <p>Share only with this person. Expires in 10 minutes and works once.</p>
          <button
            className="primary"
            onClick={async () => {
              try {
                await window.navigator.clipboard.writeText(link.url);
                tell("Link copied.");
                show(null);
              } catch {
                fail("Clipboard access denied. Select the link below.");
              }
            }}
          >
            Copy link
          </button>
          <input
            readOnly
            type="password"
            aria-label="Private setup link"
            value={link.url}
            onFocus={(e) => e.target.select()}
            className="w-full"
          />
          <button onClick={() => show(null)}>Dismiss</button>
        </div>
      )}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_285px] items-start">
        <section className="panel">
          <label className="flex gap-3 items-center p-4">
            <Search size={16} />
            <input
              className="w-full"
              placeholder="Find by name, email or role"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {filtered.map((u) => {
            const canEdit = user._id !== u._id && allowed.includes(u.role);
            return (
              <article key={u._id} className="border-t border-line p-4 space-y-3">
                <div className="flex flex-wrap gap-3 items-center">
                  <div className="avatar">{u.name[0]}</div>
                  <div className="flex-1 min-w-0">
                    <strong>{u.name}</strong> {u._id === user._id && "· You"}
                    <small className="block">{u.email}</small>
                  </div>
                  <span className={u.isActive ? "text-emerald-700" : "text-red-700"}>
                    {u.isActive ? "Active" : "Inactive"}
                  </span>
                </div>
                <div className="flex items-center flex-wrap gap-3 text-xs">
                  {canEdit ? (
                    <>
                      <select
                        disabled={busy}
                        aria-label={"Role for " + u.name}
                        className="border p-2 capitalize"
                        value={u.role}
                        onChange={(e) => {
                          if (window.confirm("Change " + u.name + " to " + e.target.value + "?"))
                            patch(u, { role: e.target.value });
                        }}
                      >
                        {allowed.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                      <input
                        key={u.department}
                        aria-label={"Department for " + u.name}
                        className="p-2 border w-28"
                        placeholder="Department"
                        defaultValue={u.department || ""}
                        onBlur={(e) => {
                          if (e.target.value !== (u.department || ""))
                            patch(u, { department: e.target.value });
                        }}
                      />
                      {u.isActive && (
                        <button
                          disabled={busy}
                          className="flex items-center gap-1 text-indigo-700"
                          onClick={() =>
                            run(async () => {
                              const { data } = await http.post("/auth/users/" + u._id + "/setup");
                              show({ url: data.url, name: u.email });
                              window.scrollTo(0, 0);
                            })
                          }
                        >
                          <KeyRound size={14} />
                          Setup link
                        </button>
                      )}
                      <button
                        disabled={busy}
                        className="ml-auto"
                        onClick={() => {
                          if (window.confirm((u.isActive ? "Deactivate " : "Activate ") + u.name + "?"))
                            patch(u, { isActive: !u.isActive });
                        }}
                      >
                        {u.isActive ? "Deactivate" : "Activate"}
                      </button>
                    </>
                  ) : (
                    <b className="capitalize">{u.role}</b>
                  )}
                  <small>
                    Last sign-in · {u.lastSeenAt ? new Date(u.lastSeenAt).toLocaleDateString() : "No record"}
                  </small>
                </div>
              </article>
            );
          })}
          {!filtered.length && <p className="p-5">No matching accounts</p>}
        </section>
        <form
          className="panel p-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await http.post("/auth/users", form);
              tell(form.name + " can now sign in as " + form.role + ".");
              edit(blank);
              search("");
            });
          }}
        >
          <h2 className="flex items-center gap-2">
            <UserPlus size={17} />
            Add account
          </h2>
          {["name", "email", "department", "password"].map((k) => (
            <label className="block capitalize" key={k}>
              {k}
              <input
                type={k === "email" || k === "password" ? k : "text"}
                autoComplete={k === "password" ? "new-password" : "off"}
                minLength={k === "password" ? 8 : 1}
                required={k !== "department"}
                className="block border w-full p-2.5 mt-1"
                value={form[k]}
                onChange={(e) => edit({ ...form, [k]: e.target.value })}
              />
            </label>
          ))}
          <label className="block">
            Role
            <select
              className="block capitalize w-full border p-2.5 mt-1"
              value={form.role}
              onChange={(e) => edit({ ...form, role: e.target.value })}
            >
              {allowed.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <small className="block">{roles[form.role]}</small>
          <button disabled={busy} className="primary w-full justify-center">
            Create account
          </button>
        </form>
      </div>
    </div>
  );
}
