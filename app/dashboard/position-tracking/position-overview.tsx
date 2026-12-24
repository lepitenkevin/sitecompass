"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ArrowDownRight, ArrowUpRight, ChartNoAxesCombined } from "lucide-react";
import type { PositionLeader, PositionOverview as OverviewData, PositionSource } from "@/lib/positions";

const bands = [
  { name: "Top 3", color: "#287f71" },
  { name: "Above 3 to 10", color: "#6246dd" },
  { name: "Above 10 to 20", color: "#927bea" },
  { name: "Above 20 to 100", color: "#b2a4ed" },
  { name: "Above 100", color: "#9eabc5" },
];
const dateLong = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const dateShort = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const formatDate = (value: string) => dateLong.format(new Date(value));

function KeywordList({ title, entries, empty }: { title: string; entries: PositionLeader[]; empty: string }) {
  return <section className="card rank-keywords">
    <div className="card-heading"><h2>{title}</h2></div>
    {entries.length ? <div className="table-scroll">
      <table><thead><tr><th scope="col">Keyword</th><th scope="col">Rank</th><th scope="col">Change</th></tr></thead>
        <tbody>{entries.map(({ keyword, position, change }) => <tr key={keyword}>
          <td>{keyword}</td><td>{number.format(position)}</td>
          <td className={change && change > 0 ? "position-change-up" : change && change < 0 ? "position-change-down" : undefined}>
            {change === null ? "—" : change > 0 ? `+${number.format(change)}` : number.format(change)}
          </td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="rank-empty-note">{empty}</p>}
  </section>;
}

export default function PositionOverview({ site, source, revision, openKeywords }: { site: string; source: PositionSource; revision: number; openKeywords: () => void }) {
  const [selectedDate, setSelectedDate] = useState("");
  const [data, setData] = useState<OverviewData>();
  const [visibleBands, setVisibleBands] = useState(bands.map(() => true));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ site, source, view: "overview" });
    if (selectedDate) query.set("date", selectedDate);
    setLoading(true);
    setError("");
    fetch(`/api/positions?${query}`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      if (controller.signal.aborted) return;
      if (response.status === 401) return window.location.replace("/login");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "The ranking overview could not load.");
      if (!controller.signal.aborted) setData(result.overview);
    }).catch((reason) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "The ranking overview could not load.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [site, source, selectedDate, revision, retry]);

  if (error) return <div className="status-message" role="alert">{error}<button className="text-button" onClick={() => setRetry((count) => count + 1)}>Retry</button></div>;
  if (!data) return <div className="card empty" role="status">Loading ranking overview…</div>;
  const snapshot = data.history.find((item) => item.observed_on === data.selected_date);
  if (!snapshot || !data.selected_date) return <section className="card rank-empty">
    <ChartNoAxesCombined size={25} aria-hidden="true" />
    <h2>No ranking snapshots yet</h2>
    <p>{source === "manual" ? "Record a keyword position to start measuring changes." : "Import a Search Console Queries CSV to see average positions."}</p>
    <button className="button primary" onClick={openKeywords}>{source === "manual" ? "Record a position" : "Import positions"}</button>
  </section>;

  const coverage = [3, 10, 20, 100].map((threshold, index) => ({
    threshold, count: snapshot.bands.slice(0, index + 1).reduce((sum, value) => sum + value, 0),
  }));
  const compared = data.improved_count + data.declined_count + data.unchanged_count;
  const peak = Math.max(...data.history.map((item) => item.observed), 1);
  const coverageShare = Math.round(coverage[1].count / snapshot.observed * 100);
  const snapshotTitle = formatDate(data.selected_date);

  return <div className="rank-overview" aria-busy={loading}>
    <div className="rank-context">
      <div><h2>Ranking snapshot</h2><p>{snapshotTitle}{data.comparison_date && ` compared with ${formatDate(data.comparison_date)}`}</p></div>
      <label htmlFor="rank-snapshot-date">Snapshot date
        <select id="rank-snapshot-date" value={selectedDate || ""} onChange={(event) => setSelectedDate(event.target.value)}>
          <option value="">Latest snapshot</option>
          {data.dates.map((date) => <option key={date} value={date}>{formatDate(date)}</option>)}
        </select>
      </label>
    </div>
    <dl className="rank-metrics">
      <div className="card rank-metric"><dt>Average position</dt><dd>{number.format(snapshot.average)}<small>Across recorded keywords</small></dd></div>
      <div className="card rank-metric"><dt>Top 10 share</dt><dd>{coverageShare}%<small>{coverage[1].count} of {snapshot.observed} recorded keywords</small></dd></div>
      <div className="card rank-metric"><dt>Keywords with positions</dt><dd>{snapshot.observed.toLocaleString()}<small>{data.tracked.toLocaleString()} tracked for this source</small></dd></div>
    </dl>
    <div className="rank-details">
      <section className="card rank-distribution">
        <div className="card-heading"><div><h2>Rankings distribution</h2><p>Recorded keywords grouped by rank on each snapshot date</p></div></div>
        <div className="rank-legend" aria-label="Rank bands">
          {bands.map(({ name, color }, index) => <button type="button" key={name} aria-pressed={visibleBands[index]} onClick={() => setVisibleBands((previous) => previous.map((visible, i) => i === index ? !visible : visible))}>
            <i style={{ background: color }} aria-hidden="true" />{name}
          </button>)}
        </div>
        <div className="rank-plot">
          <div className="rank-axis" aria-hidden="true"><span>{peak}</span><span>0</span></div>
          <div className="rank-chart-scroll">
          <div className="rank-chart" style={{ "--columns": data.history.length } as CSSProperties}>
            {data.history.map((item) => {
              const shown = item.bands.reduce((sum, count, i) => sum + (visibleBands[i] ? count : 0), 0);
              const label = `${formatDate(item.observed_on)}, ${shown} visible ${shown === 1 ? "keyword" : "keywords"}`;
              return <button key={item.observed_on} title={label} aria-label={label} aria-pressed={item.observed_on === data.selected_date} onClick={() => setSelectedDate(item.observed_on)}>
                <span className="rank-bar-frame"><span className="rank-bar" style={{ height: `${shown / peak * 100}%` }}>
                  {item.bands.map((count, index) => count && visibleBands[index] ? <span key={index} style={{ flexGrow: count, background: bands[index].color }} /> : null)}
                </span></span>
                <span>{dateShort.format(new Date(item.observed_on))}</span>
              </button>;
            })}
          </div>
          </div>
        </div>
      </section>
      <section className="card rank-coverage">
        <div className="card-heading"><div><h2>Rank coverage</h2><p>Counts for {snapshotTitle}</p></div></div>
        <ul>{coverage.map(({ threshold, count }) => <li key={threshold}>
          <div><span>Top {threshold}</span><strong>{count.toLocaleString()}</strong></div>
          <progress aria-label={`Keywords in top ${threshold}`} value={count} max={snapshot.observed} />
        </li>)}</ul>
      </section>
    </div>
    <section className="card rank-movement">
      <div><h2>Keyword movement</h2><p>{compared ? `${compared.toLocaleString()} keywords recorded on both dates` : "Movement appears after a keyword has a position on both snapshots."}</p></div>
      {compared > 0 && <dl>
        <div><dt><ArrowUpRight size={16} aria-hidden="true" /> Improved</dt><dd>{data.improved_count}</dd></div>
        <div><dt><ArrowDownRight size={16} aria-hidden="true" /> Declined</dt><dd>{data.declined_count}</dd></div>
        <div><dt>Unchanged</dt><dd>{data.unchanged_count}</dd></div>
      </dl>}
    </section>
    <div className="rank-leaders">
      <KeywordList title="Top keywords" entries={data.leaders} empty="No positions on this date." />
      <KeywordList title="Biggest gains" entries={data.improved} empty="No keywords gained positions between these snapshots." />
      <KeywordList title="Biggest drops" entries={data.declined} empty="No keywords dropped positions between these snapshots." />
    </div>
  </div>;
}
