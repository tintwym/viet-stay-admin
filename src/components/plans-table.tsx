"use client";

import { formatWhen } from "@/lib/format";
import { adminCopy } from "@/lib/ui-copy";
import { planSummaryEn, type TripPlanRow } from "@/lib/trip-plan-types";

export type { TripPlanRow } from "@/lib/trip-plan-types";

export function PlansTable({
  rows,
  selectedId,
  onSelect,
}: {
  rows: TripPlanRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (rows.length === 0) {
    return (
      <div className="admin-panel px-4 py-16 text-center text-sm text-[var(--ink-soft)]">
        {adminCopy.plansEmpty}
      </div>
    );
  }

  return (
    <div className="admin-panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] bg-[var(--mist)]/80 text-[11px] tracking-[0.08em] text-[var(--ink-soft)] uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">{adminCopy.plansColSummary}</th>
              <th className="px-4 py-3 font-medium">{adminCopy.plansColSource}</th>
              <th className="px-4 py-3 font-medium">{adminCopy.plansColDays}</th>
              <th className="px-4 py-3 font-medium">{adminCopy.plansColEstimate}</th>
              <th className="px-4 py-3 font-medium">{adminCopy.plansColCreated}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const id = String(row.id ?? index);
              const isSelected = row.id != null && selectedId === row.id;
              return (
                <tr
                  key={id}
                  role="button"
                  tabIndex={0}
                  onClick={() => row.id && onSelect(row.id)}
                  onKeyDown={(event) => {
                    if ((event.key === "Enter" || event.key === " ") && row.id) {
                      event.preventDefault();
                      onSelect(row.id);
                    }
                  }}
                  className={`cursor-pointer border-b border-[var(--line)] last:border-b-0 transition hover:bg-[var(--mist)]/60 ${
                    isSelected ? "bg-[color-mix(in_oklab,var(--jade)_12%,white)]" : ""
                  }`}
                >
                  <td className="px-4 py-3 font-medium text-[var(--ink)]">
                    {planSummaryEn(row)}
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
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}