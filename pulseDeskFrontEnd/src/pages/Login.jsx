import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Brand } from "../components/Brand";
import { useAuth } from "../context/AuthContext";

export const Login = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");

  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(form);
      navigate("/dashboard");
    } catch (err) {
      setError(err.response?.data?.message || "Unable to sign in");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScreen title="Welcome back" subtitle="Use the email assigned to your workspace account.">
      <form onSubmit={submit} className="space-y-4">
        <Input
          label="Email"
          type="email"
          value={form.email}
          onChange={(email) => setForm({ ...form, email })}
        />
        <div>
          <Input
            label="Password"
            type="password"
            value={form.password}
            onChange={(password) => setForm({ ...form, password })}
          />
          <div className="mt-1 flex justify-end">
            <Link className="text-xs font-medium text-ink/50 hover:text-ink transition" to="/forgot-password">
              Forgot password?
            </Link>
          </div>
        </div>
        {error && <p className="border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <button
          disabled={busy}
          className="focus-ring flex w-full items-center justify-center gap-2 bg-ink px-4 py-3 font-semibold text-white"
        >
          {busy ? "Signing in…" : "Sign in"}
          <ArrowRight size={18} />
        </button>
      </form>
      <p className="mt-5 text-sm text-ink/60">
        Need customer support?{" "}
        <Link className="font-semibold text-ink" to="/signup">
          Register as a customer
        </Link>
      </p>
    </AuthScreen>
  );
};

export function AuthScreen({ title, subtitle, children }) {
  return (
    <main className="auth">
      <section className="relative grid place-items-center p-7">
        <div className="absolute left-8 top-8">
          <Brand />
        </div>
        <div className="my-20 w-full max-w-[380px]">
          <h1 className="text-[34px] font-bold tracking-tight">{title}</h1>
          <p className="mt-2 mb-8 text-slate-500">{subtitle}</p>
          {children}
        </div>
      </section>
      <aside className="art" aria-hidden="true">
        <div className="absolute z-10 left-[9%] right-[9%] top-[9%] text-white">
          <p className="tracking-[.2em] text-xs font-bold">PULSEDESK / OPERATIONS</p>
          <p className="text-[clamp(36px,4vw,74px)] tracking-[-.055em] leading-[1.06] font-semibold mt-8">
            Catch the pattern
            <br />
            behind the tickets.
          </p>
        </div>
        <svg viewBox="0 0 640 880" preserveAspectRatio="xMidYMid slice">
          <rect width="640" height="880" fill="#102e30" />
          <circle cx="408" cy="293" r="151" fill="#ffc576" />
          {Array.from({ length: 3 }, (_, j) => (
            <g key={j} transform={"translate(0 " + j * 100 + ")"}>
              <path
                d={`M-40 ${330 + j * 60} C260 145 260 720 700 ${310 - j * 80}V900H-40Z`}
                fill={["#66cab0", "#168674", "#073e3f"][j]}
              />
              {Array.from({ length: 32 }, (_, i) => (
                <path
                  key={i}
                  d={`M-40 ${330 + j * 60 + i * 7} C260 ${145 + i * 9} 260 ${720 + i * 3} 700 ${310 - j * 80 + i * 9}`}
                  stroke="#fff"
                  strokeOpacity=".4"
                  fill="none"
                />
              ))}
            </g>
          ))}
        </svg>
      </aside>
    </main>
  );
}
export function Input({ label, value, onChange, type = "text", ...props }) {
  const [show, toggle] = useState(false);
  return (
    <div className="relative">
      <label className="block text-sm font-medium">
        {label}
        <input
          className="focus-ring mt-2 w-full border border-line py-3 pl-3 pr-12"
          type={show ? "text" : type}
          required
          autoComplete={type === "email" ? "email" : type === "password" ? "current-password" : "name"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          {...props}
        />
      </label>
      {type === "password" && (
        <button
          className="absolute bottom-3 right-3 text-slate-500"
          type="button"
          aria-label={show ? "Hide password" : "Show password"}
          onClick={() => toggle(!show)}
        >
          {show ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      )}
    </div>
  );
}
