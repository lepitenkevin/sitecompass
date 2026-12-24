import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { accountsConfigured, currentUser } from "@/lib/auth";
import { AuditError, crawl, webUrl } from "@/lib/crawler";
import { database } from "@/lib/database";
import { crawlLimits, quickCrawlLimit, type AuditJob, type Report, type SavedSite } from "@/lib/report";
import { saveSite, siteColumns } from "@/lib/sites";

export const runtime = "nodejs";
export const maxDuration = 30;

const cookieName = "sitecompass_workspace";
const historyLimit = 30;
let activeCrawls = 0;
const jobColumns = "id,site,page_limit,pages_crawled,status,error";
const privateHeaders = { "Cache-Control": "private, no-store" };
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

function workspace(request: NextRequest) {
  const value = request.cookies.get(cookieName)?.value;
  return value && uuid.test(value) ? value : undefined;
}

function withWorkspace(response: NextResponse, request: NextRequest, owner: string) {
  response.cookies.set(cookieName, owner, {
    httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
    path: "/", maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}

export async function GET(request: NextRequest) {
  try {
    const db = database();
    if (!db) return NextResponse.json({ storage: "browser", reports: [] });
    const user = await currentUser();
    const owner = user?.id ?? workspace(request) ?? randomUUID();
    const ownerFilter = user ? "eq" : "is";
    const ownerValue = user?.id ?? "null";
    const jobId = request.nextUrl.searchParams.get("job");
    if (jobId !== null) {
      if (!uuid.test(jobId)) return NextResponse.json({ error: "Audit not found." }, { status: 404 });
      const { data, error } = await db.from("audit_jobs").select(jobColumns)
        .eq("workspace_id", owner).filter("user_id", ownerFilter, ownerValue).eq("id", jobId).maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ error: "Audit not found." }, { status: 404 });
      let report: Report | undefined;
      if (data.status === "complete") {
        const saved = await db.from("site_audits").select("report")
          .eq("workspace_id", owner).filter("user_id", ownerFilter, ownerValue).eq("id", jobId).single();
        if (saved.error) throw saved.error;
        report = saved.data.report as Report;
      }
      return NextResponse.json({ job: data satisfies AuditJob, report }, { headers: privateHeaders });
    }
    let sites: SavedSite[] = [];
    if (user) {
      const saved = await db.from("audit_sites").select(siteColumns).eq("user_id", user.id).order("created_at", { ascending: false });
      if (saved.error) throw saved.error;
      sites = saved.data;
    }
    const requestedSite = request.nextUrl.searchParams.get("site");
    const activeSite = sites.find((site) => site.origin === requestedSite) ?? sites[0];
    const account = user ? { username: user.app_metadata.sitecompass_username as string } : null;
    if (user && !activeSite) {
      return NextResponse.json({ storage: "supabase", reports: [], sites, account, authAvailable: true, largeCrawls: true }, { headers: privateHeaders });
    }
    const jobs = db.from("audit_jobs").select(jobColumns).eq("workspace_id", owner)
      .filter("user_id", ownerFilter, ownerValue).in("status", ["queued", "running"]);
    const activeJob = await (activeSite ? jobs.eq("site", activeSite.origin) : jobs).maybeSingle();
    if (activeJob.error) throw activeJob.error;
    const reports = db.from("site_audits").select("report")
      .eq("workspace_id", owner).filter("user_id", ownerFilter, ownerValue);
    const history = await (activeSite ? reports.eq("site", activeSite.origin) : reports)
      .order("created_at", { ascending: false }).limit(historyLimit);
    if (history.error) throw history.error;
    const response = NextResponse.json({
      storage: "supabase", reports: history.data.map((row) => row.report as Report),
      job: activeJob.data, largeCrawls: true, authAvailable: accountsConfigured(),
      account, sites, activeSite: activeSite?.origin,
    }, { headers: privateHeaders });
    return user ? response : withWorkspace(response, request, owner);
  } catch (error) {
    console.error("Audit history:", error);
    return NextResponse.json({ error: "History is unavailable. Check the Supabase configuration and migration." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site" || !request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "Send the audit from this workspace." }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.url !== "string" || !body.url.trim() || body.url.length > 2_048 || !crawlLimits.includes(body.limit)) {
    return NextResponse.json({ error: "Enter a website URL and select a crawl limit." }, { status: 400 });
  }

  try {
    const site = webUrl(body.url);
    const db = database();
    const user = await currentUser();
    const owner = user?.id ?? workspace(request) ?? randomUUID();
    const savedSite = user && db ? await saveSite(db, user.id, site) : undefined;
    const ownerFields = { workspace_id: owner, user_id: user?.id ?? null };
    if (body.limit > quickCrawlLimit) {
      if (!db) return NextResponse.json({ error: "Large crawls require Supabase and a running crawl worker." }, { status: 503 });
      const { data, error } = await db.from("audit_jobs").insert({
        ...ownerFields, site: site.origin, start_url: site.href, page_limit: body.limit,
      }).select(jobColumns).single();
      if (error?.code === "23505") return NextResponse.json({ error: user ? "This site already has a large audit in progress." : "This workspace already has a large audit in progress." }, { status: 409 });
      if (error) throw error;
      const response = NextResponse.json({ job: data satisfies AuditJob, savedSite, storage: "supabase" }, { status: 202, headers: privateHeaders });
      return user ? response : withWorkspace(response, request, owner);
    }
    if (activeCrawls >= 2) {
      return NextResponse.json({ error: "The crawler is busy. Try again in a moment." }, { status: 429 });
    }
    activeCrawls++;
    let report: Report;
    try { report = await crawl(site, body.limit); } finally { activeCrawls--; }
    if (!db) return NextResponse.json({ report, storage: "browser" });
    const { error } = await db.from("site_audits").insert({
      ...ownerFields, id: report.id, site: report.site, report, created_at: report.createdAt,
    });
    if (error) {
      console.error("Saving audit:", error);
      if (user) return NextResponse.json({ error: "The audit finished, but it could not be saved to your account. Try again." }, { status: 503 });
      return NextResponse.json({ report, storage: "browser", warning: "Supabase couldn’t save this report. A copy was kept in this browser." });
    }
    const response = NextResponse.json({ report, savedSite, storage: "supabase" }, { headers: privateHeaders });
    return user ? response : withWorkspace(response, request, owner);
  } catch (error) {
    if (error instanceof AuditError) return NextResponse.json({ error: error.message }, { status: 422 });
    console.error("Running audit:", error);
    return NextResponse.json({ error: "The audit could not run. Check the website and server configuration." }, { status: 500 });
  }
}
