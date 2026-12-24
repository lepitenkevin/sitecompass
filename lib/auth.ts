import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { cookies } from "next/headers";

export function accountsConfigured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY && process.env.SUPABASE_SECRET_KEY);
}

export function createAuthClient(cookieMethods: CookieMethodsServer) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !accountsConfigured()) return null;
  return createServerClient(url, key, {
    cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" },
    cookies: cookieMethods,
  });
}

export async function authClient(readOnly = false) {
  const cookieStore = await cookies();
  return createAuthClient({
    getAll: () => cookieStore.getAll(),
    setAll: (updates) => {
      if (readOnly) return; // The proxy refreshes cookies for Server Components.
      for (const { name, value, options } of updates) cookieStore.set(name, value, options);
    },
  });
}

export async function currentUser(readOnly = false) {
  const client = await authClient(readOnly);
  if (!client) return null;
  const { data, error } = await client.auth.getUser();
  if (error && !isAuthSessionMissingError(error) && error.status !== 401 && error.status !== 403) throw error;
  return typeof data.user?.app_metadata.sitecompass_username === "string" ? data.user : null;
}
