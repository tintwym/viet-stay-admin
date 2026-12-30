"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Dropdown } from "@/components/ui/dropdown";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, LayoutGrid, List, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { api, errText, fmtDate, fold, label, list, num, toDisplay, type Doc, type Rec } from "@/lib/ws/core";
import { exportXlsx, readSheet, sheetDate, sheetTime, type Cell, type Table } from "@/lib/ws/files";
import { useWs, type Ws } from "./context";
import { DocList, FormModal, optLabel, optVal, type Field, type Opt } from "./form";
import { Avatar, Badge, Card, Chips, cx, Drawer, Empty, ExportMenu, Facts, Gallery, Img, Modal, Spinner, Stars } from "./ui";

export type Col = {
  key: string;
  label: string;
  type?: "text" | "money" | "date" | "status" | "rating" | "number" | "bool" | "media" | "person";
  get?: (r: Rec) => any;
  render?: (r: Rec) => ReactNode;
  sub?: (r: Rec) => ReactNode;
  img?: (r: Rec) => string;
};
export type Filter = { key: string; label: string; options?: Opt[]; get?: (r: Rec) => string };
export type Action = {
  label: string;
  run: (r: Rec) => Promise<unknown> | void;
  show?: (r: Rec) => boolean;
  tone?: "primary" | "danger";
  confirm?: string;
  ok?: string;
  /** Action opens its own dialog and needs no refresh. */
  dialog?: boolean;
  always?: boolean;
  bulk?: boolean;
};

export type Resource = {
  name: string;
  plural?: string;
  module: string;
  rows: Rec[];
  cols: Col[];
  fields: Field[] | ((r: Rec | null) => Field[]);
  defaults?: Doc;
  /** Extra defaults for the create form only. */
  formDefaults?: Doc;
  /** Extra columns accepted on import. */
  importFields?: Field[];
  title: (r: Rec) => string;
  subtitle?: (r: Rec) => ReactNode;
  save?: (v: Doc, r: Rec | null) => Promise<unknown>;
  remove?: (r: Rec) => Promise<unknown>;
  canEdit?: (r: Rec) => boolean;
  canRemove?: (r: Rec) => boolean;
  derive?: (next: Doc, patch: Doc) => Doc;
  filters?: Filter[];
  statusKey?: string;
  statuses?: string[];
  actions?: Action[];
  detail?: (r: Rec) => ReactNode;
  top?: (r: Rec) => ReactNode;
  facts?: boolean;
  card?: (r: Rec) => ReactNode;
  importable?: boolean;
  empty?: string;
  search?: (r: Rec) => string;
  editable?: boolean;
  toolbar?: ReactNode;
  initialFilter?: string;
  pageSize?: number;
};

/** Default persistence for records that live only in the document store. */
export function stored(collection: string) {
  return {
    save: (v: Doc, r: Rec | null) => (r ? api.patch(collection, r.id, v) : api.create(collection, v)),
    remove: (r: Rec) => api.remove(collection, r.id),
  };
}

export function pick(v: Doc, keys: string[]): Doc {
  const out: Doc = {};
  for (const k of keys) if (v[k] !== undefined) out[k] = v[k];
  return out;
}

/** Persists a core entity through its own endpoint and the remaining fields as an extension record. */
export async function saveSplit(collection: string, r: Rec | null, v: Doc, extKeys: string[], core: () => Promise<{ id: string }>) {
  const saved = await core();
  const id = r?.id ?? saved.id;
  if (extKeys.length) await api.patch(collection, id, pick(v, extKeys));
  return id;
}
export async function removeSplit(collection: string, r: Rec, core: () => Promise<unknown>) {
  await core();
  await api.remove(collection, r.id);
}

const fieldsOf = (res: Resource, r: Rec | null) => (typeof res.fields === "function" ? res.fields(r) : res.fields);
const colVal = (c: Col, r: Rec) => (c.get ? c.get(r) : r[c.key]);

export function openForm(ws: Ws, res: Resource, r: Rec | null, preset?: Doc) {
  const fields = fieldsOf(res, r);
  const initial: Doc = r ? { ...r } : { ...res.defaults, ...res.formDefaults, ...preset };
  ws.modal((close) => (
    <FormModal
      title={r ? `Edit ${res.name.toLowerCase()}` : `New ${res.name.toLowerCase()}`}
      fields={fields}
      initial={initial}
      module={res.module}
      derive={res.derive}
      onClose={close}
      onSubmit={async (v) => {
        await res.save!(v, r);
        await ws.reload();
        ws.toast(`${res.name} ${r ? "updated" : "created"}`);
      }}
    />
  ));
}

