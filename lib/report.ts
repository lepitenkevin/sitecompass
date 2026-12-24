export const checks = {
  "http-error": { label: "Pages returned an HTTP error", level: "Error", fix: "Restore the affected URL or update the internal links pointing to it." },
  "unreachable": { label: "Pages could not be reached", level: "Error", fix: "Check the server response and update or remove links to unavailable pages." },
  "missing-title": { label: "Pages are missing a title tag", level: "Error", fix: "Add a unique, descriptive title tag to each affected page." },
  "missing-description": { label: "Pages are missing a meta description", level: "Warning", fix: "Write a short, specific summary for each page." },
  "missing-h1": { label: "Pages are missing an H1", level: "Warning", fix: "Add a descriptive H1 that reflects the main content." },
  "multiple-h1": { label: "Pages have multiple H1 headings", level: "Notice", fix: "Review the heading hierarchy and use a clear primary heading." },
  "missing-alt": { label: "Pages contain images without alt attributes", level: "Warning", fix: "Add descriptive alt text to meaningful images and empty alt attributes to decorative images." },
  "duplicate-title": { label: "Pages have duplicate titles", level: "Warning", fix: "Write a distinct title for each indexable page." },
  "long-title": { label: "Pages have long title tags", level: "Notice", fix: "Review titles over 60 characters for clarity and concision." },
  "noindex": { label: "Pages carry a noindex directive", level: "Notice", fix: "Confirm that these pages are intended to be excluded from search results." },
} as const;

export type CheckId = keyof typeof checks;
export type Severity = (typeof checks)[CheckId]["level"];
export const crawlLimits = [5, 10, 20, 100, 500, 1_000] as const;
export const quickCrawlLimit = 20;
export type SavedSite = { origin: string; start_url: string };
export type AuditAccount = { username: string };
export type AuditJob = {
  id: string;
  site: string;
  page_limit: number;
  pages_crawled: number;
  status: "queued" | "running" | "complete" | "failed";
  error: string | null;
};
export type Page = { url: string; status: number | null; title: string; findings: CheckId[] };
export type Report = {
  id: string;
  site: string;
  createdAt: string;
  pages: Page[];
  limit: number;
  startUrl?: string;
  timedOut?: boolean;
  sample?: boolean;
};

export function summarize(report: Report) {
  const counts = { Error: 0, Warning: 0, Notice: 0 };
  const states = { healthy: 0, issues: 0, broken: 0 };
  const affected = new Map<CheckId, Page[]>();

  for (const page of report.pages) {
    for (const finding of page.findings) {
      counts[checks[finding].level]++;
      const pages = affected.get(finding) ?? [];
      pages.push(page);
      affected.set(finding, pages);
    }
    if (page.status === null || page.status >= 400) states.broken++;
    else if (page.findings.length) states.issues++;
    else states.healthy++;
  }

  const score = report.pages.length
    ? Math.max(0, 100 - Math.round((counts.Error * 18 + counts.Warning * 8 + counts.Notice * 4) / report.pages.length))
    : 0;
  const order = { Error: 0, Warning: 1, Notice: 2 };
  const issues = Array.from(affected, ([id, pages]) => ({ id, pages, ...checks[id] }))
    .sort((a, b) => order[a.level] - order[b.level] || b.pages.length - a.pages.length);
  return { counts, states, score, issues };
}

export function domain(site: string) {
  return new URL(site).hostname;
}

export function pagePath(url: string) {
  const { pathname, search } = new URL(url);
  return pathname + search;
}
