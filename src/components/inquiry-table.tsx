"use client";

import { StatusBadge } from "@/components/status-badge";
import {
  formatDateRange,
  formatWhen,
  inquiryActivityHint,
  nightsBetween,
  statusOf,
} from "@/lib/format";
import type { AdminBooking } from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";

export function InquiryTable({
  rows,
  labels,
  selectedId,
  selectedIds,
  onSelect,
  onToggleSelect,
  onToggleSelectAll,
  selectable = false,
}: {
  rows: AdminBooking[];
  labels: Record<string, string>;
  selectedId: string | null;
  selectedIds?: Set<string>;
  onSelect: (id: string) => void;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: (ids: string[], next: boolean) => void;
  selectable?: boolean;
}) {
  const selection = selectedIds ?? new Set<string>();
  const allSelected =
    selectable && rows.length > 0 && rows.every((item) => selection.has(item.id));
  const someSelected = selectable && rows.some((item) => selection.has(item.id));

  if (rows.length === 0) {
    return (
      <div className="admin-panel px-4 py-16 text-center text-sm text-[var(--ink-soft)]">
        {selectable ? adminCopy.inquiriesEmptyFilter : adminCopy.inquiriesEmptyInbox}
      </div>
    );
  }

  return (
    <div className="admin-panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] bg-[var(--mist)]/80 text-[11px] tracking-[0.08em] text-[var(--ink-soft)] uppercase">
            <tr>
              {selectable ? (
                <th className="w-10 px-3 py-3 font-medium">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someSelected && !allSelected;
                    }}
                    onChange={() =>
                      onToggleSelectAll?.(
                        rows.map((item) => item.id),
                        !allSelected,
                      )
                    }
                    aria-label={adminCopy.selectAllRowsAria}
                    className="size-4 rounded border-[var(--line)] accent-[var(--jade)]"
                    onClick={(e) => e.stopPropagation()}
                  />
                </th>
              ) : null}
              <th className="px-4 py-3 font-medium">{adminCopy.inquiryColGuest}</th>
              <th className="px-4 py-3 font-medium">{adminCopy.inquiryColStayTour}</th>
              <th className="px-4 py-3 font-medium">{adminCopy.inquiryColDates}</th>
              <th className="px-4 py-3 font-medium">{adminCopy.inquiryColGuests}</th>
              <th className="px-4 py-3 font-medium">{adminCopy.inquiryColStatus}</th>
              <th className="px-4 py-3 font-medium">{adminCopy.inquiryColActivity}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => {
              const active = item.id === selectedId;
              const checked = selection.has(item.id);
              const nights = nightsBetween(item.checkIn, item.checkOut);
              return (
                <tr
                  key={item.id}
                  onClick={() => onSelect(item.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(item.id);
                    }
                  }}
                  tabIndex={0}
                  className={`cursor-pointer border-b border-[var(--line)] last:border-b-0 transition ${
                    active
                      ? "bg-[color-mix(in_oklab,var(--jade)_8%,white)]"
                      : checked
                        ? "bg-[color-mix(in_oklab,var(--mist)_50%,white)]"
                        : "hover:bg-[var(--mist)]/70"
                  }`}
                >
                  {selectable ? (
                    <td className="px-3 py-3 align-top" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleSelect?.(item.id)}
                        aria-label={`Select ${item.name}`}
                        className="size-4 rounded border-[var(--line)] accent-[var(--jade)]"
                      />
                    </td>
                  ) : null}
                  <td className="relative px-4 py-3 align-top">
                    {active ? (
                      <span
                        className="absolute top-0 bottom-0 left-0 w-0.5 bg-[var(--jade)]"
                        aria-hidden
                      />
                    ) : null}
                    <p className="font-medium text-[var(--ink)]">{item.name}</p>
                    <p className="mt-0.5 max-w-[14rem] truncate text-xs text-[var(--ink-soft)]">
                      {item.email}
                    </p>
                  </td>
                  <td className="px-4 py-3 align-top text-[var(--ink)]">
                    {item.selection ? labels[item.selection] ?? item.selection : item.interest}
                  </td>
                  <td className="px-4 py-3 align-top whitespace-nowrap text-[var(--ink)]">
                    {formatDateRange(item.checkIn, item.checkOut)}
                    <span className="block text-xs text-[var(--ink-soft)]">
                      {nights} night{nights === 1 ? "" : "s"}
                    </span>
                  </td>
                  <td className="px-4 py-3 align-top tabular-nums">{item.guests}</td>
                  <td className="px-4 py-3 align-top">
                    <StatusBadge status={statusOf(item)} />
                  </td>
                  <td className="px-4 py-3 align-top text-xs text-[var(--ink-soft)]">
                    <span className="block font-medium text-[var(--ink)]">
                      {inquiryActivityHint(item)}
                    </span>
                    <span className="mt-0.5 block whitespace-nowrap opacity-80">
                      {formatWhen(item.createdAt)}
                    </span>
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