export async function runAction(ws: Ws, a: Action, r: Rec) {
  if (a.confirm && !(await ws.confirm(a.confirm, a.label))) return;
  if (a.dialog) { await a.run(r); return; }
  await ws.run(async () => a.run(r), a.ok ?? "Done");
}

function cellText(ws: Ws, c: Col, r: Rec): Cell {
  const v = colVal(c, r);
  if (c.type === "money") return v === "" || v == null ? "" : toDisplay(num(v), ws.cur);
  if (c.type === "status") return label(v);
  if (c.type === "bool") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.join(", ");
  return v ?? "";
}

export function tableOf(ws: Ws, title: string, cols: Col[], rows: Rec[]): Table {
  return { title, head: cols.map((c) => (c.type === "money" ? `${c.label} (${ws.cur.code})` : c.label)), rows: rows.map((r) => cols.map((c) => cellText(ws, c, r))) };
}

function CellView({ c, r }: { c: Col; r: Rec }) {
  const { money } = useWs();
  if (c.render) return <>{c.render(r)}</>;
  const v = colVal(c, r);
  switch (c.type) {
    case "money": return <span className="whitespace-nowrap tabular-nums">{v === "" || v == null ? "—" : money(num(v))}</span>;
    case "date": return <span className="whitespace-nowrap">{v ? fmtDate(v) : "—"}</span>;
    case "status": return <Badge value={v} />;
    case "rating": return <Stars value={num(v)} />;
    case "bool": return <span>{v ? "Yes" : "No"}</span>;
    case "media":
    case "person":
      return (
        <div className="flex min-w-44 items-center gap-3">
          {c.type === "media" ? <Img src={c.img ? c.img(r) : r.image} className="h-11 w-16 shrink-0 rounded-lg" /> : <Avatar name={String(v ?? "")} src={c.img ? c.img(r) : r.photo} />}
          <div className="min-w-0">
            <div className="max-w-64 truncate font-semibold text-ink">{v}</div>
            {c.sub ? <div className="max-w-64 truncate text-xs text-muted">{c.sub(r)}</div> : null}
          </div>
        </div>
      );
    default:
      return (
        <div className="max-w-72">
          <div className="line-clamp-2">{Array.isArray(v) ? v.join(", ") || "—" : v === "" || v == null ? "—" : v}</div>
          {c.sub ? <div className="truncate text-xs text-muted">{c.sub(r)}</div> : null}
        </div>
      );
  }
}

function FactValue({ f, v }: { f: Field; v: Doc }) {
  const { money } = useWs();
  const x = v[f.key];
  const o = typeof f.options === "function" ? f.options(v) : f.options ?? [];
  const name = (k: string) => { const hit = o.find((y) => optVal(y) === k); return hit ? optLabel(hit) : k; };
  if (f.type === "check") return <>{x ? "Yes" : "No"}</>;
  if (x === "" || x == null) return <span className="text-muted">—</span>;
  if (f.type === "money") return <>{money(num(x))}</>;
  if (f.type === "date") return <>{fmtDate(x)}</>;
  if (f.type === "rating") return <Stars value={num(x)} />;
  if (f.type === "select") return <>{name(x)}</>;
  if (Array.isArray(x)) return <>{x.map(name).join(", ") || "—"}</>;
  return <>{String(x)}</>;
}

export function AutoFacts({ fields, r }: { fields: Field[]; r: Rec }) {
  const shown = fields.filter((f) => !f.show || f.show(r));
  const simple = shown.filter((f) => !["textarea", "lines", "tags", "images", "image", "videos", "docs", "rows", "map", "custom", "password", "multi"].includes(f.type ?? ""));
  const long = shown.filter((f) => ["textarea", "lines", "tags", "multi", "rows", "docs"].includes(f.type ?? "") && (r[f.key]?.length ?? 0) > 0);
  return (
    <>
      <Gallery images={list(r.images)} />
      <Card title="Details">
        <Facts items={simple.map((f) => [f.label, <FactValue key={f.key} f={f} v={r} />])} />
        {long.map((f) => (
          <div key={f.key} className="mt-4 border-t border-line pt-3">
            <div className="mb-1.5 text-xs font-medium text-muted">{f.label}</div>
            {f.type === "textarea" ? <p className="text-[13.5px] whitespace-pre-line">{r[f.key]}</p>
              : f.type === "docs" ? <DocList docs={r[f.key]} />
              : f.type === "rows" ? <ul className="space-y-1 text-[13.5px]">{list<Doc>(r[f.key]).map((row, i) => <li key={i} className="flex flex-wrap gap-x-3">{(f.fields ?? []).filter((s) => row[s.key] !== "" && row[s.key] != null).map((s) => <span key={s.key}><FactValue f={s} v={row} /></span>)}</li>)}</ul>
              : f.type === "multi" ? <p className="text-[13.5px]"><FactValue f={f} v={r} /></p>
              : <Chips items={r[f.key]} />}
          </div>
        ))}
      </Card>
    </>
  );
}

