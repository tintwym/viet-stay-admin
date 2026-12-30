"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText, ImageIcon, Inbox, Loader2, Printer, Star, X, type LucideIcon } from "lucide-react";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { label } from "@/lib/ws/core";
import { exportCsv, exportPdf, exportXlsx, printTable, type Table } from "@/lib/ws/files";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const TONES: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/25",
  red: "bg-red-50 text-red-700 ring-red-600/20",
  blue: "bg-sky-50 text-sky-700 ring-sky-600/20",
  violet: "bg-violet-50 text-violet-700 ring-violet-600/20",
  gray: "bg-stone-100 text-stone-600 ring-stone-500/20",
};
const STATUS_TONE: Record<string, string> = {};
const tone = (t: string, keys: string) => keys.split(" ").forEach((k) => (STATUS_TONE[k] = t));
tone("green", "active published approved confirmed paid available verified resolved live matched yes delivered email email+website website");
tone("amber", "pending open draft unpaid partial changes_requested maintenance medium normal review issued awaiting");
tone("red", "cancelled canceled suspended rejected failed reported urgent high expired not_delivered mismatch void");
tone("blue", "completed scheduled in_progress assigned ongoing replied");
tone("violet", "full refunded escalated");

export function Badge({ value, text, color }: { value?: string; text?: ReactNode; color?: string }) {
  if (!value && !text) return <span className="text-muted">—</span>;
  return (
    <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap ring-1 ring-inset", TONES[color ?? STATUS_TONE[value ?? ""] ?? "gray"])}>
      {text ?? label(value)}
    </span>
  );
}

export function Img({ src, alt = "", className }: { src?: string; alt?: string; className?: string }) {
  const [broken, setBroken] = useState("");
  if (!src || broken === src) {
    return (
      <div className={cx("flex items-center justify-center bg-brand-soft text-brand/50", className)}>
        <ImageIcon className="size-5" />
      </div>
    );
  }
  return <img src={src} alt={alt} loading="lazy" onError={() => setBroken(src)} className={cx("object-cover bg-brand-soft", className)} />;
}

export function Avatar({ name, src, size = 36 }: { name: string; src?: string; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.36 };
  if (src) return <img src={src} alt="" style={style} className="shrink-0 rounded-full object-cover" />;
  const initials = (name || "?").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const hues = ["#2a6b34", "#b7791f", "#2f7f90", "#8a5a44", "#5b6b2f", "#6d5a8c"];
  const hue = hues[(name || "").split("").reduce((a, c) => a + c.charCodeAt(0), 0) % hues.length];
  return (
    <span style={{ ...style, background: hue + "1c", color: hue }} className="inline-flex shrink-0 items-center justify-center rounded-full font-bold">
      {initials}
    </span>
  );
}

export function Stars({ value }: { value: number }) {
  if (!value) return <span className="text-muted">—</span>;
  return (
    <span className="inline-flex items-center gap-1 font-semibold whitespace-nowrap">
      <Star className="size-3.5 fill-gold text-gold" />
      {Number(value).toFixed(1)}
    </span>
  );
}

export function Card({ title, action, children, className, pad = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx("ws-card min-w-0", className)}>
      {title ? (
        <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
          <h3 className="text-[15px] font-bold text-ink">{title}</h3>
          {action}
        </header>
      ) : null}
      <div className={pad ? (title ? "px-5 pb-5" : "p-5") : ""}>{children}</div>
    </section>
  );
}

