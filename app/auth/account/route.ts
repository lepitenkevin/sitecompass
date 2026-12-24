import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authClient } from "@/lib/auth";
import { database } from "@/lib/database";

const headers = { "Cache-Control": "private, no-store" };

function failure(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers });
}

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site" || !request.headers.get("content-type")?.startsWith("application/json")) {
    return failure("Submit this form from Sitecompass.", 403);
  }
  const body = await request.json().catch(() => null);
  const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const signup = body?.mode === "signup";
  if (body?.mode !== "signin" && !signup) return failure("Choose sign in or create account.", 400);
  if (!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(username)) {
    return failure("Use 3–32 letters, numbers, underscores, or hyphens, starting with a letter or number.", 400);
  }
  if (password.length < (signup ? 12 : 1) || Buffer.byteLength(password) > 72) {
    return failure(signup ? "Choose a password with at least 12 characters and at most 72 bytes." : "Enter a valid password.", 400);
  }

  try {
    const client = await authClient();
    const db = database();
    if (!client || !db) return failure("Accounts are unavailable. Check the Supabase configuration.", 503);
    const lookup = async () => {
      const result = await db.from("sitecompass_accounts").select("login_email").eq("username", username).maybeSingle();
      if (result.error) throw result.error;
      return result.data?.login_email as string | undefined;
    };
    let email = await lookup();
    if (signup) {
      if (email) return failure("That username is already taken. Choose another or sign in.", 409);
      // Supabase Auth uses this internal identifier for password verification.
      email = `sc-${randomUUID()}@accounts.sitecompass.invalid`;
      const created = await db.auth.admin.createUser({
        email, password, email_confirm: true, app_metadata: { sitecompass_username: username },
      });
      if (created.error) {
        if (await lookup()) return failure("That username is already taken. Choose another or sign in.", 409);
        if (created.error.status === 429) return failure("Too many registration attempts. Try again later.", 429);
        console.error("Account registration:", created.error.code ?? created.error.status);
        return failure("The account could not be created. Try again later.", 503);
      }
      if (await lookup() !== email) return failure("The username could not be assigned. Try again later.", 503);
    }
    if (!email) return failure("The username or password is incorrect.", 401);
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      if (error.status === 429) return failure("Too many sign-in attempts. Try again later.", 429);
      if (signup) return failure("Your account was created. Choose Sign in to open it.", 503);
      if (error.code === "invalid_credentials") return failure("The username or password is incorrect.", 401);
      return failure("Sign-in is unavailable. Try again later.", 503);
    }
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return failure("Accounts are temporarily unavailable. Try again later.", 503);
  }
}
