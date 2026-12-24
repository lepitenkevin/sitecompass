"use client";

import { useRef, useState, type FormEvent } from "react";
import { LoaderCircle, UserRound, X } from "lucide-react";

export default function AccountDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [signup, setSignup] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    const form = new FormData(event.currentTarget);
    const username = form.get("username");
    const password = form.get("password");
    if (signup && password !== form.get("confirmation")) {
      setError("The passwords do not match.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/auth/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: signup ? "signup" : "signin", username, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Sign-in failed. Try again.");
      window.location.assign("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sign-in failed. Try again.");
      setPending(false);
    }
  }

  return <>
    <button className="button secondary" onClick={() => { setSignup(false); setError(""); dialog.current?.showModal(); }}>Sign in</button>
    <dialog className="audit-dialog" ref={dialog} aria-labelledby="account-title" onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <form key={signup ? "create" : "sign-in"} onSubmit={submit}>
        <div className="dialog-header">
          <span className="report-icon"><UserRound size={21} /></span>
          <button type="button" className="icon-button" aria-label="Close account dialog" disabled={pending} onClick={() => dialog.current?.close()}><X size={20} /></button>
        </div>
        <h2 id="account-title">{signup ? "Create an account" : "Sign in"}</h2>
        <p>{signup ? "Save your sites and audit history. Keep your password in a safe place because email recovery is unavailable." : "Sign in to open your saved sites and audits."}</p>
        <label htmlFor="account-username">Username</label>
        <input id="account-username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={32} disabled={pending} />
        <label htmlFor="account-password">Password</label>
        <input id="account-password" name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 12 : 1} maxLength={72} disabled={pending} />
        {signup && <>
          <label htmlFor="account-confirmation">Confirm password</label>
          <input id="account-confirmation" name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={72} disabled={pending} />
        </>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button secondary" disabled={pending} onClick={() => { setSignup(!signup); setError(""); }}>{signup ? "Back to sign in" : "Create account"}</button>
          <button type="submit" className="button primary" disabled={pending}>{pending && <LoaderCircle className="animate-spin" size={16} />}{signup ? "Create my account" : "Sign in"}</button>
        </div>
      </form>
    </dialog>
  </>;
}
