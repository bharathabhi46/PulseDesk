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
        <div className="artCopy">
          <p>PulseDesk / Support workspace</p>
          <h2>From first report<br />to resolution.</h2>
        </div>
        <svg viewBox="0 0 640 520" preserveAspectRatio="xMidYMax slice">
          <circle cx="458" cy="214" r="112" fill="#ffbd77"/>
          {["#838bff","#505cdb","#30399a","#192258"].map((color,i) => (
            <g key={color} transform={`translate(0 ${i*65})`}>
              <path d={`M-10 230 Q160 ${i%2?440:50} 340 234 T690 220 V560 H-10Z`} fill={color}/>
              {Array.from({length:13},(_,j) =>
                <path key={j} d={`M-10 230 Q160 ${i%2?440:50} 340 234 T690 220`}
                  transform={`translate(0 ${j*6})`} fill="none" stroke="#fff" strokeOpacity=".18"/>)}
            </g>
          ))}
          <path d="M0 330H192L224 272L265 396L320 152L360 330H640" stroke="white" strokeWidth="3" fill="none" strokeLinejoin="round"/>
          <circle cx="496" cy="330" r="8" fill="white"/>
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
