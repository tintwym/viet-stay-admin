"use client";

import { FunnelBars } from "@/components/admin-charts";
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

  const steps = [
    {
      key: "inquiries",
      label: adminCopy.funnelInquiries,
      value: stats.inquiries,
      hint: "100%",
    },
    {
      key: "replied",
      label: adminCopy.funnelReplied,
      value: stats.replied + stats.confirmed + stats.closed,
      hint: adminCopy.funnelConversion(stats.repliedRate),
    },
    {
      key: "confirmed",
      label: adminCopy.funnelConfirmed,
      value: stats.confirmed + stats.closed,
      hint: adminCopy.funnelConversion(stats.confirmRate),
    },
    {
      key: "closed",
      label: adminCopy.funnelClosed,
      value: stats.closed,
      hint: adminCopy.funnelConversion(
        stats.inquiries > 0 ? Math.round((stats.closed / stats.inquiries) * 100) : 0,
      ),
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
      <div className="p-5">
        <FunnelBars steps={steps} />
      </div>
    </section>
  );
}
