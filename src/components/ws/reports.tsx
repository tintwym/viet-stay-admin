"use client";

import { useEffect, useMemo, useState } from "react";
import { Dropdown } from "@/components/ui/dropdown";
import { AnalyticsPanel } from "@/components/analytics-panel";
import { FunnelPanel } from "@/components/funnel-panel";
import { fetchAdminTripPlans } from "@/lib/api";
import type { TripPlanRow } from "@/lib/trip-plan-types";
import { addDays, call, diffDays, fmtDate, label, toDisplay, type Rec } from "@/lib/ws/core";
import type { Table } from "@/lib/ws/files";
import { HOUSE_IN } from "@/lib/ws/model";
import { buildReport, previousRange, REPORTS, type Grain, type Range, type RCol } from "@/lib/ws/reports";
import { useWs, type Ws } from "./context";
import { opts } from "./form";
import { ResourceView, stored, type Resource } from "./resource";
import { ModulePage, statusAction } from "./shared";
import { Badge, BarChart, Card, cx, Empty, ExportMenu, HBars, Segmented, Stats } from "./ui";

export function usePlans(enabled: boolean) {
  const [plans, setPlans] = useState<TripPlanRow[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let on = true;
    fetchAdminTripPlans().then((p) => on && setPlans(p as TripPlanRow[])).catch(() => on && setPlans([]));
    return () => { on = false; };
  }, [enabled]);
  return plans;
}

