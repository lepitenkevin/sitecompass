"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { positionPageSize, type PositionSource, type TrackedKeyword } from "@/lib/positions";
import { domain, type SavedSite } from "@/lib/report";
import PositionOverview from "./position-overview";
import "./positions.css";

const shortDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const dateLabel = (date: string) => shortDate.format(new Date(date));

export default function PositionTracker({ sites, site }: { sites: SavedSite[]; site: SavedSite }) {
  const router = useRouter();
  const [view, setView] = useState<"overview" | "keywords">("overview");
  const [source, setSource] = useState<PositionSource>("manual");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [rows, setRows] = useState<TrackedKeyword[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [position, setPosition] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [message, setMessage] = useState<{ error: boolean; text: string }>();

  useEffect(() => {
    if (view !== "keywords") return;
    const controller = new AbortController();
    const query = new URLSearchParams({ site: site.origin, source, page: String(page) });
    setLoading(true);
    setLoadError("");
    fetch(`/api/positions?${query}`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      if (controller.signal.aborted) return;
      if (response.status === 401) return window.location.replace("/login");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Position data could not be loaded.");
      if (controller.signal.aborted) return;
      setRows(result.keywords);
      setTotal(result.total);
    }).catch((error) => {
      if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "Position data could not be loaded.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [site.origin, source, page, reload, view]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const file = new FormData(form).get("csv");
    setSaving(true);
    setMessage(undefined);
    try {
      let input: { csv?: string; keyword?: string; position?: number | null };
      if (source === "search-console") {
        if (!(file instanceof File) || !file.size || file.size > 512_000) throw new Error("Choose a Queries CSV file under 500 KB.");
        input = { csv: await file.text() };
      } else {
        input = { keyword, position: position === "" ? null : Number(position) };
      }
      const response = await fetch("/api/positions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ site: site.origin, version: site.created_at, source, date, ...input }),
      });
      if (response.status === 401) return window.location.replace("/login");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save keyword positions.");
      const summary = source === "manual" ? "Keyword saved." :
        `Saved ${result.saved} ${result.saved === 1 ? "query" : "queries"}.${result.skipped ? ` Skipped ${result.skipped} without positions.` : ""}`;
      setMessage({ error: false, text: summary });
      form.reset();
      setKeyword("");
      setPosition("");
      setPage(1);
      setReload((value) => value + 1);
    } catch (error) {
      setMessage({ error: true, text: error instanceof Error ? error.message : "Could not save keyword positions." });
    } finally {
      setSaving(false);
    }
  }

  const offset = (page - 1) * positionPageSize;
  return <>
    <div className="site-controls position-tools">
      <label htmlFor="position-site">Project</label>
      <select id="position-site" value={site.origin} disabled={saving} onChange={(event) => router.replace(`?site=${encodeURIComponent(event.target.value)}`)}>
        {sites.map(({ origin }) => <option key={origin} value={origin}>{domain(origin)}</option>)}
      </select>
    </div>
    <div className="audit-views" aria-label="Position source">
      {(["manual", "search-console"] as const).map((value) => <button key={value} className="button secondary" aria-pressed={source === value} disabled={saving} onClick={() => {
        if (source === value) return;
        setLoading(true);
        setSource(value);
        setPage(1);
        setMessage(undefined);
      }}>{value === "manual" ? "Manual positions" : "Search Console"}</button>)}
    </div>
    <nav className="rank-tabs" aria-label="Position tracking views">
      <button type="button" aria-pressed={view === "overview"} disabled={saving} onClick={() => setView("overview")}>Overview</button>
      <button type="button" aria-pressed={view === "keywords"} disabled={saving} onClick={() => setView("keywords")}>Keywords</button>
    </nav>
    {view === "overview" ? <PositionOverview key={source} site={site.origin} source={source} revision={reload} openKeywords={() => setView("keywords")} /> : <>
    <section className="card workspace-form-card">
      <h2>{source === "manual" ? "Record a keyword position" : "Import Search Console positions"}</h2>
      {source === "manual" ?
        <p>Leave position blank to track a keyword before you have its rank.</p> :
        <p>Export the Search results report and upload <strong>Queries.csv</strong>. Use the end date of the export’s date range. <a className="workspace-doc" href="https://support.google.com/webmasters/answer/12919797?hl=en" target="_blank" rel="noreferrer">Export instructions</a></p>}
      <form className="workspace-form" key={source} onSubmit={submit}>
        {source === "manual" ? <>
          <label>Keyword<input value={keyword} onChange={(event) => setKeyword(event.target.value)} maxLength={200} required disabled={saving} /></label>
          <label>Position<input type="number" min={1} max={10000} value={position} onChange={(event) => setPosition(event.target.value)} disabled={saving} /></label>
        </> : <label>Queries CSV<input name="csv" type="file" accept=".csv,text/csv" required disabled={saving} /></label>}
        <label>{source === "manual" ? "Date observed" : "Export end date"}<input type="date" value={date} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setDate(event.target.value)} required disabled={saving} /></label>
        <button className="button primary" disabled={saving}>{saving ? "Saving…" : source === "manual" ? "Save keyword" : "Import CSV"}</button>
      </form>
      {message && <p className={message.error ? "workspace-error" : "workspace-success"} role={message.error ? "alert" : "status"}>{message.text}</p>}
    </section>
    <section className="card list-card" aria-busy={loading}>
      <div className="card-heading"><div><h2>Keyword positions</h2><p>{source === "search-console" ? "Average positions from your Search Console exports" : "Positions you recorded manually"}</p></div></div>
      {loading ? <div className="empty" role="status">Loading positions…</div> : loadError ? <div className="empty workspace-error" role="alert">{loadError} <button className="text-button" onClick={() => setReload((value) => value + 1)}>Retry</button></div> :
        rows.length ? <>
          <div className="table-scroll"><table className="workspace-table">
            <thead><tr><th scope="col">Keyword</th><th scope="col">Position</th><th scope="col">Change</th><th scope="col">Last updated</th><th scope="col">History</th></tr></thead>
            <tbody>{rows.map((row) => {
              const [latest, previous] = row.snapshots;
              const change = latest && previous ? Math.round((previous.position - latest.position) * 100) / 100 : null;
              return <tr key={row.id}>
                <td><strong>{row.keyword}</strong></td>
                <td>{latest?.position ?? "—"}</td>
                <td className={change !== null && change > 0 ? "position-change-up" : change !== null && change < 0 ? "position-change-down" : undefined}>
                  {change === null ? "—" : change > 0 ? `+${change}` : change}
                </td>
                <td>{latest ? dateLabel(latest.observed_on) : "—"}</td>
                <td>{row.snapshots.length ? <details><summary>Recent positions</summary><ol>{row.snapshots.map(({ observed_on, position: rank }) => <li key={observed_on}><time dateTime={observed_on}>{dateLabel(observed_on)}</time><strong>{rank}</strong></li>)}</ol></details> : "—"}</td>
              </tr>;
            })}</tbody>
          </table></div>
          <div className="pagination"><span>{offset + 1}–{offset + rows.length} of {total}</span>
            {total > positionPageSize && <><button className="button secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><button className="button secondary" disabled={offset + positionPageSize >= total} onClick={() => setPage(page + 1)}>Next</button></>}
          </div>
        </> : <div className="empty">No keywords tracked for this source yet.</div>}
    </section>
    </>}
  </>;
}
