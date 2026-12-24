import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { AuditError, webUrl } from "@/lib/crawler";
import { database } from "@/lib/database";
import { saveSite } from "@/lib/sites";

const headers = { "Cache-Control": "private, no-store" };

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
    return NextResponse.json({ site }, { status: 201, headers });
  } catch (error) {
    if (error instanceof AuditError) return NextResponse.json({ error: error.message }, { status: 422 });
    console.error("Saving site:", error);
    return NextResponse.json({ error: "The site could not be saved. Try again." }, { status: 503 });
  }
}

export async function DELETE(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site" || !request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "Delete a site from your workspace." }, { status: 403, headers });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.origin !== "string" || body.origin.length > 2_048 || typeof body?.created_at !== "string" ||
      body.created_at.length > 40 || !/^\d{4}-\d{2}-\d{2}T/.test(body.created_at) || !Number.isFinite(Date.parse(body.created_at))) {
    return NextResponse.json({ error: "Select a saved site to delete." }, { status: 400, headers });
  }

  try {
    const user = await currentUser();
    const db = database();
    if (!user || !db) return NextResponse.json({ error: "Sign in to delete a site." }, { status: 401, headers });
    const { data, error } = await db.from("audit_sites").delete()
      .eq("user_id", user.id).eq("origin", body.origin).eq("created_at", body.created_at)
      .select("origin").maybeSingle();
    if (error) throw error;
    return NextResponse.json({ removed: Boolean(data) }, { headers });
  } catch (error) {
    console.error("Deleting site:", error);
    return NextResponse.json({ error: "The site could not be deleted. Try again." }, { status: 503, headers });
  }
}