export function Reports() {
  const ws = useWs();
  const { m } = ws;
  const [id, setId] = useState(ws.nav.id && REPORTS.some((r) => r[0] === ws.nav.id) ? ws.nav.id : "summary");
  const [r, setR] = useState<Range>({ from: addDays(m.now, -179).slice(0, 8) + "01", to: m.now, location: "", provider: "", type: "", grain: "month" });
  const [compare, setCompare] = useState(true);
  const [limit, setLimit] = useState(50);
  const set = (p: Partial<Range>) => setR((x) => ({ ...x, ...p }));
  const valid = r.from && r.to && r.from <= r.to;
  const report = useMemo(() => (valid ? buildReport(m, id, r) : null), [m, id, r, valid]);
  const prev = useMemo(() => (valid && compare ? buildReport(m, id, previousRange(r)) : null), [m, id, r, valid, compare]);
  const preset = (k: string) => {
    const days: Record<string, number> = { "7": 6, "30": 29, "90": 89, "365": 364 };
    set({ from: k === "ytd" ? m.now.slice(0, 4) + "-01-01" : addDays(m.now, -days[k]), to: m.now, grain: k === "7" || k === "30" ? "day" : "month" });
  };
  const show = (c: RCol, v: string | number) => (v === "" || v == null ? "—" : c.t === "money" ? ws.money(Number(v)) : c.t === "pct" ? `${v}%` : c.t === "status" ? <Badge value={String(v)} /> : v);
  const table = (): Table => ({
    title: report!.title, subtitle: `${r.from} to ${r.to}`,
    head: report!.cols.map((c) => (c.t === "money" ? `${c.h} (${ws.cur.code})` : c.h)),
    rows: report!.rows.map((row) => row.cells.map((v, i) => { const t = report!.cols[i].t; return v === "" ? "" : t === "money" ? toDisplay(Number(v), ws.cur) : t === "status" ? label(v) : t === "pct" ? `${v}%` : v; })),
  });
  const sel = (k: keyof Range, name: string, o: [string, string][]) => (
    <Dropdown aria-label={name} className="ws-input w-auto max-w-48" value={r[k]} onChange={(e) => set({ [k]: e.target.value })}>
      <option value="">{name}: all</option>{o.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </Dropdown>
  );
  return (
    <div className="grid grid-cols-[220px_minmax(0,1fr)] gap-5">
      <nav className="ws-card h-fit p-2">
        {REPORTS.map(([k, t]) => <button key={k} onClick={() => { setId(k); setLimit(50); }} className={cx("block w-full rounded-lg px-3 py-2 text-left text-[13px] font-medium", id === k ? "bg-brand text-white" : "text-ink hover:bg-brand-soft")}>{t}</button>)}
      </nav>
      <div className="min-w-0 space-y-4">
        <div className="ws-card flex flex-wrap items-center gap-2 p-3">
          <input type="date" aria-label="From" className="ws-input w-auto" value={r.from} onChange={(e) => set({ from: e.target.value })} />
          <span className="text-muted">–</span>
          <input type="date" aria-label="To" className="ws-input w-auto" value={r.to} onChange={(e) => set({ to: e.target.value })} />
          <Dropdown aria-label="Quick range" className="ws-input w-auto" value="" onChange={(e) => e.target.value && preset(e.target.value)}>
            <option value="">Quick range</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="ytd">This year</option><option value="365">Last 12 months</option>
          </Dropdown>
          {sel("location", "Location", m.destinations.map((d) => [d, d]))}
          {sel("provider", "Provider", [["house", HOUSE_IN], ...m.providers.map((p): [string, string] => [p.id, p.name])])}
          {sel("type", "Service", [["homestay", "Homestay"], ["trip", "Trip package"]])}
          {id === "summary" ? <Segmented value={r.grain} onChange={(g) => set({ grain: g as Grain })} options={[["day", "Daily"], ["month", "Monthly"], ["year", "Yearly"]]} /> : null}
          <label className="ml-auto flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-[#2a6b34]" checked={compare} onChange={(e) => setCompare(e.target.checked)} />Compare with previous period</label>
        </div>
        {!report ? <div className="ws-card"><Empty text="Choose a valid date range" /></div> : (
          <>
            <div className="flex items-end justify-between gap-3">
              <div><h2 className="ws-title text-2xl">{report.title}</h2><p className="text-sm text-muted">{report.about}{prev ? ` Compared with ${fmtDate(previousRange(r).from)} – ${fmtDate(previousRange(r).to)}.` : ""}</p></div>
              <ExportMenu table={table} />
            </div>
            {id === "summary" && r.grain === "day" && diffDays(r.from, r.to) > 399 ? <p className="text-sm text-amber-700">Daily view shows the first 400 days of the range.</p> : null}
            <Stats>
              {report.kpis.map((k, i) => {
                const p = prev?.kpis[i].value;
                const f = (n: number) => (k.money ? ws.money(n) : n.toLocaleString("en-US"));
                const ch = p === undefined ? null : p ? Math.round(((k.value - p) / Math.abs(p)) * 100) : k.value ? 100 : 0;
                return (
                  <div key={k.label} className="ws-card min-w-0 p-4">
                    <div className="truncate text-[12.5px] font-medium text-muted">{k.label}</div>
                    <div className="truncate text-[22px] font-bold tabular-nums">{f(k.value)}</div>
                    {ch !== null ? <div className="truncate text-xs text-muted"><b className={ch >= 0 ? "text-emerald-600" : "text-red-600"}>{ch >= 0 ? "▲" : "▼"} {Math.abs(ch)}%</b> vs {f(p!)}</div> : null}
                  </div>
                );
              })}
            </Stats>
            <Card title={report.chart.title}>
              {id === "summary" ? <BarChart data={report.chart.data.map((d, i, a) => ({ ...d, prev: prev ? prev.chart.data[prev.chart.data.length - a.length + i]?.value ?? 0 : undefined }))} format={ws.compact} />
                : <HBars data={report.chart.data} format={report.chart.money ? ws.money : String} />}
              {id === "summary" && prev ? <p className="mt-2 flex gap-4 text-xs text-muted"><span><i className="mr-1 inline-block size-2 rounded bg-brand" />Current</span><span><i className="mr-1 inline-block size-2 rounded bg-[#cfd8cb]" />Previous</span></p> : null}
            </Card>
            <div className="ws-card overflow-hidden">
              {report.rows.length ? (
                <div className="overflow-x-auto">
                  <table className="ws-table">
                    <thead><tr>{report.cols.map((c) => <th key={c.h}>{c.h}</th>)}</tr></thead>
                    <tbody>{report.rows.slice(0, limit).map((row, i) => (
                      <tr key={i} className={row.link ? "cursor-pointer" : ""} onClick={() => row.link && ws.go(row.link)}>
                        {row.cells.map((v, j) => <td key={j} className="whitespace-nowrap"><div className="max-w-64 truncate" title={String(v)}>{show(report.cols[j], v)}</div></td>)}
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <Empty text="No records for this period" />}
              {report.rows.length > limit ? <button className="w-full border-t border-line py-2.5 text-sm font-semibold text-brand" onClick={() => setLimit(limit + 100)}>Show more ({report.rows.length - limit} left)</button> : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function schedulesRes(ws: Ws): Resource {
  const kinds = opts([["summary", "Business summary"], ["bookings", "Bookings detail"], ["payments", "Payments detail"]]);
  return {
    name: "Scheduled report", module: "reports", rows: ws.m.recs("reportSchedules").map((r) => ({ status: "active", ...r })), title: (r) => r.name,
    empty: "Schedule a report to be generated and emailed automatically",
    cols: [{ key: "name", label: "Name" }, { key: "frequency", label: "Frequency", get: (r) => label(r.frequency) }, { key: "email", label: "Recipient" }, { key: "lastRun", label: "Last run", type: "date" }, { key: "lastResult", label: "Result" }, { key: "status", label: "Status", type: "status" }],
    defaults: { report: "summary", frequency: "weekly", status: "active", email: ws.m.s.me.email },
    fields: [{ key: "name", label: "Name", required: true, wide: true }, { key: "report", label: "Report", type: "select", required: true, options: kinds }, { key: "frequency", label: "Frequency", type: "select", required: true, options: ["daily", "weekly", "monthly"] }, { key: "email", label: "Recipient email", type: "email", required: true }, { key: "status", label: "Status", type: "select", required: true, options: ["active", "inactive"] }],
    ...stored("reportSchedules"),
    actions: [{ label: "Run now", tone: "primary", ok: "Report generated", run: (r: Rec) => call(`/report-schedules/${r.id}/run`, "POST") }, statusAction("reportSchedules", "Pause", "status", "inactive"), statusAction("reportSchedules", "Resume", "status", "active")],
    detail: (r) => r.lastContent ? <Card title={`Latest output · ${r.lastResult}`}><pre className="overflow-x-auto text-xs whitespace-pre-wrap">{r.lastContent}</pre></Card> : null,
  };
}

export function Insights() {
  const { m, sees } = useWs();
  const plans = usePlans(sees("plans"));
  return (
    <div className="space-y-5">
      <FunnelPanel bookings={m.s.bookings} labels={m.labels} />
      <AnalyticsPanel bookings={m.s.bookings} plans={plans ?? []} guests={m.s.customers} labels={m.labels} />
    </div>
  );
}

export function ReportsPage() {
  const ws = useWs();
  return (
    <ModulePage title="Reports & Analytics" subtitle="Analyse performance across bookings, revenue, customers, and destinations."
      tabs={[
        { id: "reports", label: "Reports", render: () => <Reports /> },
        { id: "scheduled", label: "Scheduled reports", render: () => <ResourceView res={schedulesRes(ws)} /> },
        { id: "insights", label: "Inquiry insights", render: () => <Insights /> },
      ]} />
  );
}