export function Stat({ label: text, value, hint, icon: Icon, onClick, tone: t = "green" }: { label: string; value: ReactNode; hint?: ReactNode; icon?: LucideIcon; onClick?: () => void; tone?: string }) {
  const bg: Record<string, string> = { green: "bg-brand-soft text-brand", gold: "bg-gold-soft text-[#b37400]", blue: "bg-sky-50 text-sky-700", red: "bg-red-50 text-red-600", violet: "bg-violet-50 text-violet-700" };
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={cx("ws-card flex min-w-0 items-start gap-3 p-4 text-left", onClick && "transition hover:-translate-y-0.5 hover:shadow-md")}>
      {Icon ? (
        <span className={cx("flex size-10 shrink-0 items-center justify-center rounded-xl", bg[t])}>
          <Icon className="size-5" />
        </span>
      ) : null}
      <span className="min-w-0">
        <span className="block truncate text-[12.5px] font-medium text-muted">{text}</span>
        <span className="mt-0.5 block truncate text-[22px] leading-tight font-bold text-ink tabular-nums">{value}</span>
        {hint ? <span className="mt-0.5 block truncate text-xs text-muted">{hint}</span> : null}
      </span>
    </Tag>
  );
}

export function Stats({ children, cols = 4 }: { children: ReactNode; cols?: number }) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, children, image }: { title: string; subtitle?: string; children?: ReactNode; image?: string }) {
  if (image) {
    return (
      <div className="relative overflow-hidden rounded-2xl bg-brand-dark">
        <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0f2e16] via-[#0f2e16]/80 to-transparent" />
        <div className="relative flex min-h-32 items-end justify-between gap-4 px-7 py-6">
          <div>
            <h1 className="font-[family-name:var(--font-display),serif] text-3xl font-semibold text-white">{title}</h1>
            {subtitle ? <p className="mt-1 max-w-2xl text-sm text-white/85">{subtitle}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">{children}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <h1 className="ws-title text-[28px] leading-tight">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export type TabDef = { id: string; label: string; count?: number };
export function Tabs({ tabs, value, onChange }: { tabs: TabDef[]; value: string; onChange: (id: string) => void }) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx("-mb-px border-b-2 px-3.5 py-2.5 text-[13.5px] font-semibold transition", value === t.id ? "border-brand text-brand-dark" : "border-transparent text-muted hover:text-ink")}
        >
          {t.label}
          {t.count ? <span className="ml-1.5 rounded-full bg-gold-soft px-1.5 py-0.5 text-[11px] text-[#9a6300]">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Segmented({ options, value, onChange }: { options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-[#edf1ea] p-0.5">
      {options.map(([k, l]) => (
        <button key={k} onClick={() => onChange(k)} className={cx("rounded-md px-2.5 py-1 text-xs font-semibold", value === k ? "bg-white text-brand-dark shadow-sm" : "text-muted")}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Empty({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center text-sm text-muted">
      <span className="flex size-12 items-center justify-center rounded-full bg-brand-soft text-brand">
        <Inbox className="size-5" />
      </span>
      <p>{text}</p>
      {children}
    </div>
  );
}

export function Spinner() {
  return <Loader2 className="size-4 animate-spin" />;
}

function useEscape(onClose: () => void) {
  const ref = useRef(onClose);
  useEffect(() => {
    ref.current = onClose;
  });
  useEffect(() => {
    const id = Symbol();
    stack.push(id);
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && stack[stack.length - 1] === id) ref.current();
    };
    window.addEventListener("keydown", h);
    return () => {
      window.removeEventListener("keydown", h);
      stack.splice(stack.indexOf(id), 1);
    };
  }, []);
}
const stack: symbol[] = [];

export function Modal({ title, onClose, children, footer, width = 560 }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  useBodyScrollLock(true);
  useEscape(onClose);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0f2414]/45 p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" style={{ maxWidth: width }} className="ws-in flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 className="ws-title text-xl">{title}</h2>
          <button className="ws-icon-btn" onClick={onClose} aria-label="Close"><X className="size-4" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer ? <footer className="flex justify-end gap-2 border-t border-line bg-[#fafbf9] px-6 py-3">{footer}</footer> : null}
      </div>
    </div>
  );
}

export function Drawer({ title, subtitle, onClose, children, actions }: { title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  useBodyScrollLock(true);
  useEscape(onClose);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0f2414]/35" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" className="ws-slide flex h-full w-[760px] max-w-[92vw] flex-col bg-canvas shadow-2xl">
        <header className="border-b border-line bg-white px-6 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="ws-title truncate text-2xl">{title}</h2>
              {subtitle ? <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">{subtitle}</div> : null}
            </div>
            <button className="ws-icon-btn" onClick={onClose} aria-label="Close"><X className="size-5" /></button>
          </div>
          {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions}</div> : null}
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">{children}</div>
      </aside>
    </div>
  );
}

export function Menu({ trigger, children, align = "right", className = "ws-btn" }: { trigger: ReactNode; children: ReactNode; align?: "left" | "right"; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button className={className} onClick={() => setOpen(!open)} aria-expanded={open}>{trigger}</button>
      {open ? (
        <div onClick={() => setOpen(false)} className={cx("ws-card absolute top-full z-30 mt-1 min-w-44 p-1 shadow-lg", align === "right" ? "right-0" : "left-0")}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function MenuItem({ icon: Icon, onClick, children }: { icon?: LucideIcon; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] whitespace-nowrap hover:bg-brand-soft">
      {Icon ? <Icon className="size-4 text-muted" /> : null}
      {children}
    </button>
  );
}

export function ExportMenu({ table, text = "Export" }: { table: () => Table; text?: string }) {
  return (
    <Menu trigger={<><Download className="size-4" />{text}<ChevronDown className="size-3.5" /></>}>
      <MenuItem icon={FileSpreadsheet} onClick={() => exportXlsx(table())}>Excel (.xlsx)</MenuItem>
      <MenuItem icon={FileText} onClick={() => exportCsv(table())}>CSV</MenuItem>
      <MenuItem icon={FileText} onClick={() => void exportPdf(table())}>PDF</MenuItem>
      <MenuItem icon={Printer} onClick={() => printTable(table())}>Print</MenuItem>
    </Menu>
  );
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-3 gap-x-5 gap-y-3.5">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs font-medium text-muted">{k}</dt>
          <dd className="mt-0.5 text-[13.5px] font-medium break-words whitespace-pre-line text-ink">{v === "" || v === null || v === undefined ? <span className="text-muted">—</span> : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function MiniTable({ head, rows, onRow, empty = "Nothing here yet" }: { head: string[]; rows: { id: string; cells: ReactNode[] }[]; onRow?: (id: string) => void; empty?: string }) {
  if (!rows.length) return <p className="py-4 text-center text-sm text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="ws-table">
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={onRow ? () => onRow(r.id) : undefined} className={onRow ? "cursor-pointer" : ""}>
              {r.cells.map((c, i) => <td key={i}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Chips({ items }: { items: string[] }) {
  if (!items?.length) return <span className="text-sm text-muted">—</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((i) => <span key={i} className="rounded-md bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-dark">{i}</span>)}
    </div>
  );
}

export function Gallery({ images }: { images: string[] }) {
  const [i, setI] = useState(0);
  if (!images?.length) return null;
  return (
    <div className="space-y-2">
      <Img src={images[Math.min(i, images.length - 1)]} className="h-64 w-full rounded-xl" />
      {images.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto">
          {images.map((src, n) => (
            <button key={src} onClick={() => setI(n)} className={cx("shrink-0 overflow-hidden rounded-lg ring-2", n === i ? "ring-gold" : "ring-transparent opacity-75")}>
              <Img src={src} className="h-14 w-20" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- charts

export const PALETTE = ["#2a6b34", "#f2a91c", "#2f7f90", "#8bb43a", "#c2603e", "#7a6aa8", "#9aa59c"];

export function BarChart({ data, format = String, height = 200 }: { data: { label: string; value: number; prev?: number }[]; format?: (n: number) => string; height?: number }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.value, d.prev ?? 0]));
  const every = Math.ceil(data.length / 12);
  return (
    <div className="relative pl-12" style={{ height }}>
      {[0, 0.5, 1].map((f) => (
        <div key={f} className="absolute right-0 left-12 border-t border-dashed border-line" style={{ bottom: 22 + f * (height - 30) }}>
          <span className="absolute -top-2 -left-12 w-10 text-right text-[10.5px] text-muted">{format(max * f)}</span>
        </div>
      ))}
      <div className="relative flex h-full items-end gap-1">
        {data.map((d, i) => (
          <div key={i} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end" title={`${d.label}: ${format(d.value)}${d.prev !== undefined ? ` (previous ${format(d.prev)})` : ""}`}>
            <div className="flex items-end justify-center gap-0.5" style={{ height: height - 30 }}>
              {d.prev !== undefined ? <div className="w-full max-w-5 rounded-t bg-[#cfd8cb]" style={{ height: `${(Math.max(0, d.prev) / max) * 100}%` }} /> : null}
              <div className="w-full max-w-9 rounded-t bg-brand transition group-hover:bg-gold" style={{ height: `${Math.max(d.value > 0 ? 2 : 0, (d.value / max) * 100)}%` }} />
            </div>
            <span className="h-[22px] overflow-visible pt-1 text-center text-[10.5px] whitespace-nowrap text-muted">{i % every === 0 ? d.label : ""}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Donut({ data, center, onPick }: { data: { label: string; value: number; color?: string; key?: string }[]; center?: string; onPick?: (key: string) => void }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  const C = 2 * Math.PI * 42;
  const lens = data.map((d) => (total ? (d.value / total) * C : 0));
  const segs = data.map((d, i) => ({ ...d, color: d.color ?? PALETTE[i % PALETTE.length], len: lens[i], off: lens.slice(0, i).reduce((a, b) => a + b, 0) }));
  return (
    <div className="flex flex-wrap items-center justify-center gap-5">
      <svg viewBox="0 0 110 110" className="size-36 shrink-0">
        <circle cx="55" cy="55" r="42" fill="none" stroke="#eef1ec" strokeWidth="14" />
        {segs.map((s) => s.len > 0 && <circle key={s.label} cx="55" cy="55" r="42" fill="none" stroke={s.color} strokeWidth="14" strokeDasharray={`${s.len} ${C - s.len}`} strokeDashoffset={-s.off} transform="rotate(-90 55 55)" />)}
        <text x="55" y="56" textAnchor="middle" className="fill-ink text-[20px] font-bold">{total}</text>
        <text x="55" y="71" textAnchor="middle" className="fill-muted text-[9px]">{center ?? "total"}</text>
      </svg>
      <ul className="min-w-32 flex-1 space-y-1.5">
        {segs.map((s) => (
          <li key={s.label}>
            <button disabled={!onPick} onClick={() => onPick?.(s.key ?? s.label)} className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-[13px] enabled:hover:bg-canvas">
              <span className="size-2.5 rounded-full" style={{ background: s.color }} />
              <span className="flex-1 truncate text-left">{s.label}</span>
              <b className="tabular-nums">{s.value}</b>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HBars({ data, format = String }: { data: { label: string; value: number }[]; format?: (n: number) => string }) {
  if (!data.length) return <p className="py-6 text-center text-sm text-muted">No data for this period</p>;
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-2.5">
      {data.map((d, i) => (
        <li key={i} className="text-[13px]">
          <div className="mb-1 flex justify-between gap-3"><span className="truncate">{d.label}</span><b className="tabular-nums">{format(d.value)}</b></div>
          <div className="h-2 rounded-full bg-[#eef1ec]"><div className="h-2 rounded-full" style={{ width: `${(Math.max(0, d.value) / max) * 100}%`, background: PALETTE[i % PALETTE.length] }} /></div>
        </li>
      ))}
    </ul>
  );
}
