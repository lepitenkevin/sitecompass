import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, Compass, Globe2, History } from "lucide-react";
import { accountsConfigured, currentUser } from "@/lib/auth";
import AccountForm from "./account-form";

export const metadata: Metadata = { title: "Sign in | Sitecompass" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await currentUser(true)) redirect("/dashboard");
  const signup = (await searchParams).mode === "signup";

  return <main className="login-page">
    <section className="login-intro">
      <Link className="login-brand" href="/" aria-label="Sitecompass home"><span><Compass size={25} /></span>Sitecompass</Link>
      <div className="login-intro-content">
        <p className="login-kicker">Technical SEO workspace</p>
        <h2>See what’s holding your site back.</h2>
        <ul>
          <li><Globe2 size={19} /> Manage all your websites in one place</li>
          <li><Activity size={19} /> Check site health and find issues to fix</li>
          <li><History size={19} /> Return to your audits and crawl progress</li>
        </ul>
      </div>
    </section>
    <section className="login-main" aria-labelledby="account-title">
      <AccountForm key={signup ? "signup" : "signin"} available={accountsConfigured()} initialSignup={signup} />
    </section>
  </main>;
}
