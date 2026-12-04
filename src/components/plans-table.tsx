"use client";

import { formatWhen } from "@/lib/format";

export type TripPlanRow = {
  id?: string;
  source?: string;
  estimatedUsd?: number;
  createdAt?: string;
  summary?: { en?: string };
  days?: unknown[];
};

export function PlansTable({ rows }: { rows: TripPlanRow[] }) {
  if (rows.length === 0) {
    return (
      <div className="admin-panel px-4 py-16 text-center text-sm text-[var(--ink-soft)]">
        No AI trip plans yet.
      </div>
    );
  }

  return (
    <div className="admin-panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] bg-[var(--mist)]/80 text-[11px] tracking-[0.08em] text-[var(--ink-soft)] uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Summary</th>
              <th className="px-4 py-3 font-medium">Source</th>
              <th className="px-4 py-3 font-medium">Days</th>
              <th className="px-4 py-3 font-medium">Estimate</th>
              <th className="px-4 py-3 font-medium">Created</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={String(row.id ?? index)}
                className="border-b border-[var(--line)] last:border-b-0 hover:bg-[var(--mist)]/60"
              >
                <td className="px-4 py-3 font-medium text-[var(--ink)]">
                  {row.summary?.en ?? row.id ?? `Plan ${index + 1}`}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      row.source === "gemini"
                        ? "bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]"
                        : "bg-[var(--mist-deep)] text-[var(--ink-soft)]"
                    }`}
                  >
                    {row.source ?? "—"}
                  </span>
                </td>
                <td className="px-4 py-3 tabular-nums">{row.days?.length ?? 0}</td>
                <td className="px-4 py-3 tabular-nums">
                  {row.estimatedUsd != null ? `$${row.estimatedUsd}` : "—"}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-xs text-[var(--ink-soft)]">
                  {row.createdAt ? formatWhen(row.createdAt) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
