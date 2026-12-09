"use client";

import type { TripPlanDayRow } from "@/lib/trip-plan-types";

const PART_CLASS: Record<string, string> = {
  morning: "text-[var(--lagoon)]",
  afternoon: "text-[var(--jade)]",
  evening: "text-[var(--status-new-fg)]",
};

function en(text?: { en?: string; my?: string } | null): string {
  return text?.en?.trim() || text?.my?.trim() || "";
}

export function PlanDayCards({ days }: { days: TripPlanDayRow[] }) {
  if (days.length === 0) {
    return (
      <p className="text-sm text-[var(--ink-soft)]">No itinerary days in this plan.</p>
    );
  }

  return (
    <ol className="space-y-3">
      {days.map((day) => (
        <li
          key={day.day}
          className="rounded-xl border border-[var(--line)] bg-white/90 p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[11px] font-semibold tracking-wide text-[var(--jade)] uppercase">
              Day {day.day}
            </p>
            {(day.suggestedTourSlug || day.suggestedHomestaySlug) && (
              <p className="text-[10px] text-[var(--ink-soft)]">
                {day.suggestedTourSlug ? `Tour · ${day.suggestedTourSlug}` : null}
                {day.suggestedTourSlug && day.suggestedHomestaySlug ? " · " : null}
                {day.suggestedHomestaySlug ? `Stay · ${day.suggestedHomestaySlug}` : null}
              </p>
            )}
          </div>
          {en(day.title) ? (
            <h3 className="mt-1 font-[family-name:var(--font-display),serif] text-lg text-[var(--jade-deep)]">
              {en(day.title)}
            </h3>
          ) : null}
          <ul className="mt-3 space-y-2.5">
            {(day.blocks ?? []).map((block, index) => (
              <li
                key={`${day.day}-${block.part ?? index}-${en(block.title)}`}
                className="border-t border-[var(--line)] pt-2.5 first:border-t-0 first:pt-0"
              >
                <div className="grid gap-1 sm:grid-cols-[5.5rem_1fr]">
                  <span
                    className={`text-[10px] font-semibold tracking-wide uppercase ${
                      PART_CLASS[block.part ?? ""] ?? "text-[var(--ink-soft)]"
                    }`}
                  >
                    {block.part ?? "—"}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-[var(--ink)]">{en(block.title) || "—"}</p>
                    {en(block.detail) ? (
                      <p className="mt-0.5 text-sm leading-relaxed text-[var(--ink-soft)]">
                        {en(block.detail)}
                      </p>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}