import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { randomUUID } from "node:crypto";
import { load } from "cheerio";
import ipaddr from "ipaddr.js";
import robotsParser from "robots-parser";
import type { Page, Report } from "./report";

const agentName = "SitecompassBot";
const maxBody = 1_000_000;
const redirectCodes = [301, 302, 303, 307, 308];
const nonPage = /\.(?:avif|css|gif|ico|jpe?g|js|json|mp[34]|pdf|png|svg|webp|woff2?|xml|zip)$/i;

export class AuditError extends Error {}

export function webUrl(input: string, base?: URL) {
  const value = input.trim();
  let url: URL;
  try {
    url = base ? new URL(value, base) : new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    throw new AuditError("Enter a valid website URL.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port ||
    !url.hostname.includes(".") || ipaddr.isValid(url.hostname) || url.hostname.endsWith(".") ||
    /\.(?:local|localhost|internal|home|test|invalid|onion|arpa)$/i.test(url.hostname)
  ) {
    throw new AuditError("Enter a public website using a standard HTTP or HTTPS port.");
  }
  url.hash = "";
  return url;
}

async function requestPage(url: URL, signal: AbortSignal) {
  signal.throwIfAborted();
  const addresses = await lookup(url.hostname, { all: true });
  if (!addresses.length || addresses.some(({ address }) => ipaddr.process(address).range() !== "unicast")) {
    throw new AuditError("This website resolves to a non-public network address.");
  }
  const address = addresses.find((entry) => entry.family === 4) ?? addresses[0];
  const transport = url.protocol === "https:" ? https : http;
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(5_000)]);

  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const request = transport.request({
      hostname: address.address,
      family: address.family,
      servername: url.hostname,
      path: url.pathname + url.search,
      agent: false,
      signal: requestSignal,
      headers: { Host: url.host, "User-Agent": agentName + "/1.0", Accept: "text/html,text/plain,*/*;q=0.3" },
    }, (response) => {
      const status = response.statusCode ?? 0;
      const contentType = response.headers["content-type"] ?? "";
      if (redirectCodes.includes(status) || (contentType && !/(?:text\/(?:html|plain)|application\/xhtml\+xml)/i.test(contentType))) {
        resolve({ status, headers: response.headers, body: "" });
        response.destroy();
        return;
      }
      let size = 0;
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBody) {
          // Keep the head and initial links from large documents.
          resolve({ status, headers: response.headers, body: Buffer.concat(chunks).toString("utf8") });
          response.destroy();
        } else chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("end", () => resolve({ status, headers: response.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    request.on("error", reject);
    request.end();
  });
}

export type CrawlCheckpoint = { pages: Page[]; seen: string[]; queue: string[]; attempts: number };

type CrawlOptions = {
  timeout?: number;
  signal?: AbortSignal;
  checkpoint?: CrawlCheckpoint | null;
  onProgress?: (count: number, checkpoint: CrawlCheckpoint) => Promise<void>;
};

export async function crawl(site: URL, limit: number, options: CrawlOptions = {}): Promise<Report> {
  const timeout = AbortSignal.timeout(options.timeout ?? 24_000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  const rootHost = site.hostname.replace(/^www\./, "");
  const inScope = (url: URL) => url.hostname.replace(/^www\./, "") === rootHost;
  const rules = new Map<string, Promise<ReturnType<typeof robotsParser> | null>>();

  async function follow(url: URL): Promise<{ url: URL; response: Awaited<ReturnType<typeof requestPage>> } | null> {
    for (let hop = 0; hop < 5; hop++) {
      let policy = rules.get(url.origin);
      if (!policy) {
        const robotsUrl = new URL("/robots.txt", url);
        policy = (async () => {
          try {
            let destination = robotsUrl;
            for (let redirect = 0; redirect < 5; redirect++) {
              const result = await requestPage(destination, signal);
              if (redirectCodes.includes(result.status) && result.headers.location) {
                destination = webUrl(result.headers.location, destination);
                if (!inScope(destination)) return null;
                continue;
              }
              if (result.status >= 500 || result.status === 429) return null;
              return robotsParser(robotsUrl.href, result.status < 400 ? result.body : "");
            }
            return null;
          } catch (error) {
            if (error instanceof AuditError) throw error;
            return null;
          }
        })();
        rules.set(url.origin, policy);
      }
      const robots = await policy;
      if (!robots || robots.isAllowed(url.href, agentName) === false) return null;

      const response = await requestPage(url, signal);
      if (!redirectCodes.includes(response.status) || !response.headers.location) return { url, response };
      url = webUrl(response.headers.location, url);
      if (!inScope(url)) return null;
    }
    return null;
  }

  async function inspect(url: URL) {
    let result;
    try {
      result = await follow(url);
    } catch (error) {
      if (signal.aborted) return null;
      if (error instanceof AuditError && url.href === site.href) throw error;
      return { page: { url: url.href, status: null, title: "", findings: ["unreachable"] } satisfies Page, links: [] };
    }
    if (!result) return null;

    const { response } = result;
    const page: Page = { url: result.url.href, status: response.status, title: "", findings: [] };
    const links: URL[] = [];
    if (response.status >= 400) page.findings.push("http-error");
    if (response.status >= 200 && response.status < 300 && response.body && (!response.headers["content-type"] || /html/i.test(response.headers["content-type"]))) {
      const $ = load(response.body);
      page.title = $("head title").first().text().trim().slice(0, 300);
      const description = $('meta[name="description" i]').first().attr("content")?.trim();
      const headings = $("h1").filter((_, heading) => Boolean($(heading).text().trim())).length;
      if (!page.title) page.findings.push("missing-title");
      if (page.title.length > 60) page.findings.push("long-title");
      if (!description) page.findings.push("missing-description");
      if (!headings) page.findings.push("missing-h1");
      if (headings > 1) page.findings.push("multiple-h1");
      if ($("img:not([alt])").length) page.findings.push("missing-alt");
      const directives = [$('meta[name="robots" i], meta[name="googlebot" i]').map((_, meta) => $(meta).attr("content")).get().join(","), response.headers["x-robots-tag"]].join(",");
      if (/\b(?:noindex|none)\b/i.test(directives)) page.findings.push("noindex");

      for (const anchor of $("a[href]").slice(0, Math.max(250, limit * 2)).toArray()) {
        const href = $(anchor).attr("href");
        if (!href || href.length > 2_048 || href.startsWith("#")) continue;
        try {
          const link = webUrl(href, result.url);
          if (inScope(link) && !nonPage.test(link.pathname)) links.push(link);
        } catch { /* Ignore links outside the supported URL scope. */ }
      }
    }
    return { page, links };
  }

  const pages = new Map<string, Page>(options.checkpoint?.pages.map((page) => [page.url, page]));
  const seen = new Set(options.checkpoint?.seen ?? [site.href]);
  const queue = options.checkpoint?.queue.map((href) => webUrl(href)) ?? [site];
  const frontierLimit = Math.max(200, limit * 5);
  let attempts = options.checkpoint?.attempts ?? 0;
  let lastProgress = Date.now();
  function saveProgress() {
    return options.onProgress?.(pages.size, {
      pages: Array.from(pages.values()), seen: Array.from(seen), queue: queue.map((link) => link.href), attempts,
    });
  }

  while (queue.length && pages.size < limit && attempts < limit * 2 && !signal.aborted) {
    const batch = queue.splice(0, Math.min(3, limit - pages.size, limit * 2 - attempts));
    const results = await Promise.all(batch.map(inspect));
    if (options.signal?.aborted) {
      queue.unshift(...batch);
      break;
    }
    attempts += batch.length;
    for (const result of results) {
      if (!result) continue;
      pages.set(result.page.url, result.page);
      seen.add(result.page.url);
      for (const link of result.links) {
        if (link.href.length > 2_048 || seen.has(link.href) || seen.size >= frontierLimit) continue;
        seen.add(link.href);
        queue.push(link);
      }
    }
    if (options.onProgress && Date.now() - lastProgress >= 4_000) {
      await saveProgress();
      lastProgress = Date.now();
    }
    if (options.onProgress && queue.length && pages.size < limit && !signal.aborted) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  if (options.signal?.aborted) await saveProgress();
  options.signal?.throwIfAborted();
  if (!pages.size) throw new AuditError(signal.aborted
    ? "The crawl timed out before it could audit a page."
    : "No pages were available to audit. Check the URL and the site's robots.txt rules.");

  const titleGroups = new Map<string, Page[]>();
  for (const page of pages.values()) {
    if (!page.title) continue;
    const key = page.title.toLowerCase().replace(/\s+/g, " ");
    const group = titleGroups.get(key) ?? [];
    group.push(page);
    titleGroups.set(key, group);
  }
  for (const group of titleGroups.values()) {
    if (group.length > 1) group.forEach((page) => page.findings.push("duplicate-title"));
  }
  return {
    id: randomUUID(), site: site.origin, startUrl: site.href, createdAt: new Date().toISOString(),
    pages: Array.from(pages.values()), limit, timedOut: signal.aborted,
  };
}
