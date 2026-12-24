"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";

export default function AddProject() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    setSaving(true);
    setMessage(undefined);
    try {
      const response = await fetch("/api/sites", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: new FormData(form).get("site") }),
      });
      if (response.status === 401) return window.location.replace("/login");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not add the project.");
      form.reset();
      setMessage({ error: false, text: "Project saved." });
      router.refresh();
    } catch (error) {
      setMessage({ error: true, text: error instanceof Error ? error.message : "Could not add the project." });
    } finally {
      setSaving(false);
    }
  }

  return <section className="card workspace-form-card">
    <h2>Add a project</h2>
    <form className="workspace-form" onSubmit={add}>
      <label>Website URL<input name="site" placeholder="https://example.com" required maxLength={2048} autoComplete="url" disabled={saving} /></label>
      <button className="button primary" disabled={saving}><Plus size={16} aria-hidden="true" />{saving ? "Saving…" : "Add project"}</button>
    </form>
    {message && <p className={message.error ? "workspace-error" : "workspace-success"} role={message.error ? "alert" : "status"}>{message.text}</p>}
  </section>;
}
