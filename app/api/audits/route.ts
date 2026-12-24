import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { AuditError, crawl, webUrl } from "@/lib/crawler";
import { database } from "@/lib/database";
import { crawlLimits, quickCrawlLimit, type AuditJob, type Report } from "@/lib/report";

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
    const owner = workspace(request) ?? randomUUID();
    const jobId = request.nextUrl.searchParams.get("job");
    if (jobId !== null) {
      if (!uuid.test(jobId)) return NextResponse.json({ error: "Audit not found." }, { status: 404 });
      const { data, error } = await db.from("audit_jobs").select(jobColumns)
        .eq("workspace_id", owner).eq("id", jobId).maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ error: "Audit not found." }, { status: 404 });
      let report: Report | undefined;
      if (data.status === "complete") {
        const saved = await db.from("site_audits").select("report").eq("workspace_id", owner).eq("id", jobId).single();
        if (saved.error) throw saved.error;
        report = saved.data.report as Report;
      }
      return NextResponse.json({ job: data satisfies AuditJob, report }, { headers: privateHeaders });
    }
    const activeJob = await db.from("audit_jobs").select(jobColumns).eq("workspace_id", owner)
      .in("status", ["queued", "running"]).maybeSingle();
    if (activeJob.error && activeJob.error.code !== "PGRST205") throw activeJob.error;
    const history = await db.from("site_audits").select("report")
      .eq("workspace_id", owner).order("created_at", { ascending: false }).limit(historyLimit);
    if (history.error) throw history.error;
    return withWorkspace(NextResponse.json({
      storage: "supabase", reports: history.data.map((row) => row.report as Report),
      job: activeJob.data, largeCrawls: !activeJob.error,
    }, { headers: privateHeaders }), request, owner);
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
    const owner = workspace(request) ?? randomUUID();
    if (body.limit > quickCrawlLimit) {
      if (!db) return NextResponse.json({ error: "Large crawls require Supabase and a running crawl worker." }, { status: 503 });
      const { data, error } = await db.from("audit_jobs").insert({
        workspace_id: owner, site: site.origin, start_url: site.href, page_limit: body.limit,
      }).select(jobColumns).single();
      if (error?.code === "23505") return NextResponse.json({ error: "This workspace already has a large audit in progress." }, { status: 409 });
      if (error) throw error;
      return withWorkspace(NextResponse.json({ job: data satisfies AuditJob, storage: "supabase" }, { status: 202 }), request, owner);
    }
    if (activeCrawls >= 2) {
      return NextResponse.json({ error: "The crawler is busy. Try again in a moment." }, { status: 429 });
    }
    activeCrawls++;
    let report: Report;
    try { report = await crawl(site, body.limit); } finally { activeCrawls--; }
    if (!db) return NextResponse.json({ report, storage: "browser" });
    const { error } = await db.from("site_audits").insert({
      id: report.id, workspace_id: owner, site: report.site, report, created_at: report.createdAt,
    });
    if (error) {
      console.error("Saving audit:", error);
      return NextResponse.json({ report, storage: "browser", warning: "Supabase couldn’t save this report. A copy was kept in this browser." });
    }
    return withWorkspace(NextResponse.json({ report, storage: "supabase" }), request, owner);
  } catch (error) {
    if (error instanceof AuditError) return NextResponse.json({ error: error.message }, { status: 422 });
    console.error("Running audit:", error);
    return NextResponse.json({ error: "The audit could not run. Check the website and server configuration." }, { status: 500 });
  }
}
