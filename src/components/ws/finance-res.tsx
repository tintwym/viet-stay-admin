"use client";

import { createAdminExpense, deleteAdminExpense, updateAdminExpense, updateAdminCreditStatus } from "@/lib/api";
import { fmtDate, label, num, round2, sum, type Rec } from "@/lib/ws/core";
import type { Ws } from "./context";
import { opts } from "./form";
import { removeSplit, saveSplit, stored, type Resource } from "./resource";
import { DEFAULT_METHOD, MANUAL_PAYMENTS } from "@/lib/payment-methods";
import { bookingOpts, methodOpts, orNull, paidByStripe, statusAction, str, STRIPE_REFUND_NOTE, toOpts } from "./shared";
import { Badge, Card, Facts } from "./ui";

export const PAYEES = opts([["host", "Host"], ["operator", "Tour operator"], ["guide", "Tour guide"], ["driver", "Driver"]]);

export function paymentsRes(ws: Ws): Resource {
  const { m } = ws;
  return {
    name: "Payment", module: "finance", rows: m.payments, title: (r) => `${ws.money(r.amount)} · ${r.customer || "Payment"}`,
    subtitle: (r) => <><Badge value={r.status} /><span>{r.id}</span></>,
    statuses: ["paid", "pending", "failed", "rejected"],
    filters: [{ key: "method", label: "Method", options: methodOpts(m) }, { key: "kind", label: "Type", options: ["deposit", "balance", "full", "other"] }],
    cols: [
      { key: "date", label: "Date", type: "date" },
      { key: "customer", label: "Customer", sub: (r) => r.service },
      { key: "method", label: "Method", get: (r) => label(r.method) },
      { key: "kind", label: "Type", get: (r) => label(r.kind || "payment") },
      { key: "reference", label: "Reference" },
      { key: "amount", label: "Amount", type: "money" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { method: methodOpts(m)[0], kind: "full", status: "paid", date: m.now },
    derive: (v, p) => {
      const b = p.bookingId ? m.bookingById.get(p.bookingId) : undefined;
      return b && !v.id ? { ...v, amount: b.balance || "", kind: b.paid > 0 ? "balance" : "full" } : v;
    },
    fields: [
      { key: "bookingId", label: "Booking", type: "select", required: true, wide: true, options: bookingOpts(m) },
      { key: "amount", label: "Amount", type: "money", required: true },
      { key: "date", label: "Payment date", type: "date", required: true },
      { key: "method", label: "Method", type: "select", required: true, options: methodOpts(m) },
      { key: "kind", label: "Type", type: "select", required: true, options: m.settings.allowPartial === false ? ["full", "deposit"] : ["deposit", "balance", "full", "other"] },
      { key: "reference", label: "Transaction reference" },
      { key: "status", label: "Status", type: "select", required: true, options: ["paid", "pending", "failed", "rejected"] },
      { key: "documents", label: "Proof of payment", type: "docs" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    ...stored("payments"),
    canEdit: (r) => r.source === "manual", canRemove: (r) => r.source === "manual",
    actions: [
      statusAction("payments", "Verify", "status", "paid", { tone: "primary", ok: "Payment verified", show: (r) => r.source === "manual" && r.status === "pending" }),
      statusAction("payments", "Reject", "status", "rejected", { tone: "danger", ok: "Payment rejected", show: (r) => r.source === "manual" && r.status === "pending" }),
      { label: "Open booking", always: true, dialog: true, show: (r) => !!r.bookingId, run: (r) => ws.go({ module: "bookings", id: r.bookingId }) },
    ],
    detail: (r) => r.verifiedBy || r.source === "deposit" ? <Card><Facts items={[["Source", r.source === "deposit" ? "Online deposit" : "Recorded manually"], ["Verified by", r.verifiedBy], ["Booking", r.bookingRef]]} /></Card> : null,
  };
}

export function refundsRes(ws: Ws): Resource {
  const { m } = ws;
  const manual = (r: Rec, ...s: string[]) => r.source === "manual" && s.includes(r.status);
  const stripe = (r: Rec) => paidByStripe(m.bookingById.get(r.bookingId));
  return {
    name: "Refund", module: "finance", rows: m.refunds, title: (r) => `Refund ${ws.money(r.amount)}`,
    statuses: ["pending", "approved", "completed", "rejected"],
    cols: [
      { key: "date", label: "Requested", type: "date" },
      { key: "customer", label: "Customer", sub: (r) => r.service },
      { key: "reason", label: "Reason" },
      { key: "amount", label: "Amount", type: "money" },
      { key: "refundedOn", label: "Refunded on", type: "date" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { status: "pending", method: DEFAULT_METHOD },
    derive: (v, p) => { const b = p.bookingId && m.bookingById.get(p.bookingId); return b ? { ...v, amount: round2(b.paid - b.refunded) } : v; },
    fields: [
      { key: "bookingId", label: "Booking", type: "select", required: true, wide: true, options: bookingOpts(m, (b) => b.paid > 0) },
      { key: "amount", label: "Amount", type: "money", required: true },
      { key: "method", label: "Refund method", type: "select", options: methodOpts(m) },
      { key: "reason", label: "Reason", type: "textarea", required: true },
      { key: "stripeNote", label: "Stripe payment", type: "custom", wide: true, show: (v) => paidByStripe(m.bookingById.get(v.bookingId)), render: () => <p className="text-sm text-muted">{STRIPE_REFUND_NOTE}</p> },
    ],
    ...stored("refunds"),
    canEdit: (r) => manual(r, "pending"), canRemove: (r) => manual(r, "pending", "rejected"),
    actions: [
      statusAction("refunds", "Approve", "status", "approved", { tone: "primary", show: (r) => manual(r, "pending") }),
      statusAction("refunds", "Reject", "status", "rejected", { tone: "danger", show: (r) => manual(r, "pending", "approved") }),
      statusAction("refunds", "Mark as refunded", "status", "completed", { tone: "primary", show: (r) => manual(r, "approved") && !stripe(r), confirm: "Confirm that this refund has been paid to the customer?" }),
      statusAction("refunds", "Mark as refunded", "status", "completed", { tone: "primary", bulk: false, show: (r) => manual(r, "approved") && stripe(r), confirm: `Confirm that this refund has been paid to the customer? ${STRIPE_REFUND_NOTE}` }),
      { label: "Mark issued", show: (r) => r.source === "credit" && r.status === "pending", run: (r) => updateAdminCreditStatus(r.id, "issued") },
      { label: "Open booking", always: true, dialog: true, run: (r) => ws.go({ module: "bookings", id: r.bookingId }) },
    ],
  };
}

export function payoutsRes(ws: Ws, only?: string): Resource {
  const { m } = ws;
  const payees = (t: string) => t === "guide" ? toOpts(m.guides) : t === "driver" ? toOpts(m.drivers) : toOpts(m.providers.filter((p) => p.type === t || p.type === "both"));
  return {
    name: "Payout", module: only === "guide" ? "guides" : only === "driver" ? "transport" : "finance",
    rows: only ? m.payouts.filter((p) => p.payeeType === only) : m.payouts,
    title: (r) => `${r.payee} · ${ws.money(r.amount)}`,
    statuses: ["pending", "paid", "cancelled"],
    filters: only ? [] : [{ key: "payeeType", label: "Payee", options: PAYEES }],
    cols: [
      { key: "date", label: "Date", type: "date" },
      { key: "payee", label: "Payee", sub: (r) => label(r.payeeType) },
      { key: "description", label: "Description" },
      ...(MANUAL_PAYMENTS ? [{ key: "method", label: "Method", get: (r: Rec) => label(r.method) }] : []),
      { key: "amount", label: "Amount", type: "money" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { payeeType: only ?? "host", status: "pending", method: MANUAL_PAYMENTS ? "bank" : "", date: m.now },
    derive: (v, p) => {
      if (p.payeeType) return { ...v, payeeId: "" };
      const prov = p.payeeId && m.providerById.get(p.payeeId);
      if (prov && prov.owed) return { ...v, amount: prov.owed };
      const g = p.payeeId && m.guides.find((x) => x.id === p.payeeId);
      if (g && g.fee && !v.amount) return { ...v, amount: g.fee };
      return v;
    },
    fields: [
      { key: "payeeType", label: "Payee type", type: "select", required: true, options: PAYEES, disabled: !!only },
      { key: "payeeId", label: "Payee", type: "select", required: true, options: (v) => payees(v.payeeType) },
      { key: "amount", label: "Amount", type: "money", required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "method", label: "Method", type: "select", options: methodOpts(m), show: () => MANUAL_PAYMENTS },
      { key: "status", label: "Status", type: "select", required: true, options: ["pending", "paid", "cancelled"] },
      { key: "scheduleId", label: "Related trip", type: "select", wide: true, options: toOpts(m.schedules, (s) => `${s.name} · ${s.departureDate}`), show: (v) => v.payeeType === "guide" || v.payeeType === "driver" },
      { key: "description", label: "Description", wide: true },
      { key: "reference", label: "Reference" },
    ],
    ...stored("payouts"),
    canRemove: () => ws.can("finance"),
    actions: [statusAction("payouts", "Mark paid", "status", "paid", { tone: "primary", show: (r) => r.status === "pending" })],
  };
}

export function expensesRes(ws: Ws): Resource {
  const { m } = ws;
  const body = (v: any) => ({ category: v.category, amountUsd: round2(num(v.amount)), description: str(v.description), incurredOn: v.date, status: v.status, notes: orNull(v.notes) });
  return {
    name: "Expense", module: "finance", rows: m.expenses, title: (r) => r.description, importable: true,
    statuses: ["pending", "paid", "void"],
    filters: [{ key: "category", label: "Category", options: ["ops", "guide", "transport", "property", "marketing", "other"] }],
    cols: [
      { key: "date", label: "Date", type: "date" },
      { key: "description", label: "Description", sub: (r) => r.service },
      { key: "category", label: "Category", get: (r) => label(r.category) },
      { key: "amount", label: "Amount", type: "money" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { category: "ops", status: "paid", date: m.now },
    fields: [
      { key: "description", label: "Description", required: true, wide: true },
      { key: "category", label: "Category", type: "select", required: true, options: ["ops", "guide", "transport", "property", "marketing", "other"] },
      { key: "amount", label: "Amount", type: "money", required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "status", label: "Status", type: "select", required: true, options: ["pending", "paid", "void"] },
      { key: "bookingId", label: "Related booking", type: "select", wide: true, options: bookingOpts(m), noImport: true },
      { key: "documents", label: "Receipts", type: "docs" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    save: (v, r) => saveSplit("expenses", r, v, ["bookingId", "documents"], () => (r ? updateAdminExpense(r.id, body(v)) : createAdminExpense(body(v)))),
    remove: (r) => removeSplit("expenses", r, () => deleteAdminExpense(r.id)),
    actions: [{ label: "Mark paid", bulk: true, tone: "primary", show: (r) => r.status === "pending", run: (r) => updateAdminExpense(r.id, body({ ...r, status: "paid" })) }],
  };
}

export function adjustmentsRes(ws: Ws): Resource {
  const { m } = ws;
  return {
    name: "Adjustment", module: "finance", rows: m.adjustments, title: (r) => `Adjustment ${ws.money(r.amount)}`,
    statuses: ["pending", "approved", "rejected"],
    cols: [
      { key: "date", label: "Date", type: "date" },
      { key: "customer", label: "Customer", sub: (r) => r.service },
      { key: "reason", label: "Reason" },
      { key: "amount", label: "Amount", type: "money" },
      { key: "approvedBy", label: "Approved by" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { status: "pending", date: m.now },
    fields: [
      { key: "bookingId", label: "Booking", type: "select", required: true, wide: true, options: bookingOpts(m) },
      { key: "amount", label: "Correction amount", type: "money", required: true, hint: "Positive adds to the amount paid; negative reduces it." },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "reason", label: "Reason", type: "textarea", required: true },
    ],
    ...stored("adjustments"),
    canEdit: (r) => r.status === "pending", canRemove: (r) => r.status !== "approved" || ws.owner,
    actions: [
      statusAction("adjustments", "Approve", "status", "approved", { tone: "primary", show: (r) => ws.owner && r.status === "pending" }),
      statusAction("adjustments", "Reject", "status", "rejected", { tone: "danger", show: (r) => r.status === "pending" }),
    ],
  };
}

export function reconcileRes(ws: Ws): Resource {
  const { m } = ws;
  const expected = (v: any) => round2(sum(m.received.filter((p) => p.method === v.method && p.date >= v.from && p.date <= v.to), (p) => p.amount));
  const rows = m.recs("reconciliations").map((r) => {
    const exp = r.paymentKey ? num(r.expected) : expected(r);
    const diff = round2(num(r.actual) - exp);
    return { ...r, expected: exp, diff, status: Math.abs(diff) < 0.5 ? "matched" : "mismatch" } as Rec;
  });
  return {
    name: "Reconciliation", module: "finance", rows, title: (r) => `${label(r.method)} ${fmtDate(r.from)} – ${fmtDate(r.to)}`,
    statuses: ["matched", "mismatch"],
    empty: "Compare recorded payments with a gateway statement",
    cols: [
      { key: "method", label: "Channel", get: (r) => label(r.method) },
      { key: "from", label: "From", type: "date" },
      { key: "to", label: "To", type: "date" },
      { key: "expected", label: "Platform", type: "money" },
      { key: "actual", label: "Statement", type: "money" },
      { key: "diff", label: "Difference", type: "money" },
      { key: "status", label: "Result", type: "status" },
    ],
    defaults: { method: DEFAULT_METHOD, from: m.now.slice(0, 8) + "01", to: m.now },
    fields: [
      { key: "method", label: "Channel", type: "select", required: true, options: methodOpts(m) },
      { key: "actual", label: "Statement total", type: "money", required: true },
      { key: "from", label: "From", type: "date", required: true },
      { key: "to", label: "To", type: "date", required: true },
      { key: "calc", label: "Recorded on platform", type: "custom", render: (v) => <b>{ws.money(expected(v))}</b> },
      { key: "documents", label: "Statement file", type: "docs" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    ...stored("reconciliations"),
    detail: (r) => <Card title="Result"><Facts items={[["Platform", ws.money(r.expected)], ["Statement", ws.money(r.actual)], ["Difference", ws.money(r.diff)]]} /></Card>,
  };
}
