"use client";

import { useState } from "react";
import { Banknote, Clock, Percent, PiggyBank, RotateCcw, Wallet } from "lucide-react";
import { CreditsPanel } from "@/components/credits-panel";
import { MmqrPanel } from "@/components/mmqr-panel";
import { StripePanel } from "@/components/stripe-panel";
import { MANUAL_PAYMENTS } from "@/lib/payment-methods";
import { api, label, num, sum, type Rec } from "@/lib/ws/core";
import { buckets } from "@/lib/ws/reports";
import { isLive } from "@/lib/ws/model";
import { useWs, type Ws } from "./context";
import { adjustmentsRes, expensesRes, paymentsRes, payoutsRes, reconcileRes, refundsRes } from "./finance-res";
import { openForm, ResourceView, stored, type Resource } from "./resource";
import { COMMISSION_FIELDS, CURRENCY_FIELDS, PAYMENT_FIELDS, SettingsForm, TAX_FIELDS } from "./settings-form";
import { bookingDoc, bookingOpts, invoiceStale, issueInvoice, ModulePage, prompt, statusAction, taxFor } from "./shared";
import { BarChart, Card, HBars, MiniTable, Segmented, Stat, Stats } from "./ui";

export function invoicesRes(ws: Ws): Resource {
  const { m } = ws;
  return {
    name: "Invoice", module: "finance", rows: m.invoices, title: (r) => r.number,
    statuses: ["issued", "paid", "void"],
    cols: [
      { key: "number", label: "Invoice" }, { key: "date", label: "Date", type: "date" }, { key: "customer", label: "Customer", sub: (r) => r.service },
      { key: "amount", label: "Amount", type: "money" }, { key: "status", label: "Status", type: "status" },
    ],
    defaults: { status: "issued", date: m.now },
    derive: (v, p) => { const b = p.bookingId && m.bookingById.get(p.bookingId); return b ? { ...v, amount: Math.round(taxFor(m, b.total).total * 100) / 100, number: v.number || `INV-${m.now.replace(/-/g, "")}-${b.id.slice(-4).toUpperCase()}` } : v; },
    fields: [
      { key: "bookingId", label: "Booking", type: "select", required: true, wide: true, options: bookingOpts(m) },
      { key: "number", label: "Invoice number", required: true }, { key: "amount", label: "Amount", type: "money", required: true },
      { key: "date", label: "Issue date", type: "date", required: true }, { key: "status", label: "Status", type: "select", required: true, options: ["issued", "paid", "void"] },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    ...stored("invoices"),
    // Invoices created or repriced by hand keep their own amount.
    save: (v, r) => (r ? api.patch("invoices", r.id, num(v.amount) !== r.amount || v.bookingId !== r.bookingId ? { ...v, auto: false } : v) : api.create("invoices", { ...v, auto: false })),
    actions: [
      { label: "Download PDF", always: true, dialog: true, tone: "primary", show: (r) => m.bookingById.has(r.bookingId), run: (r) => {
        const b = m.bookingById.get(r.bookingId)!;
        const replace = r.status !== "void" && invoiceStale(r, b) && (ws.can("finance") || ws.can("bookings"));
        return replace ? ws.run(() => issueInvoice(ws, b), "Invoice reissued with the current total") : bookingDoc(ws, b, "Invoice", r);
      } },
      statusAction("invoices", "Mark paid", "status", "paid", { show: (r) => r.status === "issued" }),
      statusAction("invoices", "Void", "status", "void", { tone: "danger" }),
    ],
  };
}

function Overview() {
  const ws = useWs();
  const { m, money } = ws;
  const [g, setG] = useState("month");
  const live = m.bookings.filter(isLive);
  const gross = sum(live, (b) => b.gross);
  const platform = sum(live, (b) => b.commission);
  const expenses = sum(m.expenses.filter((e) => e.status !== "void"), (e) => e.amount);
  const methods = Array.from(new Set(m.received.map((p) => p.method as string)));
  const due = m.bookings.filter((b) => isLive(b) && b.balance > 0);
  const line = (k: string, v: number, bold?: boolean) => <div className={`flex justify-between py-2 text-sm ${bold ? "border-t border-line font-bold" : ""}`}><span>{k}</span><span className="tabular-nums">{money(v)}</span></div>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <Card className="col-span-2" title="Payments received" action={<Segmented value={g} onChange={setG} options={[["day", "Daily"], ["month", "Monthly"], ["year", "Yearly"]]} />}>
          <BarChart data={buckets(m.received, (p) => p.date, (p) => p.amount, g, m.now)} format={ws.compact} />
        </Card>
        <Card title="Profit summary">
          {line("Gross booking value", gross)}
          {line("Discounts", -sum(live, (b) => b.discount))}
          {line("Refunds", -sum(live, (b) => b.refunded))}
          {line("Provider share", -sum(live, (b) => b.payout))}
          {line("Platform revenue", platform, true)}
          {line("Operating expenses", -expenses)}
          {line("Net profit", platform - expenses, true)}
        </Card>
      </div>
      <div className="grid grid-cols-3 gap-4">
        <Card title="By payment method"><HBars data={methods.map((k) => ({ label: label(k), value: sum(m.received.filter((p) => p.method === k), (p) => p.amount) }))} format={money} /></Card>
        <Card className="col-span-2" title="Outstanding balances">
          <MiniTable head={["Customer", "Service", "Total", "Paid", "Balance", ""]} empty="No outstanding balances" rows={due.slice(0, 10).map((b) => ({ id: b.id, cells: [b.name, b.service, money(b.total), money(b.paid), <b key="b">{money(b.balance)}</b>, ws.can("finance") ? <button key="a" className="ws-btn ws-btn-sm" onClick={() => openForm(ws, paymentsRes(ws), null, { bookingId: b.id, amount: b.balance, kind: b.paid ? "balance" : "full" })}>Record</button> : null] }))} />
        </Card>
      </div>
    </div>
  );
}

