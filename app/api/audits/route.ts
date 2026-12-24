import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { AuditError, crawl, webUrl } from "@/lib/crawler";
import { database } from "@/lib/database";
import { crawlLimits, quickCrawlLimit, type AuditJob, type Report } from "@/lib/report";
import { saveSite, siteColumns } from "@/lib/sites";

export const runtime = "nodejs";
export const maxDuration = 30;

const historyLimit = 30;
let activeCrawls = 0;
const jobColumns = "id,site,page_limit,pages_crawled,status,error";
const privateHeaders = { "Cache-Control": "private, no-store" };
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export async function GET(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Sign in to view audits." }, { status: 401, headers: privateHeaders });
    const db = database();
    if (!db) return NextResponse.json({ error: "Audit history is unavailable." }, { status: 503, headers: privateHeaders });
    const jobId = request.nextUrl.searchParams.get("job");
    if (jobId !== null) {
      if (!uuid.test(jobId)) return NextResponse.json({ error: "Audit not found." }, { status: 404 });
      const { data, error } = await db.from("audit_jobs").select(jobColumns)
        .eq("user_id", user.id).eq("id", jobId).maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ error: "Audit not found." }, { status: 404 });
      let report: Report | undefined;
      if (data.status === "complete") {
        const saved = await db.from("site_audits").select("report")
          .eq("user_id", user.id).eq("id", jobId).single();
        if (saved.error) throw saved.error;
        report = saved.data.report as Report;
      }
      return NextResponse.json({ job: data satisfies AuditJob, report }, { headers: privateHeaders });
    }
    const saved = await db.from("audit_sites").select(siteColumns).eq("user_id", user.id).order("created_at", { ascending: false });
    if (saved.error) throw saved.error;
    const sites = saved.data;
    const requestedSite = request.nextUrl.searchParams.get("site");
    const activeSite = sites.find((site) => site.origin === requestedSite) ?? sites[0];
    if (!activeSite) {
      return NextResponse.json({ reports: [], sites }, { headers: privateHeaders });
    }
    const activeJob = await db.from("audit_jobs").select(jobColumns)
      .eq("user_id", user.id).eq("site", activeSite.origin).in("status", ["queued", "running"]).maybeSingle();
    if (activeJob.error) throw activeJob.error;
    const history = await db.from("site_audits").select("report").eq("user_id", user.id).eq("site", activeSite.origin)
      .order("created_at", { ascending: false }).limit(historyLimit);
    if (history.error) throw history.error;
    return NextResponse.json({
      reports: history.data.map((row) => row.report as Report),
      job: activeJob.data, sites, activeSite: activeSite.origin,
    }, { headers: privateHeaders });
  } catch (error) {
    console.error("Audit history:", error);
    return NextResponse.json({ error: "History is unavailable. Check the Supabase configuration and migration." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site" || !request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "Send the audit from this workspace." }, { status: 403 });
  }
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Sign in to run an audit." }, { status: 401, headers: privateHeaders });
    const db = database();
    if (!db) return NextResponse.json({ error: "Audits are unavailable." }, { status: 503, headers: privateHeaders });
    const body = await request.json().catch(() => null);
    if (typeof body?.url !== "string" || !body.url.trim() || body.url.length > 2_048 || !crawlLimits.includes(body.limit)) {
      return NextResponse.json({ error: "Enter a website URL and select a crawl limit." }, { status: 400 });
    }
    const site = webUrl(body.url);
    const savedSite = await saveSite(db, user.id, site);
    const ownerFields = { workspace_id: user.id, user_id: user.id, site_version: savedSite.created_at };
    if (body.limit > quickCrawlLimit) {
      const { data, error } = await db.from("audit_jobs").insert({
        ...ownerFields, site: site.origin, start_url: site.href, page_limit: body.limit,
      }).select(jobColumns).single();
      if (error?.code === "23505") return NextResponse.json({ error: "This site already has a large audit in progress." }, { status: 409 });
      if (error?.code === "23503") return NextResponse.json({ error: "The saved site was removed before the audit could start." }, { status: 409 });
      if (error) throw error;
      return NextResponse.json({ job: data satisfies AuditJob, savedSite }, { status: 202, headers: privateHeaders });
    }
    if (activeCrawls >= 2) {
      return NextResponse.json({ error: "The crawler is busy. Try again in a moment." }, { status: 429 });
    }
    activeCrawls++;
    let report: Report;
    try { report = await crawl(site, body.limit); } finally { activeCrawls--; }
    const { error } = await db.from("site_audits").insert({
      ...ownerFields, id: report.id, site: report.site, report, created_at: report.createdAt,
    });
    if (error) {
      if (error.code === "23503") return NextResponse.json({ error: "The saved site was removed while the audit was running." }, { status: 409 });
      console.error("Saving audit:", error);
      return NextResponse.json({ error: "The audit finished, but it could not be saved to your account. Try again." }, { status: 503 });
    }
    return NextResponse.json({ report, savedSite }, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof AuditError) return NextResponse.json({ error: error.message }, { status: 422 });
    console.error("Running audit:", error);
    return NextResponse.json({ error: "The audit could not run. Check the website and server configuration." }, { status: 500 });
  }
}
