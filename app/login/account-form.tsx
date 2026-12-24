"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";

export default function AccountForm({ available, initialSignup }: { available: boolean; initialSignup: boolean }) {
  const [signup, setSignup] = useState(initialSignup);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !available) return;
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
      window.location.replace("/dashboard");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sign-in failed. Try again.");
      setPending(false);
    }
  }

  return <div className="login-content">
      <h1 id="account-title">{signup ? "Create an account" : "Sign in"}</h1>
      <p>{signup ? "Create a Sitecompass account to save your sites and audits." : "Enter your username and password to open your workspace."}</p>
      {!available && <p className="form-error" role="alert">Sign-in is unavailable. Configure Supabase to enable accounts.</p>}
      <form className="login-form" key={signup ? "create" : "sign-in"} onSubmit={submit}>
        {/* Password managers can add attributes to credential fields before hydration. */}
        <label htmlFor="account-username">Username</label>
        <input id="account-username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={32} disabled={pending || !available} suppressHydrationWarning />
        <label htmlFor="account-password">Password</label>
        <input id="account-password" name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 12 : 1} maxLength={72} disabled={pending || !available} suppressHydrationWarning />
        {signup && <>
          <label htmlFor="account-confirmation">Confirm password</label>
          <input id="account-confirmation" name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={72} disabled={pending || !available} suppressHydrationWarning />
          <p className="password-hint">Use at least 12 characters. Keep your password safe because email recovery is unavailable.</p>
        </>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="button primary login-submit" disabled={pending || !available}>
          {signup ? "Create account" : "Sign in"}{pending ? <LoaderCircle className="animate-spin" size={16} /> : <ArrowRight size={16} />}
        </button>
      </form>
      <div className="login-switch">
        <span>{signup ? "Already have an account?" : "New to Sitecompass?"}</span>
        <button type="button" className="text-button" disabled={pending || !available} onClick={() => { setSignup(!signup); setError(""); }}>{signup ? "Sign in" : "Create an account"}</button>
      </div>
    </div>;
}
