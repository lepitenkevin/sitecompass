"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Activity, ArrowDownToLine, ArrowRight, ArrowUpRight, Check, ChevronDown, CircleAlert, CircleCheck,
  Clock3, Compass, FileText, Globe2, History, Info, LayoutDashboard, LoaderCircle, Plus, Search,
  Trash2, TriangleAlert, X,
} from "lucide-react";
import { checks, crawlLimits, domain, pagePath, quickCrawlLimit, summarize, type AuditJob, type Report, type SavedSite, type Severity } from "@/lib/report";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Issues", icon: CircleAlert },
  { label: "Crawled pages", icon: FileText },
  { label: "Audit history", icon: History },
] as const;
type View = (typeof navigation)[number]["label"];
const severities = [
  { level: "Error", name: "Errors", icon: CircleAlert, detail: "High-impact issues to fix first" },
  { level: "Warning", name: "Warnings", icon: TriangleAlert, detail: "Issues that need attention" },
  { level: "Notice", name: "Notices", icon: Info, detail: "Potential improvements" },
] as const;
const pageSize = 25;
const date = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });

function mergeReports(...lists: Report[][]) {
  return Array.from(new Map(lists.flat().map((report) => [report.id, report])).values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30);
}

async function workspaceFetch(url: string, options?: RequestInit) {
  const response = await fetch(url, { cache: "no-store", ...options });
  if (response.status === 401 && !options?.signal?.aborted) window.location.replace("/login");
  return response;
}

