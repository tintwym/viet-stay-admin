"use client";

import { useState } from "react";
import { CalendarCheck, CheckCircle2, ClipboardList, Clock } from "lucide-react";
import { createAdminBooking, deleteBooking, homestaySlugsFromSelection, updateBookingAssignment, updateBookingStatus } from "@/lib/api";
import { addDays, api, call, errText, fmtDate, label, list, num, round2, type Doc, type Rec } from "@/lib/ws/core";
import { estimateFor, groupEstimate, RAW_STATUS, roomBlocked, roomQuote } from "@/lib/ws/model";
import { useWs, type Ws } from "./context";
import { paymentsRes } from "./finance-res";
import { openForm, pick, ResourceView, stored, type Action, type Resource } from "./resource";
import { bookingDoc, bookingOpts, HistoryCard, int, issueInvoice, MessagesCard, ModulePage, NotesCard, orNull, paidByStripe, PaymentsCard, prompt, serviceOpts, str, STRIPE_REFUND_NOTE, toOpts } from "./shared";
import { Badge, Card, Facts, Img, MiniTable, Stat, Stats } from "./ui";

const setStatus = (id: string, s: string) => updateBookingStatus(id, RAW_STATUS[s]);

export async function composeFor(ws: Ws, b: Rec, kind: string) {
  try {
    const p = await call(`/bookings/${b.id}/preview?template=${kind}`);
    ws.compose({ bookingId: b.id, email: b.email, to: b.name, kind, subject: p.subject, body: p.body, templates: true });
  } catch (e) { ws.toast(errText(e), "error"); }
}

const childCount = (v: Doc) => list<Doc>(v.participants).filter((p) => p.type === "child").length;

export function quote(ws: Ws, v: Doc) {
  const svc = ws.m.services.get(v.selection);
  if (!svc || !v.checkIn || !v.checkOut) return 0;
  const room = ws.m.roomById.get(v.roomId);
  const n = num(v.guests, 1);
  if (svc.type === "homestay") return room ? roomQuote(room, v.checkIn, v.checkOut) : estimateFor(svc, v.checkIn, v.checkOut, n);
  const kids = Math.min(n, childCount(v));
  const group = groupEstimate(svc, n);
  if (group) return group;
  return svc.price * (n - kids) + (num(svc.childPrice) || svc.price) * kids;
}

/** `keepPrice` is set by callers that decide explicitly; otherwise an edit keeps its price while pricing inputs are unchanged. */
function keepsPrice(v: Doc, r?: Rec | null) {
  if (!r) return false;
  if (typeof v.keepPrice === "boolean") return v.keepPrice;
  return (v.selection || "") === (r.selection || "") && v.checkIn === r.checkIn && v.checkOut === r.checkOut &&
    num(v.guests) === num(r.guests) && (v.roomId || "") === (r.roomId || "") && childCount(v) === childCount(r) &&
    num(v.customTotal) === num(r.customTotal);
}
const grossFor = (ws: Ws, v: Doc, r?: Rec | null) => (keepsPrice(v, r) ? num(r!.gross) : num(v.customTotal) || quote(ws, v));

function CouponBox({ v, set, rec }: { v: Doc; set: (p: Doc) => void; rec: Rec | null }) {
  const ws = useWs();
  const { money } = ws;
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const apply = async () => {
    try {
      const amount = round2(grossFor(ws, v, rec));
      const r = await call("/coupon-check", "POST", { code: v.coupon, email: v.email, selection: v.selection, checkIn: v.checkIn, checkOut: v.checkOut, guests: v.guests, ...(amount > 0 ? { amount } : {}) });
      set({ discount: r.discount, coupon: r.code, appliedCoupon: r.code });
      setMsg({ ok: true, t: `${money(r.discount)} discount applied` });
    } catch (e) { setMsg({ ok: false, t: errText(e) }); }
  };
  return (
    <div>
      <div className="flex gap-2"><input className="ws-input" aria-label="Coupon code" placeholder="Coupon code" value={v.coupon ?? ""} onChange={(e) => set({ coupon: e.target.value })} /><button type="button" className="ws-btn" disabled={!v.coupon} onClick={apply}>Apply</button></div>
      {msg ? <p className={`mt-1 text-xs ${msg.ok ? "text-brand" : "text-red-600"}`}>{msg.t}</p> : null}
    </div>
  );
}

