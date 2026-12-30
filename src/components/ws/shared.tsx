"use client";

import { useState, type ReactNode } from "react";
import { Star, Trash2 } from "lucide-react";
import { DEFAULT_METHOD, MANUAL_PAYMENTS } from "@/lib/payment-methods";
import { api, fmtDate, fmtDateTime, label, list, num, type Doc, type Rec } from "@/lib/ws/core";
import { exportDocPdf } from "@/lib/ws/files";
import type { Model } from "@/lib/ws/model";
import { useWs, WsContext, type Ws } from "./context";
import { Docs, FormModal, type Field, type Opt } from "./form";
import type { Action } from "./resource";
import { Badge, Card, Img, MiniTable, PageHeader, Tabs } from "./ui";

export const toOpts = (rows: Rec[], name: (r: Rec) => string = (r) => r.name, key = "id"): Opt[] => rows.map((r) => ({ value: r[key], label: name(r) }));
export const serviceOpts = (m: Model, type?: string) => toOpts(Array.from(m.services.values()).filter((s) => !type || s.type === type), (s) => s.name, "key");
export const bookingOpts = (m: Model, fn: (b: Rec) => boolean = () => true) => toOpts(m.bookings.filter(fn).slice(0, 400), (b) => `${b.name} · ${b.service} · ${b.checkIn}`);
export const providerOpts = (m: Model) => toOpts(m.providers, (p) => `${p.name} (${label(p.type)})`);
export const int = (v: unknown, d = 0) => Math.round(num(v, d));
export const str = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());
export const orNull = (v: unknown) => str(v) || null;
export const intOrNull = (v: unknown) => (v === "" || v == null ? null : Math.round(num(v)));

export const METHODS = MANUAL_PAYMENTS ? ["bank", "card", "debit", "cash", "mmqr", "ewallet", "other"] : [DEFAULT_METHOD];
export const methodOpts = (m: Model) => (!MANUAL_PAYMENTS ? METHODS : list<string>(m.settings.paymentMethods).length ? list<string>(m.settings.paymentMethods) : METHODS);
export const GROUPS = ["standard", "vip", "corporate", "partner"];
export const rangeFields = (reason = "Reason"): Field[] => [
  { key: "from", label: "From", type: "date" },
  { key: "to", label: "To", type: "date" },
  { key: "reason", label: reason },
];

export function statusAction(collection: string, text: string, key: string, value: string, extra: Partial<Action> = {}): Action {
  return { label: text, bulk: true, show: (r) => r[key] !== value, run: (r) => api.patch(collection, r.id, { [key]: value }), ok: `${text}: done`, ...extra };
}

export function approvalActions(ws: Ws, collection: string, onApprove?: Doc): Action[] {
  const ask = (text: string, value: string): Action => ({
    label: text, dialog: true, tone: value === "rejected" ? "danger" : undefined,
    show: (r) => r.approval !== value && r.approval !== "approved",
    run: (r) => prompt(ws, text, [{ key: "approvalNote", label: "Note for the provider", type: "textarea", required: true }], {}, (v) => api.patch(collection, r.id, { approval: value, approvalNote: v.approvalNote })),
  });
  return [
    { label: "Approve", tone: "primary", bulk: true, ok: "Approved", show: (r) => r.approval !== "approved", run: (r) => api.patch(collection, r.id, { approval: "approved", approvalNote: "", approvedBy: ws.m.s.me.email, ...onApprove }) },
    ask("Reject", "rejected"),
    ask("Request changes", "changes_requested"),
  ];
}

/** Opens a small form and refreshes after it succeeds. */
export function prompt(ws: Ws, title: string, fields: Field[], initial: Doc, submit: (v: Doc) => Promise<unknown>, o: { ok?: string; submit?: string; module?: string; intro?: ReactNode; derive?: (n: Doc, p: Doc) => Doc; width?: number } = {}) {
  ws.modal((close) => (
    <FormModal title={title} fields={fields} initial={initial} module={o.module ?? "bookings"} submit={o.submit} width={o.width} derive={o.derive} onClose={close}
      onSubmit={async (v) => { await submit(v); await ws.reload(); ws.toast(o.ok ?? "Saved"); }}>
      {o.intro}
    </FormModal>
  ));
}

