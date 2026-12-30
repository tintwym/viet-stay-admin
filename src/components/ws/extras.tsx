"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { PlanDrawer } from "@/components/plan-drawer";
import { PlansTable } from "@/components/plans-table";
import { api, call, fmtDate, list, type FileRef, type Rec } from "@/lib/ws/core";
import { useWs, type Nav, type Ws } from "./context";
import { DocList } from "./form";
import { usePlans } from "./reports";
import { ResourceView, type Resource } from "./resource";
import { prompt } from "./shared";
import { Card, PageHeader, Spinner } from "./ui";

type Source = { c: string; kind: string; module: string; tab?: string; rows: Rec[]; name: (r: Rec) => string; attach?: boolean };

function sources({ m, money }: Ws): Source[] {
  const n = (r: Rec) => r.name;
  return [
    { c: "providers", kind: "Provider", module: "homestays", tab: "providers", rows: m.providers, name: n, attach: true },
    { c: "homestays", kind: "Homestay", module: "homestays", rows: m.homestays, name: n, attach: true },
    { c: "guides", kind: "Tour guide", module: "guides", rows: m.guides, name: n, attach: true },
    { c: "vehicles", kind: "Vehicle", module: "transport", rows: m.vehicles, name: n, attach: true },
    { c: "drivers", kind: "Driver", module: "transport", tab: "drivers", rows: m.drivers, name: n, attach: true },
    { c: "customers", kind: "Customer", module: "customers", rows: m.customers, name: n, attach: true },
    { c: "tickets", kind: "Support ticket", module: "support", rows: m.tickets, name: (r) => r.subject, attach: true },
    { c: "payments", kind: "Payment", module: "finance", tab: "payments", rows: m.payments, name: (r) => `${money(r.amount)} · ${r.customer}` },
    { c: "expenses", kind: "Expense", module: "finance", tab: "expenses", rows: m.expenses, name: (r) => r.description },
    { c: "reconciliations", kind: "Reconciliation", module: "finance", tab: "reconcile", rows: m.recs("reconciliations"), name: (r) => `${fmtDate(r.from)} – ${fmtDate(r.to)}` },
  ];
}

export function DocumentsPage() {
  const ws = useWs();
  const src = sources(ws).filter((s) => ws.sees(s.module));
  const rows: Rec[] = src.flatMap((s) => s.rows.flatMap((r) => list<FileRef>(ws.m.ext(s.c, r.id).documents).filter((d: any) => !d.noFile).map((d) => ({
    ...d, kind: s.kind, owner: s.name(r), ownerId: r.id, c: s.c, module: s.module,
    expiry: r.insuranceExpiry || r.licenseExpiry || "", nav: { module: s.module, tab: s.tab, id: r.id } as Nav,
  })))).sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
  const docs = (c: string, id: string) => list<FileRef>(ws.m.ext(c, id).documents);
  const targets = src.filter((s) => s.attach && s.rows.length && ws.can(s.module));
  const find = (c: string) => targets.find((s) => s.c === c);

  const add = () => prompt(ws, "Upload documents", [
    { key: "c", label: "Attach to", type: "select", required: true, options: targets.map((s) => ({ value: s.c, label: s.kind })) },
    { key: "id", label: "Record", type: "select", required: true, options: (v) => (find(v.c)?.rows ?? []).map((r) => ({ value: r.id, label: find(v.c)!.name(r) })) },
    ...targets.map((s) => ({ key: `docs_${s.c}`, label: "Files", type: "docs" as const, required: true, show: (v: any) => v.c === s.c, module: s.module })),
  ], { c: targets[0].c }, (v) => api.patch(v.c, v.id, { documents: [...docs(v.c, v.id), ...v[`docs_${v.c}`]] }), { ok: "Documents uploaded", derive: (n, p) => ("c" in p ? { ...n, id: "" } : n) });

  const res: Resource = {
    name: "Document", module: "dashboard", rows, title: (r) => r.name, fields: [], facts: false, editable: true,
    empty: "No documents yet. Upload licenses, contracts, and verification files here or from a record.",
    filters: [{ key: "kind", label: "Type" }],
    cols: [{ key: "name", label: "File" }, { key: "owner", label: "Belongs to" }, { key: "kind", label: "Type" }, { key: "uploadedAt", label: "Uploaded", type: "date" }, { key: "expiry", label: "Expiry", type: "date" }],
    canRemove: (r) => ws.can(r.module),
    remove: async (r) => {
      await api.patch(r.c, r.ownerId, { documents: docs(r.c, r.ownerId).filter((d) => d.id !== r.id) });
      await call(`/files/${r.id}`, "DELETE").catch(() => null);
    },
    actions: [{ label: "Open record", always: true, dialog: true, run: (r) => ws.go(r.nav) }],
    detail: (r) => <Card title={`${r.kind}: ${r.owner}`}><DocList docs={[r as unknown as FileRef]} /></Card>,
    toolbar: targets.length ? <button className="ws-btn ws-btn-primary" onClick={add}><Plus className="size-4" />Upload</button> : null,
  };
  return (
    <div className="ws-in space-y-5">
      <PageHeader title="Documents" subtitle="Licenses, contracts, and verification files from across the platform." />
      <ResourceView res={res} />
    </div>
  );
}

export function PlansPage() {
  const { m, go } = useWs();
  const plans = usePlans(true);
  const [id, setId] = useState<string | null>(null);
  const plan = plans?.find((p) => p.id === id) ?? null;
  return (
    <div className="ws-in space-y-5">
      <PageHeader title="AI Trip Plans" subtitle="Itineraries guests generated with the AI planner on the website." />
      {plans ? <PlansTable rows={plans} selectedId={id} onSelect={setId} /> : <div className="flex justify-center py-16"><Spinner /></div>}
      <PlanDrawer plan={plan} relatedInquiryIds={plan?.userId ? m.bookings.filter((b) => b.core.userId === plan.userId).map((b) => b.id) : []}
        onClose={() => setId(null)} onOpenGuest={(g) => go({ module: "customers", id: g })} onOpenInquiry={(b) => go({ module: "bookings", id: b })} />
    </div>
  );
}
