import { BeforeSubmit } from "./Intelligence";
import { UploadCloud } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { http } from "../api/http";

export const NewTicket = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: "", description: "", category: "General", priority: "" });
  const [files, setFiles] = useState([]);
  const [saving, setSaving] = useState(false);

  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    const payload = new FormData();
    Object.entries(form).forEach(([key, value]) => value && payload.append(key, value));
    files.forEach((file) => payload.append("attachments", file));
    setError("");
    try {
      const { data } = await http.post("/tickets", payload, {
        timeout: 120000,
        onUploadProgress: (e) => setProgress(Math.round((e.progress || 0) * 100)),
      });
      navigate(`/tickets/${data.ticket._id}`);
    } catch (e) {
      setError(e.response?.data?.message || "Could not create ticket. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="requestForm mx-auto max-w-3xl space-y-5 border border-line bg-white p-5 shadow-soft"
    >
      <div>
        <h2 className="text-xl font-semibold text-ink">How can we help?</h2>
        <p className="mt-1 text-sm text-ink/55">
          Include what happened, what you expected and any steps to reproduce it.
        </p>
      </div>
      <Field
        label="Subject"
        placeholder="Briefly describe the problem"
        maxLength={160}
        value={form.title}
        onChange={(title) => setForm({ ...form, title })}
        required
      />
      <label className="block">
        <span className="text-sm font-medium text-ink/70">Description</span>
        <textarea
          className="focus-ring mt-1 min-h-40 w-full border border-line bg-surface px-3 py-3"
          placeholder="What happened? When did it start, and who is affected?"
          maxLength={20000}
          value={form.description}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
          required
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Category"
          value={form.category}
          onChange={(category) => setForm({ ...form, category })}
        />
        <label className="block">
          <span className="text-sm font-medium text-ink/70">Priority</span>
          <select
            className="focus-ring mt-1 w-full border border-line bg-surface px-3 py-3"
            value={form.priority}
            onChange={(event) => setForm({ ...form, priority: event.target.value })}
          >
            <option value="">Automatic · based on impact</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-slate-600">Leave priority on automatic to use the ticket analysis. Keep passwords and verification codes out of your request.</p>
      <BeforeSubmit form={form}/>
      <label className="flex cursor-pointer items-center justify-between gap-3 border border-dashed border-line bg-surface p-4">
        <span className="flex items-center gap-3 text-sm text-ink/65">
          <UploadCloud size={20} />
          {files.length ? `${files.length} file(s) selected` : "Upload screenshots, PDFs, or notes"}
        </span>
        <input
          className="sr-only"
          type="file"
          multiple
          accept="image/*,.pdf,.txt"
          onChange={(event) => {
            const selected = [...files, ...event.target.files];
            event.target.value = "";
            if (selected.length > 5 || selected.some((f) => !f.size || f.size > 8388608))
              return setError("Select up to five non-empty files, 8 MB each.");
            setFiles(selected);
            setError("");
          }}
        />
      </label>
      <small>Up to 5 files · 8 MB each · images, PDFs or text</small>
      {files.map((file, i) => (
        <div key={i} className="flex gap-3 items-center border-b py-2">
          <span className="truncate">{file.name}</span>
          <small>{Math.ceil(file.size / 1024)} KB</small>
          <button
            type="button"
            className="ml-auto"
            disabled={saving}
            onClick={() => setFiles(files.filter((_, j) => i !== j))}
          >
            Remove
          </button>
        </div>
      ))}
      {saving && files.length > 0 && (
        <div role="status">
          <progress max="100" value={progress} /> {progress === 100 ? "Saving files…" : progress + "%"}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        disabled={saving}
        className="focus-ring bg-ink px-5 py-3 font-semibold text-white disabled:opacity-60"
      >
        {saving ? "Creating..." : "Create ticket"}
      </button>
    </form>
  );
};

const Field = ({ label, value, onChange, ...props }) => (
  <label className="block">
    <span className="text-sm font-medium text-ink/70">{label}</span>
    <input
      className="focus-ring mt-1 w-full border border-line bg-surface px-3 py-3"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      {...props}
    />
  </label>
);