export type PageTab = { id: string; label: string; count?: number; render: () => ReactNode; hidden?: boolean };

export function ModulePage({ title, subtitle, image, top, tabs, actions }: { title: string; subtitle: string; image?: string; top?: ReactNode; tabs: PageTab[]; actions?: ReactNode }) {
  const ws = useWs();
  const { nav } = ws;
  const shown = tabs.filter((t) => !t.hidden);
  const [tab, setTab] = useState(nav.tab && shown.some((t) => t.id === nav.tab) ? nav.tab : shown[0]?.id);
  const [moved, setMoved] = useState(false);
  const current = shown.find((t) => t.id === tab) ?? shown[0];
  return (
    <div className="ws-in space-y-5">
      <PageHeader title={title} subtitle={subtitle} image={image}>{actions}</PageHeader>
      {top}
      {shown.length > 1 ? <Tabs tabs={shown} value={current.id} onChange={(t) => { setTab(t); setMoved(true); }} /> : null}
      <div key={current.id}><WsContext.Provider value={moved ? { ...ws, nav: { module: nav.module, tab } } : ws}>{current.render()}</WsContext.Provider></div>
    </div>
  );
}

export function BookingsCard({ rows, title = "Booking history" }: { rows: Rec[]; title?: string }) {
  const { go, money } = useWs();
  return (
    <Card title={`${title} (${rows.length})`}>
      <MiniTable head={["Customer", "Service", "Dates", "Total", "Status"]} empty="No bookings yet" onRow={(id) => go({ module: "bookings", id })}
        rows={rows.slice(0, 30).map((b) => ({ id: b.id, cells: [b.name, b.service, fmtDate(b.checkIn), money(b.total), <Badge key="s" value={b.status} />] }))} />
    </Card>
  );
}

export function PaymentsCard({ rows, title = "Payments", action }: { rows: Rec[]; title?: string; action?: ReactNode }) {
  const { money } = useWs();
  return (
    <Card title={title} action={action}>
      <MiniTable head={["Date", "Method", "Type", "Amount", "Status"]} empty="No payments yet"
        rows={rows.slice(0, 30).map((p) => ({ id: p.id, cells: [fmtDate(p.date), label(p.method), label(p.kind || "payment"), money(p.amount), <Badge key="s" value={p.status} />] }))} />
    </Card>
  );
}

export function SchedulesCard({ rows, action, title = "Assigned trips" }: { rows: Rec[]; action?: ReactNode; title?: string }) {
  const { go } = useWs();
  return (
    <Card title={title} action={action}>
      <MiniTable head={["Trip", "Departure", "Seats left", "Status"]} empty="No trips scheduled" onRow={(id) => go({ module: "schedules", id })}
        rows={rows.map((s) => ({ id: s.id, cells: [s.name, fmtDate(s.departureDate), `${s.seatsLeft}/${s.capacity}`, <Badge key="s" value={s.status} />] }))} />
    </Card>
  );
}

