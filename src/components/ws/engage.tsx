"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, BadgeCheck, Clock, Flag, Headset, MessageSquare, Percent, Star, Ticket } from "lucide-react";
import { createAdminPromo, createAdminSupportTicket, createStayReview, deleteAdminPromo, deleteAdminSupportTicket, deleteStayReview, fetchAdminPriceAlerts, setStayReviewPublished, updateAdminPromo, updateAdminSupportTicket, updateStayReview, type PriceAlertAdmin } from "@/lib/api";
import { api, avg, call, errText, fmtDate, label, loc, num, sum, type Doc, type Rec } from "@/lib/ws/core";
import { useWs, type Ws } from "./context";
import { opts } from "./form";
import { pick, removeSplit, ResourceView, saveSplit, stored, type Action, type Resource } from "./resource";
import { bookingOpts, DocsCard, GROUPS, HistoryCard, int, MessagesCard, ModulePage, NotesCard, orNull, prompt, serviceOpts, str, toOpts } from "./shared";
import { Badge, Card, Facts, HBars, MiniTable, Stat, Stars, Stats } from "./ui";

// ---------------------------------------------------------------- reviews

const R_TYPES = opts([["homestay", "Homestay"], ["trip", "Trip package"], ["guide", "Tour guide"], ["transport", "Transportation"]]);
const R_EXT = ["qualityRating", "cleanRating", "guideRating", "guideId", "vehicleId", "response", "reportReason", "date", "bookingId"];

export async function moderate(r: Rec, status: string, extra: Doc = {}) {
  if (r.core) await setStayReviewPublished(r.id, status === "published");
  await api.patch("reviews", r.id, { status, ...extra, ...(r.core ? { core: true, service: r.service, type: "homestay", customerName: r.customerName, rating: r.rating, comment: r.comment, date: r.date } : {}) });
}

