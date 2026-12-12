"use client";

import { computeFunnelStats } from "@/lib/funnel-stats";
import { adminCopy } from "@/lib/ui-copy";
import type { AdminBooking } from "@/lib/api";

export function FunnelPanel({
  bookings,
  labels,
}: {
  bookings: AdminBooking[];
  labels: Record<string, string>;
}) {
  const stats = computeFunnelStats(bookings, labels);
  const max = Math.max(stats.inquiries, 1);

  const steps = [
    { key: "inquiries", label: adminCopy.funnelInquiries, value: stats.inquiries, pct: 100 },
    {
      key: "replied",
      label: adminCopy.funnelReplied,
      value: stats.replied + stats.confirmed + stats.closed,
      pct: stats.repliedRate,
    },
    {
      key: "confirmed",
      label: adminCopy.funnelConfirmed,
      value: stats.confirmed + stats.closed,
      pct: stats.confirmRate,
    },
    {
      key: "closed",
      label: adminCopy.funnelClosed,
      value: stats.closed,
      pct: stats.inquiries > 0 ? Math.round((stats.closed / stats.inquiries) * 100) : 0,
    },
  ];

  return (
    <section className="admin-rise-delay admin-panel overflow-hidden">
      <div className="admin-panel-head">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
              {adminCopy.funnelTitle}
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.funnelHint}</p>
          </div>
          <div className="flex flex-wrap gap-4 text-sm text-[var(--ink-soft)]">
            <span>{adminCopy.funnelAvgNights(stats.avgNights)}</span>
            {stats.topSelection ? (
              <span>
                {adminCopy.funnelTopStay(stats.topSelection.label, stats.topSelection.count)}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step) => {
          const barWidth = Math.max(8, Math.round((step.value / max) * 100));
          return (
            <div key={step.key} className="rounded-xl border border-[var(--line)] bg-white/80 px-4 py-3">
              <p className="admin-meta">{step.label}</p>
              <p className="mt-1 font-[family-name:var(--font-display),serif] text-2xl tabular-nums text-[var(--jade-deep)]">
                {step.value}
              </p>
              {step.key !== "inquiries" ? (
                <p className="mt-1 text-xs text-[var(--ink-soft)]">
                  {adminCopy.funnelConversion(step.pct)}
                </p>
              ) : null}
              <div
                className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--mist-deep)]"
                role="presentation"
              >
                <div
                  className="h-full rounded-full bg-[var(--jade)] transition-all"
                  style={{ width: `${barWidth}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}