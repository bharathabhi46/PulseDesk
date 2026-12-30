import { Settings, Bell, LayoutDashboard, LogOut, Menu, Plus, Inbox, Users, X } from "lucide-react";
import { useState, useEffect } from "react";
import { Navigate, NavLink, Link, Outlet, useLocation } from "react-router-dom";
import { Brand } from "../components/Brand";
import { useAuth } from "../context/AuthContext";
import { SocketContext, useConnection } from "../hooks/useSocket";
import { useFeed } from "../hooks/useFeed";

export function AppLayout() {
  const socket = useConnection();
  return (
    <SocketContext.Provider value={socket}>
      <Workspace />
    </SocketContext.Provider>
  );
}
function Workspace() {
  const { user, isStaff, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { data, error } = useFeed("/notifications", "notification:created");
  const count = data?.notifications.filter((n) => !n.readAt).length;
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  // Also catch saved dashboard links and the shared post-login redirect.
  if (!isStaff && /^\/dashboard\/*$/i.test(pathname)) {
    return <Navigate to="/tickets" replace />;
  }

  const links = [
    ["tickets", isStaff ? "Ticket inbox" : "My tickets", Inbox],
    ["notifications", "Notifications", Bell],
  ];
  if (isStaff) links.unshift(["dashboard", "Overview", LayoutDashboard]);
  if (["admin", "superadmin"].includes(user.role)) links.push(["team", "People", Users]);
  links.push(["account", "Account", Settings]);
  return (
    <div className="workspace" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      {open && (
        <button
          className="fixed inset-0 z-40 bg-black/30 lg:hidden"
          aria-label="Dismiss"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={"rail " + (open ? "visible" : "hidden lg:flex")}>
        <div className="flex justify-between">
          <Brand />
          <button aria-label="Close menu" className="lg:hidden" onClick={() => setOpen(false)}>
            <X />
          </button>
        </div>
        <p className="eyebrow mt-12 mb-3 px-3">{user.role} workspace</p>
        <nav>
          {links.map(([url, label, Icon]) => (
            <NavLink key={url} to={"/" + url} onClick={() => setOpen(false)}>
              <Icon size={18} />
              {label}
              {url === "notifications" && count > 0 && <b className="ml-auto text-xs">{count}</b>}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex items-center gap-3 border-t border-white/15 pt-5">
          <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <strong className="block truncate">{user.name}</strong>
            <small className="capitalize text-slate-400">{user.role}</small>
          </div>
          <button onClick={logout} aria-label="Sign out" title="Sign out">
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="lg:pl-[236px]">
        <header className="bar">
          <button aria-label="Open menu" className="lg:hidden" onClick={() => setOpen(true)}>
            <Menu size={20} />
          </button>
          <h1>
            {pathname === "/tickets/new" ? (
              "New ticket"
            ) : pathname.startsWith("/tickets/") ? (
              <Link to="/tickets">← Tickets</Link>
            ) : (
              links.find(([key]) => pathname === "/" + key)?.[1]
            )}
          </h1>
          {pathname !== "/tickets/new" && (
            <Link className="primary ml-auto" to="/tickets/new">
              <Plus size={17} />
              New ticket
            </Link>
          )}
        </header>
        <main key={pathname} className="mx-auto max-w-[1440px] p-4 sm:p-7 xl:p-9">
          {!isStaff && pathname === "/tickets" && <CustomerRequests />}
          <Outlet context={{ data, error }} />
        </main>
      </div>
    </div>
  );
}

function CustomerRequests() {
  return (
    <section className="mb-6">
      <h2 className="text-2xl font-semibold tracking-tight">Your support requests</h2>
      <p className="mt-1 text-slate-600">
        Open a ticket to read replies, add a file or message support.
      </p>
    </section>
  );
}