export function NotesCard({ collection, id, module }: { collection: string; id: string; module: string }) {
  const { m, can, run } = useWs();
  const notes = list<Doc>(m.ext(collection, id).internalNotes);
  const [text, setText] = useState("");
  const save = (next: Doc[]) => run(() => api.patch(collection, id, { internalNotes: next }), "Notes updated");
  return (
    <Card title="Internal notes">
      {can(module) ? (
        <form className="mb-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (text.trim() && (await save([{ text: text.trim(), by: m.s.me.email, at: new Date().toISOString() }, ...notes]))) setText(""); }}>
          <input className="ws-input" aria-label="New note" placeholder="Add a private note for staff…" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="ws-btn" disabled={!text.trim()}>Add note</button>
        </form>
      ) : null}
      {notes.length ? (
        <ul className="space-y-2">
          {notes.map((n, i) => (
            <li key={i} className="flex gap-2 rounded-lg bg-gold-soft/60 px-3 py-2 text-[13px]">
              <div className="flex-1"><p className="whitespace-pre-line">{n.text}</p><p className="mt-0.5 text-xs text-muted">{n.by} · {fmtDateTime(n.at)}</p></div>
              {can(module) ? <button className="ws-icon-btn size-7" aria-label="Delete note" onClick={() => save(notes.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></button> : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">No notes yet</p>}
    </Card>
  );
}

export function DocsCard({ collection, id, module, title = "Documents" }: { collection: string; id: string; module: string; title?: string }) {
  const { m, can, run } = useWs();
  return (
    <Card title={title}>
      <fieldset disabled={!can(module)}>
        <Docs module={module} value={list(m.ext(collection, id).documents)} onChange={(documents) => void run(() => api.patch(collection, id, { documents }), "Documents updated")} />
      </fieldset>
    </Card>
  );
}

export function MessagesCard({ rows, action }: { rows: Rec[]; action?: ReactNode }) {
  return (
    <Card title="Messages" action={action}>
      {rows.length ? (
        <ul className="space-y-3">
          {rows.slice(0, 20).map((x) => (
            <li key={x.id} className="rounded-lg border border-line p-3 text-[13px]">
              <div className="flex items-center justify-between gap-2"><b>{x.subject}</b><Badge value={x.delivery} /></div>
              <p className="mt-1 whitespace-pre-line text-muted">{x.body}</p>
              <p className="mt-1 text-xs text-muted">{x.sentBy} · {fmtDateTime(x.createdAt)}</p>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">No messages sent yet</p>}
    </Card>
  );
}

export function HistoryCard({ ids, extra = [] }: { ids: string[]; extra?: { at: string; text: string; by?: string }[] }) {
  const { m } = useWs();
  const rows = [
    ...m.s.audit.filter((a) => ids.includes(a.entityId)).map((a) => ({ at: a.createdAt, text: `${label(a.action.replace(".", " "))}${a.detail ? ` — ${a.detail}` : ""}`, by: a.adminEmail })),
    ...extra,
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return (
    <Card title="History">
      {rows.length ? (
        <ol className="space-y-3 border-l-2 border-brand-soft pl-4">
          {rows.slice(0, 25).map((r, i) => (
            <li key={i} className="relative text-[13px]">
              <span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-brand" />
              <p>{r.text}</p><p className="text-xs text-muted">{fmtDateTime(r.at)}{r.by ? ` · ${r.by}` : ""}</p>
            </li>
          ))}
        </ol>
      ) : <p className="text-sm text-muted">No recorded changes</p>}
    </Card>
  );
}

export function ListingCard({ r, meta, price, unit }: { r: Rec; meta: ReactNode; price: string; unit: string }) {
  return (
    <>
      <div className="relative h-44 overflow-hidden">
        <Img src={r.image} alt={r.name} className="h-full w-full transition duration-300 group-hover:scale-105" />
        <div className="absolute top-3 right-3 flex gap-1.5">
          {r.approval && r.approval !== "approved" ? <Badge value={r.approval} text={r.approval === "pending" ? "Awaiting approval" : undefined} /> : null}
          <Badge value={r.status} />
        </div>
        {r.featured ? <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-gold px-2 py-0.5 text-[11px] font-bold text-[#2b1d00]"><Star className="size-3 fill-current" />Featured</span> : null}
      </div>
      <div className="p-4">
        <h3 className="truncate text-[15px] font-bold">{r.name}</h3>
        <div className="mt-1 truncate text-[13px] text-muted">{meta}</div>
        <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-[13px]">
          <span><b className="text-[15px] text-brand-dark">{price}</b> <span className="text-muted">{unit}</span></span>
          <span className="flex items-center gap-2 text-muted">
            {r.rating ? <span className="inline-flex items-center gap-0.5 font-semibold text-ink"><Star className="size-3.5 fill-gold text-gold" />{r.rating}</span> : null}
            {r.bookings !== undefined ? `${r.bookings} booking${r.bookings === 1 ? "" : "s"}` : null}
          </span>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- documents

/** Prices are final, so tax is always included in the amount. */
export function taxFor(m: Model, amount: number) {
  const rate = num(m.settings.taxRate);
  if (!rate) return { rate: 0, tax: 0, total: amount };
  return { rate, tax: amount - amount / (1 + rate / 100), total: amount };
}

const invoiceSuffix = (id: string) => id.slice(-4).toUpperCase();
/** Invoices issued before the `auto` flag existed are recognized by their generated number. */
const isAutoInvoice = (inv: Doc, b: Rec) =>
  inv.auto ?? (!inv.notes && new RegExp(`^INV-\\d{8}-${invoiceSuffix(b.id)}$`).test(String(inv.number ?? "")));
const invoiceDiffers = (inv: Doc, b: Rec) => Math.abs(num(inv.amount) - num(b.total)) >= 0.005;
export const activeInvoice = (m: Model, bookingId: string) => m.invoices.find((i) => i.bookingId === bookingId && i.status !== "void");
/** An auto-issued invoice that no longer matches its booking and will be replaced. */
export const invoiceStale = (inv: Doc | undefined, b: Rec) => !!inv && isAutoInvoice(inv, b) && invoiceDiffers(inv, b);
/** Figures for a booking's invoice: the current total, unless a manual invoice set its own amount. */
export function invoiceFigures(m: Model, b: Rec, inv: Doc | undefined = activeInvoice(m, b.id)) {
  if (inv && !invoiceStale(inv, b) && invoiceDiffers(inv, b)) return { rate: 0, tax: 0, total: num(inv.amount), custom: true };
  return { ...taxFor(m, b.total), custom: false };
}

export const STRIPE_REFUND_NOTE = "This only records the refund and does not move money in Stripe. For an actual Stripe refund, use the Credits tab in Payment & Finance.";
export const paidByStripe = (b?: Rec) => b?.core?.depositStatus === "paid" && !!(b.core.stripePaymentIntentId || b.core.stripeCheckoutSessionId);

export function bookingDoc(ws: Ws, b: Rec, kind: "Invoice" | "Booking confirmation", inv?: Doc) {
  const { m, money } = ws;
  const s = m.settings;
  const custom = !!inv && invoiceDiffers(inv, b);
  const t = custom ? { rate: 0, tax: 0, total: num(inv!.amount) } : taxFor(m, b.total);
  const item = `${b.service} (${b.checkIn} to ${b.checkOut}, ${b.guests} guest${b.guests > 1 ? "s" : ""})`;
  const lines: [string, string][] = [[item, money(custom ? t.total : b.gross)]];
  if (b.discount && !custom) lines.push(["Discount", money(-b.discount)]);
  if (t.rate) lines.push([`${s.taxName || "Tax"} ${t.rate}% (included)`, money(t.tax)]);
  const total = t.total;
  return exportDocPdf({
    kind,
    number: inv?.number ?? b.ref,
    company: [s.siteName || "An Viet", s.contactAddress, s.contactPhone, s.contactEmail],
    meta: [
      ["Customer", b.name], ["Email", b.email], ...(b.phone ? [["Phone", b.phone] as [string, string]] : []),
      ["Booking", b.ref], ["Status", label(b.status)], ["Date", fmtDate(inv?.date ?? m.now)],
      ...(s.taxId ? [["Tax ID", s.taxId] as [string, string]] : []),
    ],
    lines,
    totals: [["Total", money(total)], ["Paid", money(b.paid)], ["Balance due", money(Math.max(0, total - b.paid))]],
    footer: [inv?.notes, s.invoiceFooter, kind !== "Invoice" ? s.cancellationText : ""].filter(Boolean).join("\n\n").slice(0, 900),
  });
}

export async function issueInvoice(ws: Ws, b: Rec) {
  const existing = activeInvoice(ws.m, b.id);
  const stale = invoiceStale(existing, b);
  if (stale) await api.patch("invoices", existing!.id, { status: "void" });
  const base = `INV-${ws.m.now.replace(/-/g, "")}-${invoiceSuffix(b.id)}`;
  const taken = new Set(ws.m.invoices.map((i) => i.number));
  let number = base;
  for (let n = 2; taken.has(number); n++) number = `${base}-${n}`;
  const inv = existing && !stale ? existing : await api.create("invoices", {
    number, auto: true,
    bookingId: b.id, amount: Math.round(taxFor(ws.m, b.total).total * 100) / 100, date: ws.m.now, status: b.balance <= 0 && b.total > 0 ? "paid" : "issued",
  });
  await bookingDoc(ws, b, "Invoice", inv);
}
