"use client";

import { ShieldAlert, UserCheck, UserPlus, Users } from "lucide-react";
import { GuestsPanel } from "@/components/guests-panel";
import { adjustGuestPoints } from "@/lib/api";
import { addDays, api, call, fmtDate, label, num } from "@/lib/ws/core";
import { useWs, type Ws } from "./context";
import { pick, ResourceView, type Resource } from "./resource";
import { BookingsCard, DocsCard, GROUPS, HistoryCard, MessagesCard, ModulePage, NotesCard, PaymentsCard, prompt, statusAction, str } from "./shared";
import { Avatar, Badge, Card, Facts, Stat, Stats } from "./ui";

const EXT = ["nationality", "gender", "birthday", "location", "address", "group", "status", "phoneVerified", "identity", "idNumber", "photo", "accessLocked", "suspicious", "suspiciousNote"];

export function customersRes(ws: Ws): Resource {
  const { m } = ws;
  return {
    name: "Customer", module: "customers", rows: m.customers, title: (r) => r.name, importable: true, facts: false,
    subtitle: (r) => <><Badge value={r.status} />{r.suspicious ? <Badge color="red" text="Suspicious" /> : null}{r.accessLocked ? <Badge color="red" text="Access locked" /> : null}<span>{r.email}</span></>,
    statuses: ["active", "inactive", "suspended"],
    filters: [{ key: "group", label: "Group", options: GROUPS }, { key: "nationality", label: "Nationality" }],
    cols: [
      { key: "name", label: "Customer", type: "person", sub: (r) => r.email },
      { key: "phone", label: "Phone" },
      { key: "nationality", label: "Nationality" },
      { key: "createdAt", label: "Registered", type: "date" },
      { key: "bookings", label: "Bookings", type: "number" },
      { key: "spent", label: "Spent", type: "money" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { status: "active", group: "standard", gender: "not_specified", identity: "unverified", invite: !!m.s.integrations.email },
    fields: (r) => [
      { section: "Profile", key: "name", label: "Full name", required: true },
      { key: "email", label: "Email", type: "email", required: true, disabled: !!r && !ws.owner },
      { key: "phone", label: "Phone", type: "tel" },
      { key: "nationality", label: "Nationality", type: "combo", options: ["Vietnamese", "Myanmar", "Korean", "Japanese", "Chinese", "American", "Australian", "British", "French", "German"] },
      { key: "gender", label: "Gender", type: "select", required: true, options: ["not_specified", "male", "female", "other"] },
      { key: "birthday", label: "Date of birth", type: "date" },
      { key: "location", label: "Province / Country" },
      { key: "group", label: "Customer group", type: "select", required: true, options: GROUPS },
      { key: "address", label: "Address", type: "textarea", max: 2 },
      { key: "photo", label: "Photo", type: "image", wide: true },
      ...(r ? [] : [{ key: "invite", label: "Email a link to set a password", type: "check" as const, wide: true, noImport: true, disabled: !m.s.integrations.email, hint: m.s.integrations.email ? undefined : "Email is not configured on the server." }]),
      { section: "Verification", key: "emailVerified", label: "Email verified", type: "check" },
      { key: "phoneVerified", label: "Phone verified", type: "check" },
      { key: "identity", label: "Identity verification", type: "select", required: true, options: ["unverified", "pending", "verified", "rejected"] },
      { key: "idNumber", label: "ID / passport number" },
      { section: "Account security", key: "status", label: "Account status", type: "select", required: true, options: ["active", "inactive", "suspended"], hint: "Inactive and suspended customers cannot sign in." },
      { key: "accessLocked", label: "Lock account access", type: "check" },
      { key: "suspicious", label: "Flag suspicious activity", type: "check", wide: true },
      { key: "suspiciousNote", label: "Suspicious activity details", type: "textarea", show: (v) => !!v.suspicious },
    ],
    save: async (v, r) => {
      const core = { name: str(v.name), email: str(v.email), phone: str(v.phone) };
      let id = r?.id;
      if (id) await call(`/customers/${id}`, "PATCH", { ...core, emailVerified: !!v.emailVerified });
      else {
        id = (await call("/customers", "POST", { ...core, invite: !!v.invite })).id as string;
        if (v.emailVerified) await call(`/customers/${id}`, "PATCH", { emailVerified: true });
      }
      await api.patch("customers", id, pick(v, EXT));
    },
    actions: [
      { label: "Send message", tone: "primary", dialog: true, run: (r) => ws.compose({ customerId: r.id, email: r.email, to: r.name }) },
      statusAction("customers", "Reactivate", "status", "active", { ok: "Account reactivated" }),
      statusAction("customers", "Deactivate", "status", "inactive", { ok: "Account deactivated" }),
      statusAction("customers", "Suspend", "status", "suspended", { tone: "danger", ok: "Account suspended", confirm: "Suspend this account? The customer will be signed out." }),
      { label: "Verify email", bulk: true, show: (r) => !r.emailVerified, run: (r) => call(`/customers/${r.id}`, "PATCH", { emailVerified: true }), ok: "Email verified" },
      { label: "Sign out everywhere", run: (r) => call(`/customers/${r.id}/sign-out`, "POST"), ok: "All sessions ended" },
      { label: "Send password reset", run: (r) => call(`/customers/${r.id}/reset-password`, "POST"), ok: "Reset link sent" },
      { label: "Adjust points", dialog: true, show: () => ws.owner, run: (r) => prompt(ws, "Adjust loyalty points", [{ key: "delta", label: "Points (+/-)", type: "number", required: true }, { key: "reason", label: "Reason" }], {}, (v) => adjustGuestPoints(r.id, Math.round(num(v.delta)), v.reason)) },
    ],
    detail: (r) => {
      const yes = (b: boolean) => <Badge value={b ? "verified" : "unverified"} />;
      return (
        <>
          {r.suspicious ? <div className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><ShieldAlert className="size-5 shrink-0" /><div><b>Suspicious activity reported</b><p>{r.suspiciousNote || "No details recorded."}</p></div></div> : null}
          <Card title="Profile">
            <div className="mb-4 flex items-center gap-4"><Avatar name={r.name} src={r.photo} size={56} /><div><b>{r.name}</b><p className="text-sm text-muted">{label(r.group)} · {r.pointsBalance} points · joined {fmtDate(r.createdAt)}</p></div></div>
            <Facts items={[["Email", r.email], ["Phone", r.phone], ["Nationality", r.nationality], ["Gender", label(r.gender)], ["Date of birth", fmtDate(r.birthday)], ["Province / Country", r.location], ["Address", r.address], ["Total spent", ws.money(r.spent)], ["Customer ID", r.id]]} />
          </Card>
          <Card title="Verification"><Facts items={[["Email", yes(r.emailVerified)], ["Phone", yes(!!r.phoneVerified)], ["Identity", <Badge key="i" value={r.identity} />]]} /></Card>
          <BookingsCard rows={m.bookings.filter((b) => b.customerId === r.id)} />
          <PaymentsCard title="Payment history" rows={m.payments.filter((p) => p.customerId === r.id)} />
          <MessagesCard rows={m.messages.filter((x) => x.customerId === r.id)} />
          <NotesCard collection="customers" id={r.id} module="customers" />
          <DocsCard collection="customers" id={r.id} module="customers" title="Verification documents" />
          <HistoryCard ids={[r.id]} extra={[{ at: r.createdAt, text: "Account created" }]} />
        </>
      );
    },
  };
}

export function CustomersPage() {
  const ws = useWs();
  const { m } = ws;
  const c = m.customers;
  return (
    <ModulePage title="Customer Management" subtitle="Manage everyone who registers and books on the website."
      top={<Stats>
        <Stat icon={Users} label="Total customers" value={c.length} />
        <Stat icon={UserPlus} tone="blue" label="New in 30 days" value={c.filter((x) => x.createdAt >= addDays(m.now, -30)).length} />
        <Stat icon={UserCheck} tone="gold" label="Active" value={c.filter((x) => x.status === "active").length} />
        <Stat icon={ShieldAlert} tone="red" label="Suspended or flagged" value={c.filter((x) => x.status === "suspended" || x.suspicious).length} />
      </Stats>}
      tabs={[
        { id: "all", label: "Customers", render: () => <ResourceView res={customersRes(ws)} /> },
        { id: "loyalty", label: "Loyalty & redemptions", count: m.s.redemptions.filter((r) => r.status === "pending").length, render: () => (
          <GuestsPanel guests={m.s.customers} bookings={m.s.bookings} redemptions={m.s.redemptions} readOnly={!ws.can("customers")} onChanged={() => void ws.reload()}
            onOpenInquiriesForEmail={(q) => ws.go({ module: "bookings", q })} onOpenInquiry={(id) => ws.go({ module: "bookings", id })} />
        ) },
      ]} />
  );
}
