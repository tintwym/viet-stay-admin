import { Bell, CalendarDays, ClipboardList, CreditCard, Headset, ShieldCheck, Star, Wallet, XCircle, type LucideIcon } from "lucide-react";
import { addDays, fmtDate } from "@/lib/ws/core";
import type { Nav, Ws } from "./context";

export type Notice = { id: string; icon: LucideIcon; title: string; text: string; at: string; nav: Nav; tone?: string };

export function notices(ws: Pick<Ws, "m" | "money" | "sees">): Notice[] {
  const { m, money, sees } = ws;
  const out: Notice[] = [];
  const recent = addDays(m.now, -14);
  if (sees("bookings")) {
    for (const b of m.bookings) {
      if (b.status === "pending") out.push({ id: "b" + b.id, icon: ClipboardList, title: "New booking request", text: `${b.name} · ${b.service}`, at: b.createdAt, nav: { module: "bookings", id: b.id } });
      else if (b.status === "cancelled" && b.updatedAt >= recent) out.push({ id: "x" + b.id, icon: XCircle, tone: "red", title: "Booking cancelled", text: `${b.name} · ${b.service}`, at: b.updatedAt, nav: { module: "bookings", id: b.id } });
    }
    for (const c of m.cancellations.filter((c) => c.status === "pending")) out.push({ id: c.id, icon: XCircle, tone: "red", title: "Cancellation request", text: `${c.customer} · ${c.service}`, at: c.createdAt, nav: { module: "bookings", tab: "cancellations", id: c.id } });
  }
  if (sees("finance")) {
    for (const p of m.payments) {
      if (p.status === "pending") out.push({ id: p.id, icon: CreditCard, title: "Payment awaiting verification", text: `${money(p.amount)} · ${p.customer}`, at: p.createdAt ?? p.date, nav: { module: "finance", tab: "payments", id: p.id } });
      else if (p.status === "paid" && p.date >= recent) out.push({ id: p.id, icon: Wallet, title: "Payment received", text: `${money(p.amount)} · ${p.customer}`, at: p.updatedAt ?? p.date, nav: { module: "finance", tab: "payments", id: p.id } });
    }
    for (const f of m.refunds.filter((f) => f.status === "pending")) out.push({ id: f.id, icon: CreditCard, tone: "red", title: "Refund request", text: `${money(f.amount)} · ${f.customer}`, at: f.createdAt ?? f.date, nav: { module: "finance", tab: "refunds", id: f.id } });
  }
  for (const a of m.approvals.filter((a) => sees(a.module))) out.push({ id: "a" + a.id, icon: ShieldCheck, title: `${a.kind} awaiting approval`, text: a.name, at: a.date ?? "", nav: { module: "approvals" } });
  if (sees("support")) for (const t of m.tickets.filter((t) => t.status === "open" || (t.escalated && t.status !== "resolved" && t.status !== "closed"))) out.push({ id: t.id, icon: Headset, tone: t.escalated ? "red" : undefined, title: t.escalated ? "Escalated ticket" : "New support ticket", text: t.subject, at: t.updatedAt, nav: { module: "support", id: t.id } });
  if (sees("reviews")) for (const r of m.realReviews.filter((r) => r.status === "pending" || r.status === "reported")) out.push({ id: r.id, icon: Star, title: r.status === "reported" ? "Review reported" : "Review to moderate", text: `${r.customerName} · ${r.target}`, at: r.updatedAt ?? r.core?.createdAt ?? r.date, nav: { module: "reviews", id: r.id } });
  if (sees("schedules")) for (const s of m.schedules.filter((s) => s.conflicts.length && s.departureDate >= m.now)) out.push({ id: "s" + s.id, icon: CalendarDays, tone: "red", title: "Schedule conflict", text: `${s.name} · ${fmtDate(s.departureDate)}`, at: s.updatedAt ?? s.createdAt ?? "", nav: { module: "schedules", id: s.id } });
  if (sees("transport")) for (const v of m.vehicles.filter((v) => v.expiring)) out.push({ id: "v" + v.id + v.insuranceExpiry, icon: Bell, tone: "red", title: "Vehicle insurance expiring", text: `${v.name} · ${fmtDate(v.insuranceExpiry)}`, at: v.updatedAt, nav: { module: "transport", id: v.id } });
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
