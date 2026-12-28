"use client";

import { useEffect, useState } from "react";
import { fetchStripeAdminStatus, type StripeAdminStatus } from "@/lib/api";

export function StripePanel() {
  const [status, setStatus] = useState<StripeAdminStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchStripeAdminStatus()
      .then(setStatus)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load Stripe status"));
  }, []);

  const rows = status
    ? [
        { label: "Secret key", env: "STRIPE_SECRET_KEY", ok: status.enabled },
        { label: "Publishable key", env: "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", ok: status.publishableKeySet },
        { label: "Webhook secret", env: "STRIPE_WEBHOOK_SECRET", ok: status.webhookSet },
      ]
    : [];

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--ink)]">Stripe card payments</h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            Guests pay deposits by card and save cards on their account.
            {status ? ` Default deposit: $${status.depositAmountUsd}.` : ""}
          </p>
        </div>
        {status ? (
          <span
            className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${
              status.enabled
                ? "bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]"
                : "bg-[var(--mist)] text-[var(--ink-soft)]"
            }`}
          >
            {status.mode === "live" ? "Live" : status.mode === "test" ? "Test mode" : "Not connected"}
          </span>
        ) : null}
      </div>

      {error ? (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      {status ? (
        <>
          <ul className="mt-4 grid gap-2 sm:grid-cols-3">
            {rows.map((row) => (
              <li key={row.env} className="rounded-lg border border-[var(--line)] px-3 py-2">
                <p className="flex items-center justify-between gap-2 text-sm font-medium text-[var(--ink)]">
                  {row.label}
                  <span className={`text-xs ${row.ok ? "text-[var(--jade-deep)]" : "text-[var(--ink-soft)]"}`}>
                    {row.ok ? "Set" : "Missing"}
                  </span>
                </p>
                <p className="mt-0.5 font-mono text-[11px] break-all text-[var(--ink-soft)]">{row.env}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-[var(--ink-soft)]">
            Set these in the backend environment. Point the Stripe webhook to{" "}
            <span className="font-mono">/api/webhooks/stripe</span> with the{" "}
            <span className="font-mono">payment_intent.succeeded</span> and{" "}
            <span className="font-mono">checkout.session.completed</span> events.
          </p>
        </>
      ) : null}
    </section>
  );
}