function exportReport(report: Report) {
  const rows = [["URL", "HTTP status", "Title", "Issues"], ...report.pages.map((page) => [
    page.url, page.status ?? "", page.title, page.findings.map((finding) => checks[finding].label).join("; "),
  ])];
  const csv = rows.map((row) => row.map((cell) => {
    const value = String(cell);
    return '"' + ( /^[\s]*[=+\-@\t\r\n]/.test(value) ? "'" + value : value ).replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
  const href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = href;
  link.download = `site-audit-${domain(report.site)}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function Trend({ report, reports }: { report: Report; reports: Report[] }) {
  const points = reports
    .filter((entry) => entry.site === report.site && entry.createdAt <= report.createdAt)
    .slice(0, 6).reverse().map((entry) => ({ date: shortDate.format(new Date(entry.createdAt)), score: summarize(entry).score }));
  const [active, setActive] = useState<number | null>(null);
  const chart = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  useEffect(() => {
    const element = chart.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [points.length > 1]);
  const low = Math.max(0, Math.min(40, Math.floor(Math.min(...points.map((p) => p.score)) / 20) * 20));
  const positions = points.map((point, i) => ({ x: 3 + 94 * i / Math.max(1, points.length - 1), y: 100 - (point.score - low) / (100 - low) * 100 }));
  const levels = Array.from({ length: (100 - low) / 20 + 1 }, (_, i) => 100 - i * 20);
  const change = points.length > 1 ? points.at(-1)!.score - points[0].score : 0;

  return <section className="card trend-card">
    <div className="card-heading">
      <div><h2>Health trend</h2><p>Site health across recent audits</p></div>
      {points.length > 1 && <span className={`trend-badge ${change < 0 ? "trend-down" : ""}`}><ArrowUpRight size={14} />{change > 0 ? "+" : ""}{change} pts</span>}
    </div>
    {points.length < 2 ? <div className="trend-empty"><Activity size={22} /><p>Run another audit for this site to see its trend.</p></div> :
      <div className="chart">
        <div className="plot" ref={chart}>
          {levels.map((level) => <div className="gridline" key={level} style={{ top: `${100 - (level - low) / (100 - low) * 100}%` }}><span>{level}</span></div>)}
          <div className="chart-fill" style={{ clipPath: `polygon(${positions.map((p) => `${p.x}% ${p.y}%`).join(", ")}, 97% 100%, 3% 100%)` }} />
          {positions.slice(1).map((point, i) => {
            const start = positions[i];
            const dx = (point.x - start.x) * size.width / 100;
            const dy = (point.y - start.y) * size.height / 100;
            return <div className="chart-line" key={i} style={{ left: `${start.x}%`, top: `${start.y}%`, width: Math.hypot(dx, dy), transform: `rotate(${Math.atan2(dy, dx)}rad)` }} />;
          })}
          {positions.map((point, i) => <button className="chart-point" type="button" key={i} aria-label={`${points[i].date}, score ${points[i].score}`} style={{ left: `${point.x}%`, top: `${point.y}%` }} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} onClick={() => setActive(i)}>
            {(active === i || (active === null && i === points.length - 1)) && <span className="point-label">{points[i].score}</span>}
          </button>)}
          {positions.map((point, i) => <span className="chart-date" key={i} style={{ left: `${point.x}%` }}>{points[i].date}</span>)}
        </div>
      </div>}
  </section>;
}

export default function Dashboard({ username }: { username: string }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<View>("Overview");
  const [filter, setFilter] = useState<Severity | "All">("All");
  const [pageFilter, setPageFilter] = useState("All pages");
  const [query, setQuery] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [limit, setLimit] = useState(10);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);
  const [job, setJob] = useState<AuditJob | null>(null);
  const [sites, setSites] = useState<SavedSite[]>([]);
  const [activeSite, setActiveSite] = useState("");
  const [requestedSite, setRequestedSite] = useState<{ origin: string } | null>(null);
  const [addingSite, setAddingSite] = useState(false);
  const [siteToDelete, setSiteToDelete] = useState<SavedSite | null>(null);
  const [deletingSite, setDeletingSite] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const report = reports.find((entry) => entry.id === selected);
  const savedSite = sites.find((site) => site.origin === activeSite);
  const { counts, states, score, issues } = summarize(report);

  useEffect(() => {
    let live = true;
    const params = new URLSearchParams(window.location.search);
    const origin = requestedSite?.origin ?? params.get("site");
    const endpoint = origin ? `/api/audits?site=${encodeURIComponent(origin)}` : "/api/audits";
    const authMessage = params.get("auth");
    if (authMessage) {
      if (authMessage === "signout-failed") setNotice("Sign-out failed. Try again.");
      params.delete("auth");
      window.history.replaceState(null, "", params.size ? `?${params}` : "/");
    }
    workspaceFetch(endpoint).then(async (response) => {
      const result = await response.json();
      if (!live) return;
      if (!response.ok) throw new Error(result.error);
      const existing: Report[] = result.reports;
      setSites(result.sites ?? []);
      setActiveSite(result.activeSite ?? "");
      setJob(result.job ?? null);
      setReports(existing);
      setSelected(existing[0]?.id ?? null);
    }).catch((reason) => {
      if (!live) return;
      setNotice(reason instanceof Error ? reason.message : "The workspace could not load.");
    }).finally(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, [requestedSite]);

  const jobId = job?.id;
  useEffect(() => {
    if (!jobId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const response = await workspaceFetch(`/api/audits?job=${jobId}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (response.status === 404) {
          setJob(null);
          setNotice("This workspace could not find the queued audit.");
          return;
        }
        if (response.ok) {
          const result = await response.json();
          if (controller.signal.aborted) return;
          if (result.job.status === "complete" && result.report) {
            setReports((previous) => mergeReports([result.report], previous));
            setSelected(result.report.id);
            setView("Overview");
            setJob(null);
            return;
          }
          if (result.job.status === "failed") {
            setNotice(result.job.error ?? "The large audit could not finish.");
            setJob(null);
            return;
          }
          setJob(result.job);
        }
      } catch { /* Retry a temporary connection failure. */ }
      if (!controller.signal.aborted) timer = setTimeout(poll, 3_000);
    }

    timer = setTimeout(poll, 1_000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [jobId]);

  function navigate(next: View, severity: Severity | "All" = "All", pages = "All pages") {
    setView(next);
    setFilter(severity);
    setPageFilter(pages);
    setQuery("");
    setPageIndex(0);
    setExpanded(null);
  }

  function openAudit(prefill = "") {
    setAddingSite(false);
    setUrl(prefill || savedSite?.start_url || "");
    setLimit(report?.limit ?? 10);
    setError("");
    dialog.current?.showModal();
  }

  function rememberSite(origin: string) {
    const next = new URL(window.location.href);
    if (origin) next.searchParams.set("site", origin);
    else next.searchParams.delete("site");
    window.history.replaceState(null, "", next);
  }

  function chooseSite(origin: string) {
    rememberSite(origin);
    setReady(false);
    setJob(null);
    setNotice("");
    setActiveSite(origin);
    setSelected(null);
    setReports([]);
    setRequestedSite({ origin });
    navigate("Overview");
  }

  function openAddSite() {
    setAddingSite(true);
    setUrl("");
    setError("");
    dialog.current?.showModal();
  }

  function openDeleteSite(site: SavedSite) {
    setSiteToDelete(site);
    setDeleteError("");
    deleteDialog.current?.showModal();
  }

  async function deleteSite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!siteToDelete || deletingSite) return;
    setDeletingSite(true);
    setDeleteError("");
    try {
      const response = await workspaceFetch("/api/sites", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origin: siteToDelete.origin, created_at: siteToDelete.created_at }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "The site could not be deleted.");
      const otherSites = sites.filter((site) => site.origin !== siteToDelete.origin);
      setSites(otherSites);
      chooseSite(otherSites[0]?.origin ?? "");
      if (result.removed) setNotice(`${domain(siteToDelete.origin)} was deleted.`);
      deleteDialog.current?.close();
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : "The site could not be deleted.");
    } finally {
      setDeletingSite(false);
    }
  }

  async function runAudit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running) return;
    setRunning(true);
    setError("");
    setNotice("");
    try {
      const response = await workspaceFetch(addingSite ? "/api/sites" : "/api/audits", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(addingSite ? { url } : { url, limit }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "The audit could not run.");
      if (addingSite) {
        chooseSite(result.site.origin);
        dialog.current?.close();
        return;
      }
      if (result.savedSite.origin !== activeSite) {
        chooseSite(result.savedSite.origin);
      } else if (result.job) {
        setJob(result.job);
      } else {
        setReports((previous) => mergeReports([result.report], previous));
        setSelected(result.report.id);
        navigate("Overview");
      }
      dialog.current?.close();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The audit could not run. Try again.");
    } finally {
      setRunning(false);
    }
  }

  const breakdown = [
    { label: "Healthy", count: states.healthy, color: "green" },
    { label: "Have issues", count: states.issues, color: "amber" },
    { label: "Broken", count: states.broken, color: "red" },
  ];
  const displayPages = report?.pages.filter((page) => {
    const label = page.status === null || page.status >= 400 ? "Broken" : page.findings.length ? "Have issues" : "Healthy";
    return (pageFilter === "All pages" || pageFilter === label) && `${page.url} ${page.title}`.toLowerCase().includes(query.trim().toLowerCase());
  }) ?? [];
  const pageOffset = pageIndex * pageSize;

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Compass size={23} strokeWidth={2.2} /></span><span>Sitecompass<span className="brand-dot">.</span></span></div>
      <div className="sidebar-project">
        <span className="site-icon"><Globe2 size={18} /></span>
        <div><span className="project-label">CURRENT SITE</span><strong>{activeSite ? domain(activeSite) : "No saved sites"}</strong></div>
      </div>
      <div className="nav-label">*SITE AUDIT*</div>
      <nav className="flex flex-col gap-1.5" aria-label="Site audit">
        {navigation.map(({ label, icon: Icon }) => <button key={label} className={`nav-link ${view === label ? "nav-active" : ""}`} onClick={() => navigate(label)} aria-label={label} aria-current={view === label ? "page" : undefined}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{view === label && <span className="nav-indicator" />}</button>)}
      </nav>
    </aside>

    <main className="main">
      <header className="topbar">
        <div className="breadcrumb"><Compass size={17} /><span>Site Audit</span><span className="crumb-divider">/</span><strong>{view}</strong></div>
        <div className="topbar-actions">
          <form action="/auth/signout" method="post" className="account-actions"><span className="account-name" title={username}>{username}</span><button className="button secondary">Sign out</button></form>
          <button className="button primary" disabled={!ready} onClick={() => openAudit()}><Plus size={17} /> New audit</button>
        </div>
      </header>

      <div className="content">
        <div className="page-header">
          <div>
            <div className="eyebrow"><span /> TECHNICAL SEO</div>
            <h1>{view === "Overview" ? "Site Audit" : view}</h1>
            <p>{view === "Overview" ? "Monitor your site’s health and see what needs fixing." : view === "Issues" ? "Review affected pages and prioritize technical fixes." : view === "Crawled pages" ? "Inspect the URLs and HTTP responses from this audit." : "Open previous reports to see how your site has changed."}</p>
          </div>
          {report && view !== "Audit history" && <button className="button secondary" onClick={() => exportReport(report)}><ArrowDownToLine size={16} /> Export CSV</button>}
        </div>
        <div className="site-controls">
          <label htmlFor="saved-site">Saved sites</label>
          <select id="saved-site" disabled={!ready || !sites.length} value={activeSite} onChange={(event) => chooseSite(event.target.value)}>
            {!sites.length && <option value="">No saved sites</option>}
            {sites.map((site) => <option key={site.origin} value={site.origin}>{domain(site.origin)}</option>)}
          </select>
          <button className="button secondary" disabled={!ready} onClick={openAddSite}><Plus size={16} /> Add site</button>
          {savedSite && <button className="button secondary delete-site-button" disabled={!ready} onClick={() => openDeleteSite(savedSite)}><Trash2 size={16} /> Delete site</button>}
        </div>

        {notice && <div className="status-message" role="status"><Info size={17} />{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")}><X size={16} /></button></div>}
        {job && <div className="crawl-progress" role="status">
          <div><strong>{job.status === "queued" ? "Audit queued" : "Audit running"} · {domain(job.site)}</strong><span>{job.pages_crawled.toLocaleString()} / {job.page_limit.toLocaleString()} pages</span></div>
          <progress aria-label="Crawl progress" value={job.pages_crawled} max={job.page_limit} />
        </div>}

        {!report && view !== "Audit history" && <section className="card empty">
          <Globe2 size={20} />{!ready ? "Loading site history…" : activeSite ? "Run an audit to see this site’s health and issues." : "Add a site to start saving audits to your account."}
        </section>}
        {report && view !== "Audit history" && <div className="report-bar">
          <span className="report-icon"><Globe2 size={19} /></span>
          <strong className="report-domain">{domain(report.site)}</strong>
          <span className="report-date"><Clock3 size={15} /> Audited {date.format(new Date(report.createdAt))}</span>
          <button className="text-button report-action" disabled={!ready} onClick={() => openAudit(report.startUrl ?? report.site)}>Run again <ArrowRight size={15} /></button>
        </div>}
        {view !== "Audit history" && report?.timedOut && <div className="status-message"><Clock3 size={17} />The time limit was reached. This report includes the pages completed before it ended.</div>}

        {report && view === "Overview" && <>
          <div className="overview-grid">
            <section className="card health-card">
              <div className="card-heading"><div><h2>Site health</h2><p>Overall technical SEO score</p></div><span className="health-icon"><Activity size={17} /></span></div>
              <div className="health-body">
                <div className="score-ring" style={{ background: `conic-gradient(#6548ee ${score}%, #eeeafb 0)` }} role="img" aria-label={`Site health score ${score} out of 100`}>
                  <div className="score-center"><strong>{score}<span>%</span></strong><span>HEALTH SCORE</span></div>
                </div>
                <div className="health-copy">
                  <span className={`score-rating ${score < 70 ? "rating-low" : ""}`}><span />{score >= 85 ? "Good health" : score >= 70 ? "Fair health" : "Needs attention"}</span>
                  <p>Based on issues found across {report.pages.length} crawled {report.pages.length === 1 ? "page" : "pages"}.</p>
                </div>
              </div>
            </section>
            <Trend key={report.id} report={report} reports={reports} />
          </div>
          <div className="stats-grid">
            {severities.map(({ level, name, icon: Icon, detail }) => <button key={level} className="card stat-card" onClick={() => navigate("Issues", level)}>
              <div className="stat-top"><span className={`severity-icon ${level.toLowerCase()}`}><Icon size={18} /></span><span>{name}</span><ArrowUpRight className="stat-arrow" size={17} /></div>
              <strong>{counts[level]}</strong><span className="stat-detail">{detail}</span>
            </button>)}
          </div>
          <div className="details-grid">
            <section className="card">
              <div className="card-heading"><div><h2>Top issues</h2><p>Start with the issues that matter most</p></div><button className="text-button" onClick={() => navigate("Issues")}>All issues <ArrowRight size={15} /></button></div>
              <div className="issue-preview">
                {issues.length ? issues.slice(0, 4).map((issue) => <button className="issue-row" key={issue.id} onClick={() => { navigate("Issues", issue.level); setExpanded(issue.id); }}>
                  <span className={`issue-dot ${issue.level.toLowerCase()}`} /><span>{issue.label}</span><span className="affected">{issue.pages.length} {issue.pages.length === 1 ? "page" : "pages"}</span><ArrowRight size={15} />
                </button>) : <div className="empty"><CircleCheck size={21} /> No issues found.</div>}
              </div>
            </section>
            <section className="card">
              <div className="card-heading"><div><h2>Crawled pages</h2><p>Status of pages in this audit</p></div><span className="pages-total">{report.pages.length} total</span></div>
              <div className="page-breakdown">
                <div className="stacked" aria-hidden="true">{breakdown.filter((item) => item.count).map((item) => <span className={item.color} key={item.label} style={{ flexGrow: item.count }} />)}</div>
                {breakdown.map((item) => <button className="breakdown-row" key={item.label} onClick={() => navigate("Crawled pages", "All", item.label)}><span className={`legend-dot ${item.color}`} /><span>{item.label}</span><strong>{item.count}</strong></button>)}
              </div>
            </section>
          </div>
        </>}

        {report && view === "Issues" && <section className="card list-card">
          <div className="card-heading"><div><h2>Audit findings</h2><p>{issues.length} issue types across {report.pages.length} pages</p></div></div>
          <div className="filters" aria-label="Filter by severity">{(["All", "Error", "Warning", "Notice"] as const).map((value) => <button key={value} aria-pressed={filter === value} onClick={() => { setFilter(value); setExpanded(null); }}>{value === "All" ? "All issues" : `${value}s`}</button>)}</div>
          {issues.filter((issue) => filter === "All" || issue.level === filter).length ? issues.filter((issue) => filter === "All" || issue.level === filter).map((issue) => <div className="issue-item" key={issue.id}>
            <button className="issue-row" aria-expanded={expanded === issue.id} onClick={() => setExpanded(expanded === issue.id ? null : issue.id)}><span className={`issue-dot ${issue.level.toLowerCase()}`} /><span>{issue.label}</span><span className="affected">{issue.pages.length} affected</span><ChevronDown size={16} /></button>
            {expanded === issue.id && <div className="issue-detail"><p>{issue.fix}</p><ul>{issue.pages.map((page) => <li key={page.url}><a href={page.url} target="_blank" rel="noreferrer">{pagePath(page.url)} <ArrowUpRight size={13} /></a></li>)}</ul></div>}
          </div>) : <div className="empty"><CircleCheck size={21} /> No issues match this filter.</div>}
        </section>}

        {report && view === "Crawled pages" && <section className="card list-card">
          <div className="card-heading"><div><h2>Page inventory</h2><p>{displayPages.length} of {report.pages.length} crawled pages</p></div></div>
          <div className="page-filters"><label className="search"><Search size={17} /><input placeholder="Search URLs or titles" aria-label="Search URLs or titles" value={query} onChange={(event) => { setQuery(event.target.value); setPageIndex(0); }} /></label><select aria-label="Page status" value={pageFilter} onChange={(event) => { setPageFilter(event.target.value); setPageIndex(0); }}>{["All pages", ...breakdown.map((item) => item.label)].map((label) => <option key={label}>{label}</option>)}</select></div>
          {displayPages.length ? <div className="table-scroll"><table><thead><tr><th>Page</th><th>HTTP status</th><th>Findings</th></tr></thead><tbody>
            {displayPages.slice(pageOffset, pageOffset + pageSize).map((page) => <tr key={page.url}><td><a href={page.url} target="_blank" rel="noreferrer">{pagePath(page.url)} <ArrowUpRight size={14} /></a>{page.title && <small>{page.title}</small>}</td><td>{page.status ?? "Unreachable"}</td><td>{page.findings.length}</td></tr>)}
          </tbody></table></div> : <div className="empty"><Search size={20} /> No pages match your filters.</div>}
          {displayPages.length > pageSize && <div className="pagination"><span>{pageOffset + 1}–{Math.min(pageOffset + pageSize, displayPages.length)} of {displayPages.length}</span><button className="button secondary" disabled={!pageIndex} onClick={() => setPageIndex(pageIndex - 1)}>Previous</button><button className="button secondary" disabled={pageOffset + pageSize >= displayPages.length} onClick={() => setPageIndex(pageIndex + 1)}>Next</button></div>}
        </section>}

        {view === "Audit history" && <section className="card list-card">
          <div className="card-heading"><div><h2>Saved reports</h2><p>{reports.length} completed {reports.length === 1 ? "audit" : "audits"}</p></div></div>
          {reports.map((entry) => <button className="history-row" key={entry.id} onClick={() => { setSelected(entry.id); navigate("Overview"); }}>
            <span className="report-icon"><Globe2 size={18} /></span><span><strong>{domain(entry.site)}</strong><small>{date.format(new Date(entry.createdAt))}</small></span><span className="history-score">{summarize(entry).score}%</span><ArrowRight size={16} />
          </button>)}
        </section>}
      </div>
    </main>

    <dialog ref={dialog} className="audit-dialog" aria-labelledby="audit-dialog-title" onCancel={(event) => { if (running) event.preventDefault(); }}>
      <form onSubmit={runAudit}>
        <div className="dialog-header"><span className="report-icon"><Globe2 size={22} /></span><button type="button" className="icon-button" aria-label="Close new audit" onClick={() => dialog.current?.close()} disabled={running}><X size={20} /></button></div>
        <h2 id="audit-dialog-title">{addingSite ? "Add a site" : "Run a site audit"}</h2><p>{addingSite ? "Save a public website to your account." : "Enter a public website to check its pages for technical SEO issues."}</p>
        <label htmlFor="audit-url">Website URL</label>
        <input id="audit-url" name="url" autoFocus required maxLength={2048} placeholder="https://example.com" value={url} onChange={(event) => setUrl(event.target.value)} disabled={running} />
        {!addingSite && <><label htmlFor="audit-limit">Page limit</label>
        <select id="audit-limit" value={limit} onChange={(event) => setLimit(Number(event.target.value))} disabled={running}>{crawlLimits.map((value) => <option key={value} value={value}>Up to {value.toLocaleString()} pages</option>)}</select>
        {limit > quickCrawlLimit && <p className="run-status">Large audits run in the background. You can close this tab and return later.</p>}</>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {running && !addingSite && limit <= quickCrawlLimit && <p className="run-status" role="status">Checking public pages. This can take up to 30 seconds.</p>}
        <div className="dialog-actions"><button type="button" className="button secondary" disabled={running} onClick={() => dialog.current?.close()}>Cancel</button><button className="button primary" disabled={running}>{running ? <LoaderCircle size={17} className="animate-spin" /> : <Check size={17} />}{addingSite ? running ? "Saving…" : "Add site" : running ? limit > quickCrawlLimit ? "Queueing audit…" : "Running audit…" : "Run audit"}</button></div>
      </form>
    </dialog>

    <dialog ref={deleteDialog} className="audit-dialog" aria-labelledby="delete-site-title" aria-describedby="delete-site-description" onCancel={(event) => { if (deletingSite) event.preventDefault(); }}>
      <form onSubmit={deleteSite}>
        <h2 id="delete-site-title">Delete this site?</h2>
        <p id="delete-site-description">Deleting <strong>{siteToDelete?.origin}</strong> permanently removes its audit history and cancels its queued or running audits.</p>
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        <div className="dialog-actions">
          <button type="button" className="button secondary" autoFocus disabled={deletingSite} onClick={() => deleteDialog.current?.close()}>Cancel</button>
          <button type="submit" className="button destructive" disabled={deletingSite}>{deletingSite ? "Deleting…" : "Delete site"}</button>
        </div>
      </form>
    </dialog>
  </div>;
}
