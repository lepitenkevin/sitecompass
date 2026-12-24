import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { AuditError, webUrl } from "@/lib/crawler";
import { database } from "@/lib/database";
import { saveSite } from "@/lib/sites";

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site" || !request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "Add a site from your workspace." }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.url !== "string" || !body.url.trim() || body.url.length > 2_048) {
    return NextResponse.json({ error: "Enter a valid website URL." }, { status: 400 });
  }
  try {
    const user = await currentUser();
    const db = database();
    if (!user || !db) return NextResponse.json({ error: "Sign in to save a site." }, { status: 401 });
    const site = await saveSite(db, user.id, webUrl(body.url));
    return NextResponse.json({ site }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AuditError) return NextResponse.json({ error: error.message }, { status: 422 });
    console.error("Saving site:", error);
    return NextResponse.json({ error: "The site could not be saved. Try again." }, { status: 503 });
  }
}