const IMPORTABLE = new Set(["text", "email", "tel", "url", "textarea", "number", "money", "date", "time", "select", "combo", "tags", "lines", "check"]);

function ImportModal({ res, onClose }: { res: Resource; onClose: () => void }) {
  const ws = useWs();
  const fields = [...fieldsOf(res, null), ...(res.importFields ?? [])].filter((f) => IMPORTABLE.has(f.type ?? "text") && !f.noImport && f.disabled !== true);
  const [rows, setRows] = useState<Doc[]>([]);
  const [invalid, setInvalid] = useState<Record<number, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [done, setDone] = useState<number | null>(null);
  const norm = (s: string) => fold(s).replace(/\(.*?\)/g, "").replace(/[^a-z0-9]/g, "");

  const load = async (file?: File) => {
    if (!file) return;
    setError(""); setRows([]); setLog([]); setDone(null);
    try {
      const [head, ...body] = await readSheet(file);
      if (!head) throw new Error("The file is empty");
      const map = head.map((h) => fields.find((f) => norm(f.label) === norm(h) || norm(f.key) === norm(h)));
      const missing = fields.filter((f) => f.required && !map.includes(f) && res.defaults?.[f.key] === undefined);
      if (missing.length) throw new Error(`Missing columns: ${missing.map((f) => f.label).join(", ")}`);
      if (body.length > 500) throw new Error("Import up to 500 rows at a time");
      const bad: Record<number, string> = {};
      setRows(body.map((cells, n) => {
        const v: Doc = { ...res.defaults };
        map.forEach((f, i) => {
          const raw = (cells[i] ?? "").trim();
          if (!f || !raw) return;
          if (f.type === "number") v[f.key] = num(raw.replace(/,/g, ""));
          else if (f.type === "money") v[f.key] = Math.round((num(raw.replace(/[^\d.-]/g, "")) / ws.cur.rate) * 100) / 100;
          else if (f.type === "tags" || f.type === "lines") v[f.key] = raw.split(/[;,\n]/).map((s) => s.trim()).filter(Boolean);
          else if (f.type === "date" || f.type === "time") {
            const val = f.type === "date" ? sheetDate(raw) : sheetTime(raw);
            if (val === null) bad[n] ??= `${f.label} "${raw}" is not a valid ${f.type === "date" ? "date (use YYYY-MM-DD)" : "time (use HH:mm)"}`;
            v[f.key] = val ?? raw;
          }
          else if (f.type === "check") v[f.key] = /^(y|yes|true|1)$/i.test(raw);
          else if (f.type === "select") {
            const o = typeof f.options === "function" ? f.options(v) : f.options ?? [];
            const hit = o.find((x) => norm(optVal(x)) === norm(raw) || norm(optLabel(x)) === norm(raw));
            v[f.key] = hit ? optVal(hit) : raw;
          } else v[f.key] = raw;
        });
        return v;
      }));
      setInvalid(bad);
    } catch (e) { setError(errText(e)); }
  };

  const run = async () => {
    setBusy(true);
    let ok = 0;
    const errs: string[] = [];
    for (const [i, v] of rows.entries()) {
      try {
        if (invalid[i]) throw new Error(invalid[i]);
        const miss = fields.find((f) => f.required && (!f.show || f.show(v)) && (v[f.key] === "" || v[f.key] == null));
        if (miss) throw new Error(`${miss.label} is required`);
        await res.save!(v, null);
        ok++;
      } catch (e) { errs.push(`Row ${i + 2}: ${errText(e)}`); }
    }
    await ws.reload();
    setBusy(false); setDone(ok); setLog(errs); setRows([]);
  };
  const preview = fields.slice(0, 5);
  return (
    <Modal title={`Import ${(res.plural ?? res.name + "s").toLowerCase()}`} onClose={onClose} width={720} footer={<>
      <button className="ws-btn" onClick={onClose}>{done !== null ? "Close" : "Cancel"}</button>
      {rows.length ? <button className="ws-btn ws-btn-primary" disabled={busy} onClick={run}>{busy ? <Spinner /> : null}Import {rows.length} row{rows.length === 1 ? "" : "s"}</button> : null}
    </>}>
      <div className="space-y-4 text-sm">
        <p className="text-muted">Upload an Excel (.xlsx) or CSV file with one header row. Separate list values with semicolons.{fields.some((f) => f.type === "date") ? " Write dates as YYYY-MM-DD or DD/MM/YYYY." : ""} Amounts are read in {ws.cur.code}.</p>
        <div className="flex gap-2">
          <button className="ws-btn" onClick={() => exportXlsx({ title: `${res.name} template`, head: fields.map((f) => f.label), rows: [] })}>Download template</button>
          <label className="ws-btn ws-btn-primary"><Upload className="size-4" />Choose file<input type="file" hidden accept=".xlsx,.csv" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} /></label>
        </div>
        {error ? <p className="text-red-600">{error}</p> : null}
        {done !== null ? <p className="font-semibold text-brand">{done} imported{log.length ? `, ${log.length} failed` : ""}.</p> : null}
        {log.length ? <ul className="max-h-40 overflow-y-auto text-red-600">{log.map((l) => <li key={l}>{l}</li>)}</ul> : null}
        {rows.length ? (
          <div className="max-h-72 overflow-auto rounded-lg border border-line">
            <table className="ws-table"><thead><tr>{preview.map((f) => <th key={f.key}>{f.label}</th>)}</tr></thead>
              <tbody>{rows.slice(0, 50).map((r, i) => <tr key={i}>{preview.map((f) => <td key={f.key}><FactValue f={f} v={r} /></td>)}</tr>)}</tbody></table>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

export function ResourceView({ res, nav = true }: { res: Resource; nav?: boolean }) {
  const ws = useWs();
  const editable = res.editable ?? ws.can(res.module);
  const statusKey = res.statusKey ?? "status";
  const [q, setQ] = useState(nav ? ws.nav.q ?? "" : "");
  const [status, setStatus] = useState((nav && ws.nav.filter) || res.initialFilter || "");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: number } | null>(null);
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(nav ? ws.nav.id ?? null : null);
  const [creating, setCreating] = useState(!!(nav && ws.nav.create && editable && res.save));
  const [grid, setGrid] = useState(!!res.card);
  const [importing, setImporting] = useState(false);
  const plural = res.plural ?? res.name + "s";
  const size = res.pageSize ?? (grid ? 12 : 15);

  const filtered = useMemo(() => {
    const needle = fold(q.trim());
    return res.rows.filter((r) => {
      for (const f of res.filters ?? []) {
        const want = filters[f.key];
        if (want && (f.get ? f.get(r) : String(r[f.key] ?? "")) !== want) return false;
      }
      if (!needle) return true;
      const hay = res.search ? res.search(r) : [r.id, res.title(r), ...res.cols.map((c) => colVal(c, r)), r.email, r.phone, r.description].join(" ");
      return fold(hay).includes(needle);
    });
  }, [res, q, filters]);

  const visible = useMemo(() => {
    const rows = status ? filtered.filter((r) => r[statusKey] === status) : filtered;
    const c = sort && res.cols.find((x) => x.key === sort.key);
    if (!c || !sort) return rows;
    return [...rows].sort((a, b) => {
      const x = colVal(c, a) ?? "", y = colVal(c, b) ?? "";
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * sort.dir;
    });
  }, [filtered, status, statusKey, sort, res.cols]);

  const pages = Math.max(1, Math.ceil(visible.length / size));
  const at = Math.min(page, pages - 1);
  const shown = visible.slice(at * size, at * size + size);
  const chosen = res.rows.filter((r) => sel.has(r.id));
  const open = openId ? res.rows.find((r) => r.id === openId) : undefined;
  const canEdit = (r: Rec) => editable && !!res.save && (res.canEdit?.(r) ?? true);
  const canRemove = (r: Rec) => editable && !!res.remove && (res.canRemove?.(r) ?? true);
  const actionsFor = (r: Rec) => (res.actions ?? []).filter((a) => (editable || a.always) && (a.show?.(r) ?? true));
  const bulk = editable ? (res.actions ?? []).filter((a) => a.bulk) : [];

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const runBulk = async (text: string, rows: Rec[], fn: (r: Rec) => unknown) => {
    if (!rows.length) return ws.toast("None of the selected records allow this action", "error");
    if (!(await ws.confirm(`${text} ${rows.length} record(s)?`, text))) return;
    await ws.run(async () => {
      const errs: string[] = [];
      for (const r of rows) { try { await fn(r); } catch (e) { errs.push(errText(e)); } }
      setSel(new Set());
      if (errs.length) throw new Error(`${rows.length - errs.length} done, ${errs.length} failed: ${errs[0]}`);
    }, `${rows.length} record(s) updated`);
  };
  const remove = async (r: Rec) => {
    if (await ws.confirm(`Delete "${res.title(r)}"? This cannot be undone.`, "Delete")) {
      if (await ws.run(() => res.remove!(r), `${res.name} deleted`)) setOpenId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input type="search" aria-label={`Search ${plural}`} className="ws-input pl-9" placeholder={`Search ${plural.toLowerCase()}…`} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </div>
        {(res.filters ?? []).map((f) => {
          const o: Opt[] = f.options ?? Array.from(new Set(res.rows.map((r) => (f.get ? f.get(r) : String(r[f.key] ?? ""))).filter(Boolean))).sort().map((v) => ({ value: v, label: v }));
          return (
            <Dropdown key={f.key} aria-label={f.label} className="ws-input w-auto max-w-52" value={filters[f.key] ?? ""} onChange={(e) => { setFilters({ ...filters, [f.key]: e.target.value }); setPage(0); }}>
              <option value="">{f.label}: all</option>
              {o.map((x) => <option key={optVal(x)} value={optVal(x)}>{optLabel(x)}</option>)}
            </Dropdown>
          );
        })}
        <div className="ml-auto flex items-center gap-2">
          {res.toolbar}
          {res.card ? (
            <div className="inline-flex rounded-lg border border-[#d6ddd2] bg-white p-0.5">
              <button aria-label="Grid view" className={cx("ws-icon-btn size-8", grid && "bg-brand-soft text-brand")} onClick={() => setGrid(true)}><LayoutGrid className="size-4" /></button>
              <button aria-label="List view" className={cx("ws-icon-btn size-8", !grid && "bg-brand-soft text-brand")} onClick={() => setGrid(false)}><List className="size-4" /></button>
            </div>
          ) : null}
          {res.importable && editable && res.save ? <button className="ws-btn" onClick={() => setImporting(true)}><Upload className="size-4" />Import</button> : null}
          <ExportMenu text={chosen.length ? `Export ${chosen.length}` : "Export"} table={() => tableOf(ws, plural, res.cols, chosen.length ? chosen : visible)} />
          {editable && res.save ? <button className="ws-btn ws-btn-primary" onClick={() => openForm(ws, res, null)}><Plus className="size-4" />Add {res.name.toLowerCase()}</button> : null}
        </div>
      </div>

      {res.statuses ? (
        <div className="flex flex-wrap gap-1.5">
          {["", ...res.statuses].map((s) => (
            <button key={s} onClick={() => { setStatus(s); setPage(0); }} className={cx("rounded-full px-3 py-1 text-[12.5px] font-semibold transition", status === s ? "bg-brand-dark text-white" : "bg-white text-muted ring-1 ring-line hover:text-ink")}>
              {s ? label(s) : "All"} <span className="ml-0.5 opacity-70">{s ? filtered.filter((r) => r[statusKey] === s).length : filtered.length}</span>
            </button>
          ))}
        </div>
      ) : null}

      {chosen.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-brand-soft px-4 py-2 text-sm">
          <b className="mr-2 text-brand-dark">{chosen.length} selected</b>
          {bulk.map((a) => <button key={a.label} className="ws-btn ws-btn-sm" onClick={() => runBulk(a.label, chosen.filter((r) => a.show?.(r) ?? true), a.run)}>{a.label}</button>)}
          {chosen.some(canRemove) ? <button className="ws-btn ws-btn-sm ws-btn-danger" onClick={() => runBulk("Delete", chosen.filter(canRemove), (r) => res.remove!(r))}>Delete</button> : null}
          <button className="ml-auto text-xs font-semibold text-brand" onClick={() => setSel(new Set())}>Clear</button>
        </div>
      ) : null}

      {!visible.length ? (
        <div className="ws-card"><Empty text={res.rows.length ? "No records match these filters" : res.empty ?? `No ${plural.toLowerCase()} yet`} /></div>
      ) : grid && res.card ? (
        <div className="grid grid-cols-3 gap-4 2xl:grid-cols-4">
          {shown.map((r) => (
            <div key={r.id} role="button" tabIndex={0} onClick={() => setOpenId(r.id)} onKeyDown={(e) => e.key === "Enter" && setOpenId(r.id)} className="ws-card group relative cursor-pointer overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
              <input type="checkbox" aria-label={`Select ${res.title(r)}`} checked={sel.has(r.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(r.id)} className={cx("absolute top-3 left-3 z-10 size-4 accent-[#2a6b34]", !sel.has(r.id) && "opacity-0 group-hover:opacity-100 focus:opacity-100")} />
              {res.card!(r)}
            </div>
          ))}
        </div>
      ) : (
        <div className="ws-card overflow-x-auto">
          <table className="ws-table">
            <thead>
              <tr>
                <th className="w-8"><input type="checkbox" aria-label="Select all" className="accent-[#2a6b34]" checked={shown.every((r) => sel.has(r.id))} onChange={(e) => setSel(e.target.checked ? new Set([...sel, ...shown.map((r) => r.id)]) : new Set())} /></th>
                {res.cols.map((c) => (
                  <th key={c.key}>
                    <button className="inline-flex items-center gap-1 uppercase" onClick={() => setSort(sort?.key === c.key ? { key: c.key, dir: -sort.dir } : { key: c.key, dir: 1 })}>
                      {c.label}{sort?.key === c.key ? (sort.dir > 0 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : null}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} tabIndex={0} className="cursor-pointer" onClick={() => setOpenId(r.id)} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && setOpenId(r.id)}>
                  <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${res.title(r)}`} className="accent-[#2a6b34]" checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>
                  {res.cols.map((c) => <td key={c.key}><CellView c={c} r={r} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {visible.length > 0 ? (
        <div className="flex items-center justify-between text-[13px] text-muted">
          <span>{at * size + 1}–{Math.min(visible.length, at * size + size)} of {visible.length}</span>
          {pages > 1 ? (
            <div className="flex items-center gap-1">
              <button className="ws-icon-btn disabled:opacity-30" disabled={at === 0} aria-label="Previous page" onClick={() => setPage(at - 1)}><ChevronLeft className="size-4" /></button>
              <span>{at + 1} / {pages}</span>
              <button className="ws-icon-btn disabled:opacity-30" disabled={at >= pages - 1} aria-label="Next page" onClick={() => setPage(at + 1)}><ChevronRight className="size-4" /></button>
            </div>
          ) : null}
        </div>
      ) : null}

      {open ? (
        <Drawer
          title={res.title(open)}
          subtitle={res.subtitle ? res.subtitle(open) : open[statusKey] ? <Badge value={open[statusKey]} /> : open.id}
          onClose={() => setOpenId(null)}
          actions={<>
            {canEdit(open) ? <button className="ws-btn ws-btn-sm ws-btn-primary" onClick={() => openForm(ws, res, open)}><Pencil className="size-3.5" />Edit</button> : null}
            {actionsFor(open).map((a) => <button key={a.label} className={cx("ws-btn ws-btn-sm", a.tone === "primary" && "ws-btn-gold", a.tone === "danger" && "ws-btn-danger")} onClick={() => runAction(ws, a, open)}>{a.label}</button>)}
            {canRemove(open) ? <button className="ws-btn ws-btn-sm ws-btn-danger ml-auto" onClick={() => remove(open)}><Trash2 className="size-3.5" />Delete</button> : null}
          </>}
        >
          {res.top?.(open)}
          {res.facts !== false ? <AutoFacts fields={fieldsOf(res, open)} r={open} /> : null}
          {res.detail?.(open)}
        </Drawer>
      ) : null}

      {creating ? (
        <FormModal title={`New ${res.name.toLowerCase()}`} fields={fieldsOf(res, null)} initial={{ ...res.defaults, ...res.formDefaults, ...ws.nav.preset }} module={res.module} derive={res.derive} onClose={() => setCreating(false)}
          onSubmit={async (v) => { await res.save!(v, null); await ws.reload(); ws.toast(`${res.name} created`); }} />
      ) : null}
      {importing ? <ImportModal res={res} onClose={() => setImporting(false)} /> : null}
    </div>
  );
}