function refundRequest(ws: Ws, b: Rec) {
  prompt(ws, "Request refund", [{ key: "amount", label: "Amount", type: "money", required: true }, { key: "reason", label: "Reason", type: "textarea", required: true }],
    { amount: round2(b.paid - b.refunded) }, (v) => call(`/bookings/${b.id}/refund-request`, "POST", v), { submit: "Submit request", ok: "Refund requested", intro: paidByStripe(b) ? <p className="text-sm text-muted">{STRIPE_REFUND_NOTE}</p> : undefined });
}

export function bookingsRes(ws: Ws, type?: string): Resource {
  const { m } = ws;
  const act = (text: string, s: string, from: string[], extra: Partial<Action> = {}): Action => ({ label: text, bulk: true, show: (r) => from.includes(r.status), run: (r) => setStatus(r.id, s), ok: `Booking ${s}`, ...extra });
  const roomsFor = (sel: string) => { const slugs = homestaySlugsFromSelection(sel || null, m.s.packages); return m.rooms.filter((r) => slugs.includes(r.staySlug)); };
  return {
    name: "Booking", module: "bookings", rows: type ? m.bookings.filter((b) => b.type === type) : m.bookings, title: (r) => r.name, facts: false,
    search: (r) => [r.id, r.ref, r.name, r.email, r.phone, r.service, r.destination, r.message].join(" "),
    subtitle: (r) => <><Badge value={r.status} /><Badge value={r.paymentStatus} /><span>{r.ref}</span></>,
    statuses: ["pending", "confirmed", "completed", "cancelled"],
    filters: [{ key: "paymentStatus", label: "Payment", options: ["unpaid", "partial", "paid", "refunded"] }, { key: "destination", label: "Destination" }],
    cols: [
      { key: "name", label: "Customer", type: "person", img: () => "", sub: (r) => r.ref },
      { key: "service", label: "Service", sub: (r) => (r.type === "homestay" ? "Homestay" : "Trip") },
      { key: "checkIn", label: "Start", type: "date" },
      { key: "guests", label: "Guests" },
      { key: "total", label: "Total", type: "money" },
      { key: "paymentStatus", label: "Payment", type: "status" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { guests: 2, status: "pending" },
    derive: (v, p) => {
      const next = { ...v };
      const c = p.pickCustomer && m.customers.find((x) => x.id === p.pickCustomer);
      if (c) Object.assign(next, { name: c.name, email: c.email, phone: c.phone, nationality: c.nationality ?? "" });
      if (p.selection !== undefined) Object.assign(next, { roomId: "", scheduleId: "" });
      const s = p.scheduleId && m.schedules.find((x) => x.id === p.scheduleId);
      if (s) Object.assign(next, { checkIn: s.departureDate, checkOut: s.returnDate > s.departureDate ? s.returnDate : addDays(s.departureDate, 1), guideId: s.guideId || "", vehicleId: s.vehicleId || "" });
      if (p.checkIn && (!next.checkOut || next.checkOut <= p.checkIn)) next.checkOut = addDays(p.checkIn, Math.max(1, num(m.services.get(v.selection)?.days, 2) - 1));
      return next;
    },
    fields: (r) => [
      { section: "Booking", key: "selection", label: "Service", type: "select", required: !r, wide: true, options: serviceOpts(m, r ? undefined : type) },
      { key: "scheduleId", label: "Trip schedule", type: "select", wide: true, placeholder: "No fixed schedule", show: (v) => m.schedules.some((s) => s.service === v.selection), options: (v) => toOpts(m.schedules.filter((s) => s.service === v.selection && (s.status !== "cancelled" || s.id === v.scheduleId)), (s) => `${s.departureDate} ${s.departureTime ?? ""} · ${s.seatsLeft} seats left`) },
      { key: "checkIn", label: "Check-in / start", type: "date", required: true },
      { key: "checkOut", label: "Check-out / end", type: "date", required: true },
      { key: "guests", label: "Guests", type: "number", min: 1, max: r ? 500 : 20, required: true },
      { key: "status", label: "Status", type: "select", required: true, options: ["pending", "confirmed", "completed", "cancelled"] },
      { key: "roomId", label: "Room", type: "select", show: (v) => roomsFor(v.selection).length > 0, options: (v) => toOpts(roomsFor(v.selection), (x) => `${x.name}${x.status !== "active" ? ` (${x.status})` : ""}`) },
      { key: "guideId", label: "Guide", type: "select", options: toOpts(m.guides) },
      { key: "vehicleId", label: "Vehicle", type: "select", options: toOpts(m.vehicles) },
      { key: "message", label: "Special requests", type: "textarea" },
      { section: "Guests", ...(r ? { key: "name", label: "Customer name", required: true } : { key: "pickCustomer", label: "Existing customer", type: "select" as const, wide: true, placeholder: "New / walk-in customer", options: toOpts(m.customers, (c) => `${c.name} · ${c.email}`) }) },
      ...(r ? [] : [{ key: "name", label: "Customer name", required: true }]),
      { key: "email", label: "Email", type: "email", required: true },
      { key: "phone", label: "Phone", type: "tel" },
      { key: "nationality", label: "Nationality" },
      { key: "participants", label: "Participants", type: "rows", addLabel: "Add participant", fields: [{ key: "name", label: "Name" }, { key: "type", label: "Type", type: "select", options: ["adult", "child"] }, { key: "age", label: "Age", type: "number", min: 0 }, { key: "idNumber", label: "ID / passport" }, { key: "phone", label: "Phone" }, { key: "note", label: "Notes" }] },
      { section: "Price", key: "customTotal", label: "Custom total", type: "money", hint: r ? "Leave empty to keep the current price, or to recalculate it when booking details change." : "Leave empty to use the calculated price." },
      { key: "discount", label: "Discount", type: "money" },
      { key: "couponBox", label: "Coupon", type: "custom", render: (v, set) => <CouponBox v={v} set={set} rec={r} /> },
      { key: "quote", label: "Calculated price", type: "custom", render: (v, set) => {
        const gross = grossFor(ws, v, r);
        const calc = quote(ws, v);
        return <p className="text-sm"><b className="text-lg">{ws.money(Math.max(0, gross - num(v.discount)))}</b> <span className="text-muted">after discount</span>
          {keepsPrice(v, r) && calc > 0 && round2(calc) !== round2(gross) ? <button type="button" className="ml-2 text-brand underline" onClick={() => set({ keepPrice: false, customTotal: "" })}>Use calculated price ({ws.money(Math.max(0, calc - num(v.discount)))})</button> : null}</p>;
      } },
    ],
    save: async (v, r) => {
      if (v.checkOut <= v.checkIn) throw new Error("End date must be after the start date");
      const room = m.roomById.get(v.roomId);
      const moved = !r || r.roomId !== (v.roomId ?? "") || r.checkIn !== v.checkIn || r.checkOut !== v.checkOut;
      if (room && moved) {
        if (room.status !== "active") throw new Error(`${room.name} is ${room.status}`);
        if (roomBlocked(room, v.checkIn, v.checkOut)) throw new Error(`${room.name} is blocked on these dates`);
        const used = m.bookings.filter((b) => b.id !== r?.id && b.roomId === room.id && b.status === "confirmed" && b.checkIn < v.checkOut && b.checkOut > v.checkIn).length;
        const held = v.checkIn <= m.now && v.checkOut > m.now ? num(room.heldUnits) : 0;
        if (used >= room.inventoryCount - held) throw new Error(`${room.name} is fully booked on these dates`);
      }
      const sel = String(v.selection || "");
      const tour = sel.startsWith("tour:") ? sel : list<string>(m.services.get(sel)?.items).find((i) => i.startsWith("tour:"));
      // Tour bookings without a chosen schedule still take seats on that day's departure.
      const sched = v.scheduleId ? m.schedules.find((s) => s.id === v.scheduleId)
        : tour ? m.schedules.find((s) => s.core && s.service === tour && s.departureDate === v.checkIn && s.status !== "cancelled") : undefined;
      const closed = r ? r.status === "cancelled" || r.status === "completed" : v.status === "cancelled";
      if (sched && !closed) {
        const onIt = !!r && list(sched.bookingIds).includes(r.id);
        const extra = num(v.guests) - (onIt ? num(r!.guests) : 0);
        if (extra > 0 && extra > sched.seatsLeft) throw new Error(`Only ${sched.seatsLeft} seats left on this schedule`);
      }
      const svc = m.services.get(v.selection);
      const calc = quote(ws, v);
      const base = estimateFor(svc, v.checkIn, v.checkOut, num(v.guests, 1));
      const total = num(v.customTotal) || (calc !== base ? calc : "");
      const price = keepsPrice(v, r) ? {} : { total, autoTotal: !num(v.customTotal) && !!total };
      const coupon = str(v.appliedCoupon) && str(v.appliedCoupon) === str(v.coupon) && str(v.coupon) !== str(r?.coupon) ? str(v.coupon) : "";
      const core = { name: str(v.name), email: str(v.email), phone: orNull(v.phone), selection: orNull(v.selection), checkIn: v.checkIn, checkOut: v.checkOut, guests: int(v.guests, 1), message: orNull(v.message) };
      const assign = { roomId: orNull(v.roomId), guideId: orNull(v.guideId), vehicleId: orNull(v.vehicleId) };
      let id = r?.id;
      let couponFailed = false;
      if (id) {
        await call(`/bookings/${id}`, "PATCH", { ...core, selection: v.selection || "", phone: v.phone || "", message: v.message || "", discountUsd: int(v.discount), ...(coupon ? { couponCode: coupon } : {}) });
        if ((r!.roomId || null) !== assign.roomId || (r!.guideId || null) !== assign.guideId || (r!.vehicleId || null) !== assign.vehicleId || r!.selection !== (v.selection || "")) await updateBookingAssignment(id, assign);
      } else {
        id = (await createAdminBooking({ ...core, ...assign, interest: String(v.selection).split(":")[0] })).id;
        if (coupon) {
          try { await call(`/bookings/${id}`, "PATCH", { discountUsd: int(v.discount), couponCode: coupon }); }
          // Clearing the discount tells the caller the full price is owed.
          catch (e) { couponFailed = true; v.discount = 0; ws.toast(`Booking saved, but the coupon was not applied: ${errText(e)}`, "error"); }
        } else if (int(v.discount)) await call(`/bookings/${id}`, "PATCH", { discountUsd: int(v.discount) });
      }
      await api.patch("bookings", id, { ...pick(v, ["scheduleId", "nationality", "participants", "coupon"]), ...(couponFailed ? { coupon: "" } : {}), ...price });
      if (v.status !== (r?.status ?? "pending")) {
        try { await setStatus(id, v.status); } catch (e) { await ws.reload(); if (r) throw e; ws.toast(`Booking saved as pending: ${errText(e)}`, "error"); }
      }
      return id;
    },
    remove: (r) => deleteBooking(r.id),
    actions: [
      act("Confirm", "confirmed", ["pending"], { tone: "primary" }),
      act("Complete", "completed", ["confirmed"], { tone: "primary" }),
      act("Reject", "cancelled", ["pending"], { tone: "danger", confirm: "Reject this booking request?" }),
      act("Reopen", "pending", ["cancelled", "completed"], { bulk: false, ok: "Booking reopened" }),
      { label: "Cancel booking", dialog: true, tone: "danger", show: (r) => r.status === "confirmed", run: (r) => prompt(ws, "Cancel booking", [
        { key: "reason", label: "Reason", type: "textarea", required: true },
        ...(r.paid > r.refunded ? [{ key: "refund", label: "Refund amount", type: "money" as const, hint: paidByStripe(r) ? `A refund request is sent to finance. ${STRIPE_REFUND_NOTE}` : "A refund request is sent to finance." }] : []),
        { key: "notify", label: "Notify the customer", type: "check" },
      ], { refund: round2(r.paid - r.refunded), notify: true }, async (v) => {
        if (num(v.refund) > 0) await call(`/bookings/${r.id}/refund-request`, "POST", { amount: v.refund, reason: v.reason });
        await setStatus(r.id, "cancelled");
        await api.create("cancellations", { bookingId: r.id, reason: v.reason, status: "approved" });
        if (v.notify) await api.send({ bookingId: r.id, kind: "cancellation" });
      }, { submit: "Cancel booking", ok: "Booking cancelled" }) },
      { label: "Notify", dialog: true, run: (r) => composeFor(ws, r, r.status === "cancelled" ? "cancellation" : "confirmation") },
      { label: "Invoice", dialog: true, run: (r) => ws.run(() => issueInvoice(ws, r), "Invoice downloaded") },
      { label: "Confirmation PDF", always: true, dialog: true, run: (r) => bookingDoc(ws, r, "Booking confirmation") },
      { label: "Request refund", dialog: true, show: (r) => r.paid > r.refunded, run: (r) => refundRequest(ws, r) },
      { label: "Deposit, chat & share", always: true, dialog: true, run: (r) => ws.openLegacy(r.id) },
    ],
    detail: (r) => {
      const refunds = m.refunds.filter((x) => x.bookingId === r.id);
      return (
        <>
          <Card>
            <div className="mb-4 flex items-center gap-4">
              <Img src={r.image} className="h-20 w-28 shrink-0 rounded-lg" />
              <div><div className="text-xs font-semibold text-muted uppercase">{r.type === "homestay" ? "Homestay booking" : "Trip booking"}</div><div className="text-lg font-bold">{r.service}</div><div className="text-sm text-muted">{r.destination} {r.provider ? `· ${r.provider}` : ""}</div></div>
            </div>
            <Facts items={[
              ["Start", fmtDate(r.checkIn)], ["End", fmtDate(r.checkOut)], ["Guests", r.guests],
              ["Customer", r.customerId ? <button key="c" className="text-brand underline" onClick={() => ws.go({ module: "customers", id: r.customerId })}>{r.name}</button> : r.name],
              ["Email", r.email], ["Phone", r.phone],
              ["Room", m.roomById.get(r.roomId)?.name], ["Guide", m.guides.find((g) => g.id === r.guideId)?.name], ["Vehicle", m.vehicles.find((v) => v.id === r.vehicleId)?.name],
              ["Booked on", fmtDate(r.date)], ["Booking ID", r.id], ["Stage", label(r.rawStatus)],
            ]} />
            {r.message ? <p className="mt-4 rounded-lg bg-canvas p-3 text-sm whitespace-pre-line">{r.message}</p> : null}
          </Card>
          {list(r.participants).length ? <Card title="Participants"><MiniTable head={["Name", "Type", "Age", "ID", "Phone"]} rows={list<Doc>(r.participants).map((p, i) => ({ id: String(i), cells: [p.name, label(p.type), p.age, p.idNumber, p.phone] }))} /></Card> : null}
          <Card title="Price"><Facts items={[["Subtotal", ws.money(r.gross)], [r.coupon ? `Discount (${r.coupon})` : "Discount", ws.money(r.discount)], ["Total", <b key="t">{ws.money(r.total)}</b>], ["Paid", ws.money(r.paid)], ["Refunded", ws.money(r.refunded)], ["Balance due", <b key="b">{ws.money(r.balance)}</b>]]} /></Card>
          <PaymentsCard rows={m.payments.filter((p) => p.bookingId === r.id)} action={<div className="flex gap-2">
            {r.balance > 0 && ws.can("bookings") ? <button className="ws-btn ws-btn-sm" onClick={() => composeFor(ws, r, "payment")}>Send reminder</button> : null}
            {ws.can("finance") ? <button className="ws-btn ws-btn-sm" onClick={() => openForm(ws, paymentsRes(ws), null, { bookingId: r.id, amount: r.balance, kind: r.paid ? "balance" : "full" })}>Record payment</button> : null}
          </div>} />
          {refunds.length ? <Card title="Refunds"><MiniTable head={["Date", "Reason", "Amount", "Status"]} rows={refunds.map((x) => ({ id: x.id, cells: [fmtDate(x.date), x.reason, ws.money(x.amount), <Badge key="s" value={x.status} />] }))} /></Card> : null}
          <MessagesCard rows={m.messages.filter((x) => x.bookingId === r.id)} action={ws.can("bookings") ? <button className="ws-btn ws-btn-sm" onClick={() => composeFor(ws, r, "reminder")}>Send reminder</button> : null} />
          <NotesCard collection="bookings" id={r.id} module="bookings" />
          <HistoryCard ids={[r.id]} extra={[{ at: r.createdAt, text: "Booking created" }]} />
        </>
      );
    },
  };
}

export function cancellationsRes(ws: Ws): Resource {
  const { m } = ws;
  return {
    name: "Cancellation request", module: "bookings", rows: m.cancellations, title: (r) => `Cancellation · ${r.customer}`,
    statuses: ["pending", "approved", "rejected"],
    empty: "No cancellation requests",
    cols: [
      { key: "date", label: "Requested", type: "date" }, { key: "customer", label: "Customer", sub: (r) => r.service },
      { key: "reason", label: "Reason" }, { key: "requestedBy", label: "Requested by", get: (r) => label(r.requestedBy || "admin") }, { key: "status", label: "Status", type: "status" },
    ],
    defaults: { status: "pending", requestedBy: "customer" },
    fields: [
      { key: "bookingId", label: "Booking", type: "select", required: true, wide: true, options: bookingOpts(m, (b) => b.status === "pending" || b.status === "confirmed") },
      { key: "requestedBy", label: "Requested by", type: "select", options: ["customer", "provider", "admin"] },
      { key: "reason", label: "Reason", type: "textarea", required: true },
    ],
    ...stored("cancellations"),
    canEdit: (r) => r.status === "pending",
    actions: [
      { label: "Approve", tone: "primary", show: (r) => r.status === "pending", confirm: "Approve and cancel this booking?", ok: "Booking cancelled", run: async (r) => { await setStatus(r.bookingId, "cancelled"); await api.patch("cancellations", r.id, { status: "approved" }); } },
      { label: "Decline", tone: "danger", show: (r) => r.status === "pending", run: (r) => api.patch("cancellations", r.id, { status: "rejected" }) },
      { label: "Request refund", dialog: true, show: (r) => { const b = m.bookingById.get(r.bookingId); return !!b && b.paid > b.refunded; }, run: (r) => refundRequest(ws, m.bookingById.get(r.bookingId)!) },
      { label: "Open booking", always: true, dialog: true, run: (r) => ws.go({ module: "bookings", id: r.bookingId }) },
    ],
  };
}

export function BookingsPage() {
  const ws = useWs();
  const b = ws.m.bookings;
  const n = (s: string) => b.filter((x) => x.status === s).length;
  return (
    <ModulePage title="Booking Management" subtitle="All homestay, room, and trip reservations in one place."
      top={<Stats>
        <Stat icon={ClipboardList} label="All bookings" value={b.length} />
        <Stat icon={Clock} tone="gold" label="Pending" value={n("pending")} />
        <Stat icon={CalendarCheck} tone="blue" label="Confirmed" value={n("confirmed")} />
        <Stat icon={CheckCircle2} tone="violet" label="Completed" value={n("completed")} />
      </Stats>}
      tabs={[
        { id: "all", label: "All bookings", render: () => <ResourceView res={bookingsRes(ws)} /> },
        { id: "homestay", label: "Homestay bookings", render: () => <ResourceView res={bookingsRes(ws, "homestay")} nav={false} /> },
        { id: "trip", label: "Trip bookings", render: () => <ResourceView res={bookingsRes(ws, "trip")} nav={false} /> },
        { id: "cancellations", label: "Cancellations", count: ws.m.cancellations.filter((c) => c.status === "pending").length, render: () => <ResourceView res={cancellationsRes(ws)} /> },
      ]} />
  );
}
