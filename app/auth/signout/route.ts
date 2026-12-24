import { NextRequest, NextResponse } from "next/server";
import { authClient } from "@/lib/auth";

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
  const client = await authClient();
  const result = await client?.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL(result?.error ? "/dashboard?auth=signout-failed" : "/login", request.nextUrl.origin), 303);
}
