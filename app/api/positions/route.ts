import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { database } from "@/lib/database";
import { normalizeKeyword, parseSearchConsoleCsv, PositionInputError } from "@/lib/position-import";
import { isPositionDate, isPositionSource, positionPageSize, type PositionOverview, type TrackedKeyword } from "@/lib/positions";

const headers = { "Cache-Control": "private, no-store" };

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers });
}

export async function GET(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return failure("Sign in to view position data.", 401);
    const db = database();
    if (!db) return failure("Position Tracking is unavailable.", 503);
    const site = request.nextUrl.searchParams.get("site");
    const source = request.nextUrl.searchParams.get("source");
    const page = Number(request.nextUrl.searchParams.get("page") ?? 1);
    if (!site || site.length > 2_048 || !isPositionSource(source) || !Number.isInteger(page) || page < 1 || page > 10_000) {
      return failure("Choose a saved site and position source.", 400);
    }
    const saved = await db.from("audit_sites").select("origin").eq("user_id", user.id).eq("origin", site).maybeSingle();
    if (saved.error) throw saved.error;
    if (!saved.data) return failure("The saved site was not found.", 404);
    if (request.nextUrl.searchParams.get("view") === "overview") {
      const date = request.nextUrl.searchParams.get("date");
      if (date && !isPositionDate(date)) return failure("Choose a valid snapshot date.", 400);
      const { data, error } = await db.rpc("site_position_overview", {
        owner_id: user.id, requested_site: site, rank_source: source, requested_date: date || null,
      });
      if (error) throw error;
      return NextResponse.json({ overview: data as PositionOverview }, { headers });
    }
    const offset = (page - 1) * positionPageSize;
    const { data, count, error } = await db.rpc("site_position_history", {
      owner_id: user.id, requested_site: site, rank_source: source,
    }, { count: "exact" }).order("keyword").range(offset, offset + positionPageSize - 1);
    if (error) throw error;
    return NextResponse.json({ keywords: data as TrackedKeyword[], total: count ?? 0 }, { headers });
  } catch (error) {
    console.error("Loading keyword positions:", error);
    return failure("Position data could not be loaded. Try again.", 503);
  }
}

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site" || !request.headers.get("content-type")?.startsWith("application/json")) {
    return failure("Update positions from your workspace.", 403);
  }
  try {
    const user = await currentUser();
    if (!user) return failure("Sign in to save position data.", 401);
    const db = database();
    if (!db) return failure("Position Tracking is unavailable.", 503);
    const body = await request.json().catch(() => null);
    if (typeof body?.site !== "string" || !body.site || body.site.length > 2_048 || typeof body.version !== "string" ||
        body.version.length > 40 || !Number.isFinite(Date.parse(body.version)) || !isPositionSource(body.source)) {
      return failure("Choose a saved site and position source.", 400);
    }
    const observedOn = body.date;
    if (!isPositionDate(observedOn) || observedOn > new Date().toISOString().slice(0, 10)) {
      return failure("Choose a valid date that is today or earlier.", 400);
    }
    let input;
    if (body.source === "search-console") {
      input = parseSearchConsoleCsv(body.csv);
    } else {
      const position = body.position ?? null;
      if (position !== null && (!Number.isInteger(position) || position < 1 || position > 10_000)) {
        return failure("Enter a whole-number position between 1 and 10,000.", 400);
      }
      input = { entries: [{ keyword: normalizeKeyword(body.keyword), position }], skipped: 0 };
    }
    const { data, error } = await db.rpc("record_site_positions", {
      owner_id: user.id, requested_site: body.site, requested_version: body.version,
      rank_source: body.source, snapshot_date: observedOn, entries: input.entries,
    });
    if (error) throw error;
    if (!data) return failure("The saved site has changed. Reload the page and try again.", 409);
    return NextResponse.json({ saved: input.entries.length, skipped: input.skipped }, { headers });
  } catch (error) {
    if (error instanceof PositionInputError) return failure(error.message, 422);
    console.error("Saving keyword positions:", error);
    return failure("Positions could not be saved. Try again.", 503);
  }
}
