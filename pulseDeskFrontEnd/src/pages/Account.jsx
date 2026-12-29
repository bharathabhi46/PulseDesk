import { useState } from "react";
import { http } from "../api/http";
import { useAuth } from "../context/AuthContext";
import { Input } from "./Login";

export function Account() {
  const { user, clearSession } = useAuth();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (password !== confirm) return setError("New passwords do not match.");
    setBusy(true);
    setError("");
    try {
      await http.post("/auth/change-password", { currentPassword: current, password });
      clearSession();
    } catch (err) {
      setError(err.response?.data?.message || "Could not update your password. Try again.");
      setBusy(false);
    }
  }
  return (
    <section className="panel mx-auto max-w-lg p-6">
      <h2>{user.name}</h2>
      <p className="text-slate-500">{user.email} · {user.role}</p>
      <form onSubmit={submit} className="space-y-4 mt-6 border-t border-line pt-6">
        <h2>Change password</h2>
        <Input label="Current password" type="password" value={current} onChange={setCurrent} />
        <Input label="New password (8+ characters)" type="password" minLength={8}
          autoComplete="new-password" value={password} onChange={setPassword} />
        <Input label="Confirm new password" type="password" autoComplete="new-password"
          value={confirm} onChange={setConfirm} />
        {error && <p role="alert">{error}</p>}
        <p className="text-slate-500">You’ll need to sign in again on all devices.</p>
        <button className="primary" disabled={busy}>{busy ? "Saving…" : "Change password and sign out"}</button>
      </form>
    </section>
  );
}