export function Commissions() {
  const ws = useWs();
  const { m, money } = ws;
  const rate = (p: Rec) => (p.commission !== undefined && p.commission !== "" && p.commission !== null ? `${p.commission}%` : `${p.type === "operator" ? num(m.settings.commissionOperator, 15) : num(m.settings.commissionHost, 15)}% (default)`);
  return (
    <div className="space-y-4">
      <SettingsForm title="Default commission" fields={COMMISSION_FIELDS} note="Commission applies to listings assigned to a provider. In-house listings keep 100% as platform revenue." />
      <Card title="Provider balances">
        <MiniTable head={["Provider", "Type", "Commission", "Sales", "Earned", "Paid", "Owed", ""]} empty="Add providers in Homestay Management to track commissions and payouts"
          rows={m.providers.map((p) => ({ id: p.id, cells: [p.name, label(p.type), rate(p), money(p.sales), money(p.earned), money(p.paidOut), <b key="o">{money(p.owed)}</b>,
            <div key="a" className="flex gap-2">
              {ws.can("homestays") || ws.can("packages") ? <button className="ws-btn ws-btn-sm" onClick={() => prompt(ws, `Commission for ${p.name}`, [{ key: "commission", label: "Commission %", type: "number", min: 0, max: 100, hint: "Leave empty for the default." }], { commission: p.commission ?? "" }, (v) => api.patch("providers", p.id, v))}>Rate</button> : null}
              {ws.can("finance") ? <button className="ws-btn ws-btn-sm" onClick={() => openForm(ws, payoutsRes(ws), null, { payeeType: p.type === "operator" ? "operator" : "host", payeeId: p.id, amount: p.owed || "" })}>Pay out</button> : null}
            </div>] }))} />
      </Card>
    </div>
  );
}

export function FinancePage() {
  const ws = useWs();
  const { m, money } = ws;
  const live = m.bookings.filter(isLive);
  const platform = sum(live, (b) => b.commission);
  const expenses = sum(m.expenses.filter((e) => e.status !== "void"), (e) => e.amount);
  const pending = (rows: Rec[]) => rows.filter((r) => r.status === "pending").length;
  const ro = !ws.can("finance");
  return (
    <ModulePage title="Payment & Finance" subtitle="Track payments, refunds, commissions, payouts, and expenses."
      top={<Stats cols={3}>
        <Stat icon={Wallet} label="Payments received" value={money(sum(m.received, (p) => p.amount))} hint={`${m.received.length} transactions`} />
        <Stat icon={Clock} tone="gold" label="Outstanding balances" value={money(sum(live, (b) => b.balance))} />
        <Stat icon={Banknote} tone="blue" label="Gross booking value" value={money(sum(live, (b) => b.gross))} />
        <Stat icon={Percent} tone="violet" label="Platform revenue" value={money(platform)} />
        <Stat icon={RotateCcw} tone="red" label="Refunded" value={money(sum(m.refunds.filter((r) => r.status === "completed"), (r) => r.amount))} />
        <Stat icon={PiggyBank} label="Net profit" value={money(platform - expenses)} hint={`After ${money(expenses)} expenses`} />
      </Stats>}
      tabs={[
        { id: "overview", label: "Overview", render: () => <Overview /> },
        { id: "payments", label: "Transactions", count: pending(m.payments), render: () => <ResourceView res={paymentsRes(ws)} /> },
        { id: "refunds", label: "Refunds", count: pending(m.refunds), render: () => <ResourceView res={refundsRes(ws)} /> },
        { id: "payouts", label: "Payouts", count: pending(m.payouts), render: () => <ResourceView res={payoutsRes(ws)} /> },
        { id: "commission", label: "Commission", render: () => <Commissions /> },
        { id: "expenses", label: "Expenses", render: () => <ResourceView res={expensesRes(ws)} /> },
        { id: "invoices", label: "Invoices", render: () => <ResourceView res={invoicesRes(ws)} /> },
        { id: "adjustments", label: "Adjustments", count: pending(m.adjustments), render: () => <ResourceView res={adjustmentsRes(ws)} /> },
        { id: "reconcile", label: "Reconciliation", render: () => <ResourceView res={reconcileRes(ws)} /> },
        ...(MANUAL_PAYMENTS ? [{ id: "mmqr", label: "MMQR", render: () => <MmqrPanel bookings={m.s.bookings} readOnly={ro} onOpenInquiry={ws.openLegacy} /> }] : []),
        { id: "credits", label: "Credits", render: () => <CreditsPanel readOnly={ro} onChanged={() => void ws.reload()} /> },
        { id: "settings", label: "Settings", render: () => (
          <div className="space-y-4">
            <SettingsForm title="Payment gateways & methods" fields={PAYMENT_FIELDS} />
            <StripePanel />
            <SettingsForm title="Currency" fields={CURRENCY_FIELDS} />
            <SettingsForm title="Tax & invoices" fields={TAX_FIELDS} />
          </div>
        ) },
      ]} />
  );
}
