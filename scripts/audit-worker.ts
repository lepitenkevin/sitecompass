import { setTimeout as pause } from "node:timers/promises";
import { loadEnvConfig } from "@next/env";
import { AuditError, crawl, webUrl, type CrawlCheckpoint } from "../lib/crawler";
import { database } from "../lib/database";
import type { AuditJob } from "../lib/report";

loadEnvConfig(process.cwd());

type ClaimedJob = AuditJob & { start_url: string; lease_token: string; checkpoint: CrawlCheckpoint | null };
type Database = NonNullable<ReturnType<typeof database>>;

const shutdown = new AbortController();
process.once("SIGINT", () => shutdown.abort());
process.once("SIGTERM", () => shutdown.abort());

async function processAudit(db: Database, job: ClaimedJob) {
  const signal = shutdown.signal;
  async function updateJob(values: Record<string, string | number | CrawlCheckpoint | null>) {
    const { data, error } = await db.from("audit_jobs").update(values)
      .eq("id", job.id).eq("lease_token", job.lease_token).gt("lease_until", new Date().toISOString())
      .select("id").abortSignal(AbortSignal.timeout(10_000)).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("The crawl worker no longer holds this job.");
  }

  let report;
  try {
    report = await crawl(webUrl(job.start_url), job.page_limit, {
      signal,
      timeout: 45 * 60_000,
      checkpoint: job.checkpoint,
      onProgress: (count, checkpoint) => updateJob({
        pages_crawled: count, checkpoint, lease_until: new Date(Date.now() + 120_000).toISOString(),
      }),
    });
  } catch (error) {
    if (signal.aborted) {
      await updateJob({ status: "queued", lease_until: null, lease_token: null });
      return;
    }
    if (!(error instanceof AuditError)) throw error;
    await updateJob({ status: "failed", error: error.message, lease_until: null, lease_token: null, checkpoint: null });
    return;
  }

  const { data, error } = await db.rpc("finish_site_audit_job", {
    job_id: job.id, token: job.lease_token, result: { ...report, id: job.id },
  }).abortSignal(AbortSignal.timeout(15_000));
  if (error) throw error;
  if (!data) throw new Error("The crawl worker lost its claim before saving the report.");
  console.log(`Saved an audit with ${report.pages.length} ${report.pages.length === 1 ? "page" : "pages"}.`);
}

async function main() {
  const db = database();
  if (!db) throw new Error("Configure Supabase before starting the crawl worker.");
  console.log("Crawl worker listening for large audits.");
  while (!shutdown.signal.aborted) {
    try {
      const { data, error } = await db.rpc("claim_site_audit_job")
        .abortSignal(AbortSignal.timeout(10_000)).maybeSingle();
      if (error) throw error;
      if (data) {
        await processAudit(db, data as ClaimedJob);
        continue;
      }
    } catch (error) {
      if (!shutdown.signal.aborted) console.error("Crawl worker:", error);
    }
    await pause(3_000, undefined, { signal: shutdown.signal }).catch(() => undefined);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
