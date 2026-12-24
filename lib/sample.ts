import type { CheckId, Report } from "./report";

const site = "https://northstar.studio";
const rows: [string, string, CheckId[], number?][] = [
  ["/", "Northstar Studio", []],
  ["/work", "Our Work", []],
  ["/about", "About Northstar Studio", []],
  ["/contact", "Contact", []],
  ["/services", "Our Services", []],
  ["/work/atlas", "Atlas Case Study", []],
  ["/journal", "Studio Journal", []],
  ["/journal/design-notes", "", ["missing-title", "missing-description", "missing-alt"]],
  ["/journal/field-guide", "", ["missing-title", "missing-description"]],
  ["/work/wayfinder", "Wayfinder Case Study", ["missing-description", "missing-alt", "noindex"]],
  ["/services/brand-strategy", "Brand Strategy", ["missing-description", "missing-h1"]],
  ["/journal/archive", "", ["http-error"], 404],
];

export const sample: Report = {
  id: "sample",
  site,
  createdAt: "2026-12-24T03:42:00.000Z",
  limit: 12,
  sample: true,
  pages: rows.map(([path, title, findings, status = 200]) => ({ url: site + path, title, findings, status })),
};

export const sampleTrend = [
  { date: "Dec 3", score: 62 }, { date: "Dec 7", score: 65 }, { date: "Dec 11", score: 63 },
  { date: "Dec 15", score: 74 }, { date: "Dec 19", score: 79 }, { date: "Dec 24", score: 90 },
];