export function reviewsRes(ws: Ws, filter: (r: Rec) => boolean = () => true, type = "homestay"): Resource {
  const { m } = ws;
  const mod = (text: string, s: string, extra: Partial<Action> = {}): Action => ({ label: text, bulk: true, show: (r) => !r.sample && r.status !== s, run: (r) => moderate(r, s), ...extra });
  return {
    name: "Review", module: "reviews", rows: m.reviews.filter(filter), title: (r) => `${r.customerName} · ${r.target || r.serviceName}`,
    subtitle: (r) => <><Badge value={r.status} /><Stars value={r.rating} />{r.verified ? <Badge color="green" text="Verified booking" /> : null}</>,
    statuses: ["pending", "published", "hidden", "reported", "sample"],
    filters: [{ key: "rating", label: "Rating", options: opts([5, 4, 3, 2, 1].map((n) => [String(n), `${n} stars`])) }, { key: "serviceName", label: "Service" }],
    search: (r) => [r.customerName, r.target, r.serviceName, r.comment].join(" "),
    cols: [
      { key: "customerName", label: "Customer", type: "person", img: () => "", sub: (r) => label(r.type) },
      { key: "target", label: "Reviewed" },
      { key: "rating", label: "Rating", type: "rating" },
      { key: "comment", label: "Comment" },
      { key: "date", label: "Date", type: "date" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { type, rating: 5, date: m.now, status: "published" },
    derive: (v, p) => {
      const b = p.bookingId && m.bookingById.get(p.bookingId);
      return b ? { ...v, customerName: b.name, service: b.selection, country: v.country || b.nationality, guideId: b.guideId, vehicleId: b.vehicleId } : v;
    },
    fields: (r) => [
      { key: "type", label: "Review type", type: "select", required: true, disabled: !!r, options: R_TYPES },
      { key: "bookingId", label: "Completed booking", type: "select", required: !!m.settings.requireVerifiedReviews && !r, options: (v) => bookingOpts(m, (b) => b.status === "completed" && (v.type === "homestay" || v.type === "trip" ? b.type === v.type : true)) },
      { key: "service", label: "Service", type: "select", wide: true, requiredIf: (v) => v.type === "homestay" || v.type === "trip", disabled: !!r?.core, options: (v) => serviceOpts(m, v.type === "homestay" || v.type === "trip" ? v.type : undefined) },
      { key: "guideId", label: "Tour guide", type: "select", required: true, show: (v) => v.type === "guide", options: toOpts(m.guides) },
      { key: "vehicleId", label: "Vehicle", type: "select", required: true, show: (v) => v.type === "transport", options: toOpts(m.vehicles) },
      { key: "customerName", label: "Customer name", required: true },
      { key: "country", label: "Country" },
      { key: "rating", label: "Overall rating", type: "rating", required: true },
      { key: "qualityRating", label: "Service quality", type: "rating" },
      { key: "cleanRating", label: "Cleanliness", type: "rating", show: (v) => v.type !== "guide" },
      { key: "guideRating", label: "Guide rating", type: "rating", show: (v) => v.type === "trip" || v.type === "guide" },
      { key: "comment", label: "Comment", type: "textarea", required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "status", label: "Status", type: "select", required: true, options: ["pending", "published", "hidden", "reported"] },
      { key: "response", label: "Provider response", type: "textarea" },
    ],
    save: async (v, r) => {
      if ((v.type === "homestay" || v.type === "trip") && m.services.get(v.service)?.type !== v.type) throw new Error("Choose a matching service");
      const date = v.date.length === 7 ? v.date + "-01" : v.date;
      const base = { ...pick(v, R_EXT), date, status: v.status, service: v.service || "", type: v.type, customerName: str(v.customerName), rating: num(v.rating), comment: str(v.comment), country: str(v.country) };
      if (v.type === "homestay") {
        const body = { slug: v.service.slice(9), name: base.customerName, country: base.country || "Unknown", date: date.slice(0, 7), rating: base.rating, text: loc(v.comment, r?.core.text), published: v.status === "published" };
        const saved = (r ? await updateStayReview(r.id, body) : await createStayReview(body)) as { id: string };
        await api.patch("reviews", saved.id, { ...base, core: true });
        return saved.id;
      }
      return (await stored("reviews").save(base, r)).id;
    },
    canEdit: (r) => !r.sample, canRemove: (r) => !r.sample,
    remove: (r) => (r.core ? removeSplit("reviews", r, () => deleteStayReview(r.id)) : api.remove("reviews", r.id)),
    actions: [
      mod("Publish", "published", { tone: "primary", ok: "Review published" }),
      mod("Hide", "hidden", { ok: "Review hidden" }),
      { label: "Respond", dialog: true, show: (r) => !r.sample, run: (r) => prompt(ws, "Provider response", [{ key: "response", label: "Response", type: "textarea", required: true }], { response: r.response ?? "" }, (v) => moderate(r, r.status, v)) },
      { label: "Report", dialog: true, tone: "danger", show: (r) => !r.sample && r.status !== "reported", run: (r) => prompt(ws, "Report review", [{ key: "reportReason", label: "Reason", type: "textarea", required: true }], {}, (v) => moderate(r, "reported", v)) },
      { label: "Open booking", always: true, dialog: true, show: (r) => m.bookingById.has(r.bookingId), run: (r) => ws.go({ module: "bookings", id: r.bookingId }) },
    ],
    top: (r) => r.reportReason && r.status === "reported" ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><b>Reported:</b> {r.reportReason}</div> : r.sample ? <p className="rounded-xl bg-canvas p-3 text-sm text-muted ring-1 ring-line">Sample review shown on the website until a real review is published.</p> : null,
    detail: (r) => <Card><Facts items={[["Verification", r.verified ? "Linked to a completed booking" : "Not linked to a completed booking"], ["Provider", r.provider], ["Destination", r.destination]]} /></Card>,
  };
}

function Ratings() {
  const { m } = useWs();
  const pub = m.realReviews.filter((r) => r.status === "published");
  const rows = Array.from(new Set(pub.map((r) => `${r.type}|${r.target}`))).map((k) => {
    const mine = pub.filter((r) => `${r.type}|${r.target}` === k);
    const sub = (f: string) => { const v = mine.map((r) => num(r[f])).filter(Boolean); return v.length ? avg(v).toFixed(1) : "—"; };
    return { k, mine, score: avg(mine.map((r) => r.rating)), sub };
  }).sort((a, b) => b.score - a.score);
  return (
    <div className="grid grid-cols-3 gap-4">
      <Card title="Rating distribution"><HBars data={[5, 4, 3, 2, 1].map((n) => ({ label: `${n} stars`, value: pub.filter((r) => r.rating === n).length }))} /></Card>
      <Card className="col-span-2" title="Average rating by service">
        <MiniTable head={["Service", "Type", "Reviews", "Average", "Quality", "Cleanliness", "Guide"]} empty="No published reviews yet" rows={rows.map((x) => ({ id: x.k, cells: [x.mine[0].target, label(x.mine[0].type), x.mine.length, <Stars key="s" value={x.score} />, x.sub("qualityRating"), x.sub("cleanRating"), x.sub("guideRating")] }))} />
      </Card>
    </div>
  );
}

export function ReviewsPage() {
  const ws = useWs();
  const all = ws.m.realReviews;
  const tab = (id: string, l: string) => ({ id, label: l, render: () => <ResourceView res={reviewsRes(ws, (r) => r.type === id, id)} nav={false} /> });
  const reported = all.filter((r) => r.status === "reported").length;
  return (
    <ModulePage title="Reviews & Ratings" subtitle="Moderate customer feedback and monitor service quality."
      top={<Stats>
        <Stat icon={Star} tone="gold" label="Average rating" value={ws.m.ratingOf(all) || "—"} />
        <Stat icon={MessageSquare} label="Reviews" value={all.length} />
        <Stat icon={Clock} tone="blue" label="Pending" value={all.filter((r) => r.status === "pending").length} />
        <Stat icon={Flag} tone="red" label="Reported" value={reported} />
      </Stats>}
      tabs={[
        { id: "all", label: "All reviews", render: () => <ResourceView res={reviewsRes(ws)} /> },
        tab("homestay", "Homestay"), tab("trip", "Trips"), tab("guide", "Guides"), tab("transport", "Transport"),
        { id: "reported", label: "Reported", count: reported, render: () => <ResourceView res={reviewsRes(ws, (r) => r.status === "reported")} nav={false} /> },
        { id: "ratings", label: "Ratings", render: () => <Ratings /> },
      ]} />
  );
}

// ---------------------------------------------------------------- promotions

const genCode = (name = "") => (name.replace(/[^a-z]/gi, "").slice(0, 6).toUpperCase() || "ANVIET") + Math.random().toString(36).slice(2, 6).toUpperCase();
const P_EXT = ["name", "description", "type", "percent", "maxDiscount", "minBooking", "scope", "services", "eligibility", "firstBookingOnly", "season", "startDate", "featured", "image"];

export function promosRes(ws: Ws): Resource {
  const { m } = ws;
  const set = (text: string, s: string): Action => ({ label: text, bulk: true, show: (r) => r.baseStatus !== s, run: async (r) => { await updateAdminPromo(r.id, { active: s === "active" }); await api.patch("promos", r.id, { status: s }); } });
  const off = (r: Rec) => (r.type === "percent" ? `${r.percent}%` : ws.money(r.amount));
  return {
    name: "Promotion", module: "promotions", rows: m.promos.map((p) => ({ ...p, shown: p.status, status: p.baseStatus })), statusKey: "shown", title: (r) => r.name,
    statuses: ["active", "draft", "expired", "suspended"],
    cols: [
      { key: "name", label: "Promotion", sub: (r) => r.season },
      { key: "code", label: "Code", render: (r) => <code className="rounded bg-gold-soft px-2 py-0.5 text-xs font-bold text-[#8a5a00]">{r.code}</code> },
      { key: "off", label: "Discount", get: off },
      { key: "scope", label: "Applies to", get: (r) => label(r.scope) },
      { key: "used", label: "Used", get: (r) => `${r.used} / ${r.maxRedemptions}` },
      { key: "endDate", label: "Ends", type: "date" },
      { key: "shown", label: "Status", type: "status" },
    ],
    defaults: { type: "percent", percent: 10, maxRedemptions: 100, scope: "all", eligibility: "all", status: "active", startDate: m.now },
    fields: (r) => [
      { section: "Campaign", key: "name", label: "Campaign name", required: true },
      { key: "code", label: "Coupon code", disabled: !!r, hint: r ? undefined : "Leave empty to generate a unique code." },
      { key: "description", label: "Description", type: "textarea", max: 2 },
      { key: "type", label: "Discount type", type: "select", required: true, options: opts([["percent", "Percentage"], ["fixed", "Fixed amount"]]) },
      { key: "percent", label: "Percentage off", type: "number", min: 1, max: 100, required: true, show: (v) => v.type === "percent" },
      { key: "amount", label: "Amount off", type: "money", required: true, show: (v) => v.type === "fixed" },
      { key: "maxDiscount", label: "Maximum discount", type: "money", show: (v) => v.type === "percent" },
      { key: "minBooking", label: "Minimum booking value", type: "money" },
      { key: "maxRedemptions", label: "Usage limit", type: "number", min: 1, required: true },
      { key: "status", label: "Status", type: "select", required: true, options: ["draft", "active", "suspended"] },
      { section: "Eligibility", key: "scope", label: "Applies to", type: "select", required: true, options: opts([["all", "All services"], ["homestays", "Homestays & rooms"], ["trips", "Trips"], ["selected", "Selected services"]]) },
      { key: "eligibility", label: "Eligible customers", type: "select", required: true, options: ["all", ...GROUPS, "loyalty_silver", "loyalty_gold"] },
      { key: "services", label: "Selected services", type: "multi", required: true, show: (v) => v.scope === "selected", options: serviceOpts(m) },
      { key: "firstBookingOnly", label: "First booking only", type: "check" },
      { section: "Period & display", key: "startDate", label: "Start date", type: "date" },
      { key: "endDate", label: "End date", type: "date" },
      { key: "season", label: "Season / occasion", type: "combo", options: ["Tết", "Summer", "Mid-Autumn", "Christmas", "New Year", "Peak season", "Low season"] },
      { key: "featured", label: "Show on the website homepage", type: "check" },
      { key: "image", label: "Campaign image", type: "image", wide: true },
    ],
    save: async (v, r) => {
      if (v.startDate && v.endDate && v.endDate < v.startDate) throw new Error("End date must be after the start date");
      const pct = v.type === "percent";
      const body = { discountUsd: Math.max(1, Math.min(10000, pct ? int(v.maxDiscount) || int(v.percent) : int(v.amount))), maxRedemptions: int(v.maxRedemptions, 1), active: v.status === "active", expiresAt: v.endDate || "", note: str(v.description).slice(0, 500) };
      const saved = r ? await updateAdminPromo(r.id, body) : await createAdminPromo({ ...body, expiresAt: v.endDate || null, code: str(v.code) || genCode(v.name) });
      await api.patch("promos", saved.id, { ...pick(v, P_EXT), status: v.status, maxDiscount: pct ? v.maxDiscount ?? "" : "" });
    },
    remove: (r) => removeSplit("promos", r, () => deleteAdminPromo(r.id)),
    actions: [set("Activate", "active"), set("Suspend", "suspended"), { label: "Copy code", always: true, dialog: true, run: async (r) => { await navigator.clipboard.writeText(r.code); ws.toast("Code copied"); } }],
    detail: (r) => <Card><Facts items={[["Times used", `${r.used} of ${r.maxRedemptions}`], ["Current status", <Badge key="s" value={r.shown} />], ["Created", fmtDate(r.createdAt)]]} /></Card>,
  };
}

function CouponCheck() {
  const ws = useWs();
  return <button className="ws-btn" onClick={() => prompt(ws, "Validate a coupon", [
    { key: "code", label: "Coupon code", required: true }, { key: "email", label: "Customer email", type: "email" },
    { key: "selection", label: "Service", type: "select", required: true, wide: true, options: serviceOpts(ws.m) },
    { key: "checkIn", label: "Start", type: "date", required: true }, { key: "checkOut", label: "End", type: "date", required: true }, { key: "guests", label: "Guests", type: "number", min: 1 },
    { key: "res", label: "", type: "custom", render: (v, set) => (
      <div className="space-y-2">
        <button type="button" className="ws-btn ws-btn-primary" onClick={async () => { try { const r = await call("/coupon-check", "POST", v); set({ res: { ok: true, t: `Valid: ${ws.money(r.discount)} off ${ws.money(r.amount)}` } }); } catch (e) { set({ res: { ok: false, t: errText(e) } }); } }}>Check</button>
        {v.res ? <p className={`text-sm font-semibold ${v.res.ok ? "text-brand" : "text-red-600"}`}>{v.res.t}</p> : null}
      </div>) },
  ], { guests: 2, checkIn: ws.m.now }, async () => {}, { submit: "Done", ok: "Check finished" })}><BadgeCheck className="size-4" />Validate coupon</button>;
}

export function PriceAlerts() {
  const { m } = useWs();
  const [rows, setRows] = useState<PriceAlertAdmin[]>([]);
  useEffect(() => { fetchAdminPriceAlerts().then(setRows).catch(() => {}); }, []);
  return <Card title="Guest price alerts"><MiniTable head={["Email", "Service", "Created", "Status"]} empty="No price alerts" rows={rows.map((a) => ({ id: a.id, cells: [a.email, m.serviceName(`${a.kind}:${a.slug}`), fmtDate(a.createdAt), <Badge key="s" value={a.active ? "active" : "inactive"} />] }))} /></Card>;
}

export function PromotionsPage() {
  const ws = useWs();
  const p = ws.m.promos;
  return (
    <ModulePage title="Promotion & Coupons" subtitle="Run campaigns, vouchers, and seasonal offers." actions={<CouponCheck />}
      top={<Stats>
        <Stat icon={Ticket} label="Campaigns" value={p.length} />
        <Stat icon={BadgeCheck} tone="blue" label="Active" value={p.filter((x) => x.status === "active").length} />
        <Stat icon={Percent} tone="gold" label="Redemptions" value={sum(p, (x) => x.used)} />
        <Stat icon={Star} tone="violet" label="Featured" value={p.filter((x) => x.featured).length} />
      </Stats>}
      tabs={[{ id: "all", label: "Promotions", render: () => <ResourceView res={promosRes(ws)} /> }, { id: "alerts", label: "Price alerts", render: () => <PriceAlerts /> }]} />
  );
}

// ---------------------------------------------------------------- support

const T_CATS = opts([["general", "Customer inquiry"], ["booking", "Booking issue"], ["payment", "Payment issue"], ["homestay", "Homestay complaint"], ["trip", "Trip complaint"], ["cancellation", "Cancellation assistance"], ["account", "Account"]]);
const T_STATUS = ["open", "in_progress", "pending", "resolved", "closed"];
const T_PRI = ["low", "normal", "high", "urgent"];
export const ticketBody = (v: Doc) => ({ subject: str(v.subject), guestName: orNull(v.guestName), guestEmail: orNull(v.guestEmail), bookingId: orNull(v.bookingId), category: v.category, priority: v.priority, status: v.status, body: str(v.body), adminNotes: orNull(v.adminNotes) });
const staff = (ws: Ws) => opts(Array.from(new Set([ws.m.s.me.email, ...ws.m.s.admins.map((a) => a.email)])).filter(Boolean).map((e) => [e, e]));

export function ticketsRes(ws: Ws): Resource {
  const { m } = ws;
  const set = (text: string, s: string, extra: Partial<Action> = {}): Action => ({ label: text, bulk: true, show: (r) => r.status !== s, run: (r) => updateAdminSupportTicket(r.id, ticketBody({ ...r, status: s })), ...extra });
  const reply = (r: Rec) => ws.compose({ ticketId: r.id, bookingId: m.bookingById.has(r.bookingId) ? r.bookingId : undefined, email: r.guestEmail, to: r.guestName || r.guestEmail, subject: `Re: ${r.subject}`, kind: "support" });
  return {
    name: "Ticket", module: "support", rows: m.tickets, title: (r) => r.subject,
    subtitle: (r) => <><Badge value={r.status} /><Badge value={r.priority} />{r.escalated ? <Badge value="escalated" /> : null}<span>{r.id}</span></>,
    statuses: T_STATUS,
    filters: [{ key: "category", label: "Category", options: T_CATS }, { key: "priority", label: "Priority", options: T_PRI }, { key: "assignee", label: "Assignee" }],
    search: (r) => [r.id, r.subject, r.guestName, r.guestEmail, r.body].join(" "),
    cols: [
      { key: "subject", label: "Subject", render: (r) => <div className="max-w-72"><div className="truncate font-semibold">{r.escalated ? <AlertTriangle className="mr-1 inline size-3.5 text-violet-600" /> : null}{r.subject}</div><div className="truncate text-xs text-muted">{r.body}</div></div> },
      { key: "guestName", label: "Customer", sub: (r) => r.guestEmail },
      { key: "category", label: "Category", get: (r) => (T_CATS.find((c: any) => c.value === r.category) as any)?.label ?? r.category },
      { key: "assignee", label: "Assignee" },
      { key: "priority", label: "Priority", type: "status" },
      { key: "status", label: "Status", type: "status" },
      { key: "updatedAt", label: "Updated", type: "date" },
    ],
    defaults: { category: "general", priority: "normal", status: "open" },
    derive: (v, p) => { const b = p.bookingId && m.bookingById.get(p.bookingId); return b ? { ...v, guestName: v.guestName || b.name, guestEmail: v.guestEmail || b.email } : v; },
    fields: [
      { key: "subject", label: "Subject", required: true, wide: true },
      { key: "category", label: "Category", type: "select", required: true, options: T_CATS },
      { key: "priority", label: "Priority", type: "select", required: true, options: T_PRI },
      { key: "bookingId", label: "Related booking", type: "select", wide: true, options: bookingOpts(m) },
      { key: "guestName", label: "Customer name" }, { key: "guestEmail", label: "Customer email", type: "email" },
      { key: "body", label: "Description", type: "textarea", required: true, max: 5 },
      { key: "assignee", label: "Assigned to", type: "select", options: staff(ws) },
      { key: "status", label: "Status", type: "select", required: true, options: T_STATUS },
      { key: "adminNotes", label: "Staff remarks", type: "textarea", max: 2 },
    ],
    save: (v, r) => saveSplit("tickets", r, v, ["assignee"], () => (r ? updateAdminSupportTicket(r.id, ticketBody(v)) : createAdminSupportTicket(ticketBody(v)))),
    remove: (r) => removeSplit("tickets", r, () => deleteAdminSupportTicket(r.id)),
    actions: [
      { label: "Reply", tone: "primary", dialog: true, show: (r) => !!r.guestEmail, run: reply },
      { label: "Assign to me", bulk: true, show: (r) => r.assignee !== m.s.me.email, run: (r) => api.patch("tickets", r.id, { assignee: m.s.me.email }) },
      set("Start", "in_progress"), set("Resolve", "resolved"),
      { label: "Escalate", dialog: true, tone: "danger", show: (r) => !r.escalated, run: (r) => prompt(ws, "Escalate ticket", [{ key: "escalatedTo", label: "Escalate to", type: "select", required: true, options: staff(ws) }, { key: "escalationReason", label: "Reason", type: "textarea", required: true }], { escalatedTo: m.s.admins.find((a) => a.role === "owner")?.email ?? "" }, async (v) => {
        await api.patch("tickets", r.id, { ...v, escalated: true, assignee: v.escalatedTo });
        await updateAdminSupportTicket(r.id, ticketBody({ ...r, priority: "urgent" }));
      }, { submit: "Escalate", ok: "Ticket escalated" }) },
      { label: "De-escalate", show: (r) => !!r.escalated, run: (r) => api.patch("tickets", r.id, { escalated: false }) },
      { label: "Open booking", always: true, dialog: true, show: (r) => m.bookingById.has(r.bookingId), run: (r) => ws.go({ module: "bookings", id: r.bookingId }) },
    ],
    top: (r) => r.escalated ? <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-sm text-violet-900"><b>Escalated to {r.escalatedTo}:</b> {r.escalationReason}</div> : null,
    detail: (r) => <>
      <MessagesCard rows={m.messages.filter((x) => x.ticketId === r.id)} action={ws.can("support") && r.guestEmail ? <button className="ws-btn ws-btn-sm" onClick={() => reply(r)}>Reply</button> : null} />
      <NotesCard collection="tickets" id={r.id} module="support" />
      <DocsCard collection="tickets" id={r.id} module="support" title="Attachments" />
      <HistoryCard ids={[r.id]} />
    </>,
  };
}

export function SupportPage() {
  const ws = useWs();
  const t = ws.m.tickets;
  const open = t.filter((x) => !["resolved", "closed"].includes(x.status));
  const templates: Resource = {
    name: "Template", module: "support", rows: ws.m.recs("templates"), title: (r) => r.name, importable: true,
    cols: [{ key: "name", label: "Name" }, { key: "subject", label: "Subject" }, { key: "body", label: "Message" }],
    fields: [{ key: "name", label: "Name", required: true }, { key: "subject", label: "Subject" }, { key: "body", label: "Message", type: "textarea", required: true, max: 6, hint: "Use {{name}} for the customer's name." }],
    ...stored("templates"),
  };
  const faqs: Resource = {
    name: "FAQ", module: "support", rows: ws.m.recs("faqs"), title: (r) => r.question, importable: true, statuses: ["published", "draft"],
    empty: "Published FAQs are used by the website chat assistant",
    cols: [{ key: "question", label: "Question" }, { key: "answer", label: "Answer" }, { key: "keywords", label: "Keywords" }, { key: "status", label: "Status", type: "status" }],
    defaults: { status: "published" },
    fields: [{ key: "question", label: "Question", required: true, wide: true }, { key: "answer", label: "Answer", type: "textarea", required: true, max: 5 }, { key: "keywords", label: "Keywords", type: "tags" }, { key: "status", label: "Status", type: "select", required: true, options: ["published", "draft"] }],
    ...stored("faqs"),
    actions: [{ label: "Publish", bulk: true, show: (r) => r.status !== "published", run: (r) => api.patch("faqs", r.id, { status: "published" }) }],
  };
  return (
    <ModulePage title="Customer Support" subtitle="Handle inquiries, booking problems, and complaints."
      top={<Stats>
        <Stat icon={Headset} label="Open tickets" value={open.length} />
        <Stat icon={AlertTriangle} tone="red" label="High / urgent" value={open.filter((x) => ["high", "urgent"].includes(x.priority)).length} />
        <Stat icon={Flag} tone="violet" label="Escalated" value={open.filter((x) => x.escalated).length} />
        <Stat icon={BadgeCheck} tone="blue" label="Resolved" value={t.length - open.length} />
      </Stats>}
      tabs={[
        { id: "all", label: "Tickets", render: () => <ResourceView res={ticketsRes(ws)} /> },
        { id: "templates", label: "Response templates", render: () => <ResourceView res={templates} /> },
        { id: "faqs", label: "FAQs", render: () => <ResourceView res={faqs} /> },
      ]} />
  );
}
