"use client";

import { useState, type ReactNode } from "react";
import { MANUAL_PAYMENTS } from "@/lib/payment-methods";
import { api, type Doc } from "@/lib/ws/core";
import { useWs } from "./context";
import { Fields, opts, type Field } from "./form";
import { pick } from "./resource";
import { METHODS } from "./shared";
import { Card, Spinner } from "./ui";

export const DEFAULTS: Doc = {
  siteName: "An Việt", currency: "USD", currencies: ["USD", "VND", "MMK"], vndPerUsd: 25500, mmkPerUsd: 4800, languages: ["en", "vi", "my"],
  taxName: "VAT", taxRate: 0, commissionHost: 15, commissionOperator: 15,
  cardPaymentsEnabled: true, allowPartial: true, paymentMethods: METHODS,
  notifyGuestEmail: true, notifyTeamEmail: true, notifyTelegram: true, notifyWebsite: true, reminderDays: 2,
  passwordMinLength: 8, loginAttempts: 10, adminLoginAttempts: 5, guestSessionDays: 30, adminSessionHours: 336, mapProvider: "osm",
};

export const CURRENCY_FIELDS: Field[] = [
  { key: "currency", label: "Main admin currency", type: "select", required: true, options: opts([["VND", "VND — Vietnamese dong"], ["USD", "USD — US dollar"], ["MMK", "MMK — Myanmar kyat"]]) },
  { key: "currencies", label: "Currencies on the website", type: "multi", wide: false, options: opts([["VND", "VND"], ["USD", "USD"], ["MMK", "MMK"]]) },
  { key: "vndPerUsd", label: "VND per 1 USD", type: "number", min: 1 },
  { key: "mmkPerUsd", label: "MMK per 1 USD", type: "number", min: 1 },
];
export const TAX_FIELDS: Field[] = [
  { key: "taxName", label: "Tax name" },
  { key: "taxRate", label: "Tax rate %", type: "number", min: 0, max: 100, hint: "Tax is included in prices." },
  { key: "taxId", label: "Business tax ID" },
  { key: "invoiceFooter", label: "Invoice footer", type: "textarea" },
];
export const COMMISSION_FIELDS: Field[] = [
  { key: "commissionHost", label: "Homestay host commission %", type: "number", min: 0, max: 100 },
  { key: "commissionOperator", label: "Tour operator commission %", type: "number", min: 0, max: 100 },
];
export const PAYMENT_FIELDS: Field[] = [
  { key: "cardPaymentsEnabled", label: "Accept card payments (Stripe)", type: "check" },
  { key: "allowPartial", label: "Allow partial payments", type: "check" },
  ...(MANUAL_PAYMENTS ? [{ key: "paymentMethods", label: "Supported payment methods", type: "multi", options: METHODS } as Field] : []),
  { key: "depositAmount", label: "Default deposit", type: "money", hint: "Charged when a deposit is requested." },
  ...(MANUAL_PAYMENTS ? [{ key: "bankInstructions", label: "Bank transfer instructions shown to guests", type: "textarea" } as Field] : []),
];

export function SettingsForm({ title, fields, note, children }: { title: string; fields: Field[]; note?: string; children?: ReactNode }) {
  const { m, owner, run } = useWs();
  const keys = fields.map((f) => f.key);
  const [v, setV] = useState<Doc>(() => ({ depositAmount: m.s.depositDefault, ...DEFAULTS, ...m.settings }));
  const [busy, setBusy] = useState(false);
  return (
    <Card title={title}>
      {note ? <p className="mb-4 text-sm text-muted">{note}</p> : null}
      <form onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const body = pick(v, keys);
        if (body.depositAmount !== undefined) body.depositAmount = Math.round(Number(body.depositAmount) || 0);
        await run(() => api.patch("settings", "global", body), "Settings saved");
        setBusy(false);
      }}>
        <fieldset disabled={!owner}><Fields fields={fields} values={v} onChange={(p) => setV((x) => ({ ...x, ...p }))} module="settings" prefix="set" /></fieldset>
        {children}
        <div className="mt-5 flex items-center gap-3">
          <button className="ws-btn ws-btn-primary" disabled={!owner || busy}>{busy ? <Spinner /> : null}Save changes</button>
          {!owner ? <span className="text-xs text-muted">Only owners can change these settings.</span> : null}
        </div>
      </form>
    </Card>
  );
}
