"use client";

import { FormEvent, useMemo, useState } from "react";
import { CalendarDayPanel } from "@/components/calendar-day-panel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createCalendarBlock,
  deleteCalendarBlock,
  homestaySlugsFromSelection,
  primaryStaySlugFromSelection,
  updateCalendarBlock,
  type AdminBooking,
  type CalendarBlock,
  type Homestay,
  type TravelPackage,
} from "@/lib/api";
import {
  WEEKDAY_LABELS,
  buildMonthGrid,
  buildNextDays,
  dayInNightRange,
  isoDateLocal,
} from "@/lib/calendar";
import { statusOf } from "@/lib/format";
import { adminCopy } from "@/lib/ui-copy";

type StayCalendarFilter = "all" | string;

export function OpsPanel({
  blocks,
  bookings,
  stays,
  packages,
  labels,
  readOnly = false,
  onChanged,
  onOpenInquiry,
}: {
  blocks: CalendarBlock[];
  bookings: AdminBooking[];
  stays: Homestay[];
  packages: TravelPackage[];
  labels: Record<string, string>;
  readOnly?: boolean;
  onChanged: () => void;
  onOpenInquiry?: (id: string) => void;
}) {
  const stayOptions = useMemo(() => stays.map((stay) => stay.slug), [stays]);

  const stayTitleBySlug = useMemo(() => {
    const map = new Map<string, string>();
    stays.forEach((stay) => {
      const fromCatalog = stay.title?.en?.trim();
      const fromLabels = labels[`homestay:${stay.slug}`]?.trim();
      map.set(stay.slug, fromCatalog || fromLabels || stay.slug);
    });
    return map;
  }, [stays, labels]);

  const stayLabel = (slug: string | null | undefined) => {
    if (!slug) return "?";
    return stayTitleBySlug.get(slug) ?? labels[`homestay:${slug}`] ?? slug;
  };

  const stayFilterItems = useMemo(
    () => [
      { value: "all", label: "All stays" },
      ...stays.map((stay) => {
        const title = stayTitleBySlug.get(stay.slug) ?? stay.slug;
        return { value: stay.slug, label: `${title} · ${stay.slug}` };
      }),
    ],
    [stays, stayTitleBySlug],
  );
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [stayCalendarFilter, setStayCalendarFilter] = useState<StayCalendarFilter>("all");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const confirmedStays = useMemo(
    () =>
      bookings.filter(
        (item) =>
          statusOf(item) === "confirmed" &&
          homestaySlugsFromSelection(item.selection, packages).length > 0,
      ),
    [bookings, packages],
  );

  const monthDays = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const monthLabel = useMemo(
    () =>
      new Date(viewYear, viewMonth, 1).toLocaleString("en-GB", {
        month: "long",
        year: "numeric",
      }),
    [viewYear, viewMonth],
  );
  const calendarEventsByDay = useMemo(() => {
    const slugFilter =
      stayCalendarFilter === "all" ? null : stayCalendarFilter;
    const map = new Map<
      string,
      { blocks: CalendarBlock[]; bookings: AdminBooking[] }
    >();

    function ensure(iso: string) {
      let bucket = map.get(iso);
      if (!bucket) {
        bucket = { blocks: [], bookings: [] };
        map.set(iso, bucket);
      }
      return bucket;
    }

    const visibleBlocks = blocks.filter(
      (block) => slugFilter == null || block.slug === slugFilter,
    );
    const visibleBookings = confirmedStays.filter((item) => {
      const slugs = homestaySlugsFromSelection(item.selection, packages);
      return slugFilter == null || slugs.includes(slugFilter);
    });

    for (const day of monthDays) {
      for (const block of visibleBlocks) {
        if (dayInNightRange(day.iso, block.start, block.end)) {
          ensure(day.iso).blocks.push(block);
        }
      }
      for (const booking of visibleBookings) {
        if (dayInNightRange(day.iso, booking.checkIn, booking.checkOut)) {
          ensure(day.iso).bookings.push(booking);
        }
      }
    }
    return map;
  }, [blocks, confirmedStays, monthDays, packages, stayCalendarFilter]);

  const next14Days = useMemo(() => buildNextDays(14), []);

  const next14Summaries = useMemo(() => {
    const slugFilter =
      stayCalendarFilter === "all" ? null : stayCalendarFilter;
    const visibleBlocks = blocks.filter(
      (block) => slugFilter == null || block.slug === slugFilter,
    );
    const visibleBookings = confirmedStays.filter((item) => {
      const slugs = homestaySlugsFromSelection(item.selection, packages);
      return slugFilter == null || slugs.includes(slugFilter);
    });
    return next14Days.map((day) => {
      let blockCount = 0;
      let bookingCount = 0;
      for (const block of visibleBlocks) {
        if (dayInNightRange(day.iso, block.start, block.end)) blockCount += 1;
      }
      for (const booking of visibleBookings) {
        if (dayInNightRange(day.iso, booking.checkIn, booking.checkOut)) bookingCount += 1;
      }
      return { ...day, blockCount, bookingCount };
    });
  }, [blocks, confirmedStays, next14Days, packages, stayCalendarFilter]);

  const selectedDayEvents = useMemo(() => {
    if (!selectedDay) return { blocks: [] as CalendarBlock[], bookings: [] as AdminBooking[] };
    return calendarEventsByDay.get(selectedDay) ?? { blocks: [], bookings: [] };
  }, [calendarEventsByDay, selectedDay]);

  const selectedDayLabel = useMemo(() => {
    if (!selectedDay) return "";
    const fromMonth = monthDays.find((day) => day.iso === selectedDay);
    if (fromMonth) {
      return new Date(selectedDay).toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "short",
      });
    }
    return (
      next14Days.find((day) => day.iso === selectedDay)?.label ??
      new Date(selectedDay).toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "short",
      })
    );
  }, [monthDays, next14Days, selectedDay]);

  function shiftMonth(delta: number) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
    setSelectedDay(null);
  }

  function onCalendarDayClick(iso: string) {
    setSelectedDay(iso);
    const nextDay = new Date(`${iso}T00:00:00`);
    nextDay.setDate(nextDay.getDate() + 1);
    setBlockForm((prev) => ({
      ...prev,
      start: iso,
      end: isoDateLocal(nextDay),
      slug:
        stayCalendarFilter === "all"
          ? prev.slug || stayOptions[0] || ""
          : stayCalendarFilter,
    }));
  }
  const [blockForm, setBlockForm] = useState({
    id: null as string | null,
    slug: "",
    start: "",
    end: "",
    reason: "",
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  function resetBlockForm() {
    setBlockForm({
      id: null,
      slug: stayOptions[0] ?? "",
      start: "",
      end: "",
      reason: "",
    });
  }

  async function onBlock(event: FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    const slug = blockForm.slug || stayOptions[0] || "";
    if (!slug) {
      setError("Load stays before adding a calendar block");
      return;
    }
    if (blockForm.end <= blockForm.start) {
      setError(adminCopy.blockRangeInvalid);
      return;
    }
    setBusy("block");
    setError(null);
    try {
      if (blockForm.id) {
        await updateCalendarBlock(blockForm.id, {
          slug,
          start: blockForm.start,
          end: blockForm.end,
          reason: blockForm.reason || undefined,
        });
      } else {
        await createCalendarBlock({
          slug,
          start: blockForm.start,
          end: blockForm.end,
          reason: blockForm.reason || undefined,
        });
      }
      resetBlockForm();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Block failed");
    } finally {
      setBusy(null);
    }
  }

  async function removeBlock(block: CalendarBlock) {
    if (readOnly) return;
    const label = `${stayLabel(block.slug)} (${block.start} → ${block.end})`;
    if (!window.confirm(adminCopy.blockDeleteConfirm(label))) return;
    try {
      await deleteCalendarBlock(block.id);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <div className="admin-rise space-y-6">
      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      <section id="ops-calendar" className="admin-panel scroll-mt-28 p-5">
        <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
          Calendar blocks
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-soft)]">
          Manual unavailable ranges for a stay (on top of confirmed inquiries).
        </p>

        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
        <div className="rounded-xl border border-[var(--line)] bg-white/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="admin-btn admin-btn-ghost h-8 px-2 text-sm"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
              >
                ←
              </button>
              <span className="min-w-[10rem] text-center text-sm font-semibold text-[var(--ink)]">
                {monthLabel}
              </span>
              <button
                type="button"
                className="admin-btn admin-btn-ghost h-8 px-2 text-sm"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
              >
                →
              </button>
            </div>
            <Select
              items={stayFilterItems}
              value={stayCalendarFilter}
              onValueChange={(value) => {
                if (value == null) return;
                setStayCalendarFilter(value as StayCalendarFilter);
                setSelectedDay(null);
              }}
            >
              <SelectTrigger
                size="sm"
                className="w-full max-w-xs"
                aria-label="Filter calendar by stay"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {stayFilterItems.map((item) => (
                  <SelectItem key={item.value} value={item.value} title={item.label}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-[var(--ink-soft)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-sm bg-[color-mix(in_oklab,var(--lantern)_55%,white)]"
                aria-hidden
              />
              Manual block
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-sm bg-[color-mix(in_oklab,var(--jade)_45%,white)]"
                aria-hidden
              />
              Confirmed stay
            </span>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--line)]">
            {WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                className="bg-[color-mix(in_oklab,var(--paper)_92%,white)] px-1 py-1.5 text-center text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-soft)]"
              >
                {label}
              </div>
            ))}
            {monthDays.map((day) => {
              const events = calendarEventsByDay.get(day.iso);
              const blockCount = events?.blocks.length ?? 0;
              const bookingCount = events?.bookings.length ?? 0;
              const titles: string[] = [];
              events?.blocks.forEach((b) => {
                titles.push(
                  `Block ${stayLabel(b.slug)}: ${b.start} → ${b.end}${b.reason ? ` (${b.reason})` : ""}`,
                );
              });
              events?.bookings.forEach((b) => {
                const slug = primaryStaySlugFromSelection(b.selection, packages);
                titles.push(
                  `Confirmed ${stayLabel(slug)}: ${b.name} (${b.checkIn} → ${b.checkOut})`,
                );
              });
              const isSelected = selectedDay === day.iso;
              return (
                <button
                  key={day.iso}
                  type="button"
                  title={titles.length ? titles.join("\n") : undefined}
                  onClick={() => onCalendarDayClick(day.iso)}
                  className={`flex min-h-[4.25rem] flex-col items-stretch bg-white p-1 text-left transition hover:bg-[color-mix(in_oklab,var(--jade)_6%,white)] ${
                    !day.inMonth ? "opacity-45" : ""
                  } ${day.isToday ? "ring-1 ring-inset ring-[var(--jade)]" : ""} ${
                    isSelected ? "bg-[color-mix(in_oklab,var(--jade)_10%,white)]" : ""
                  }`}
                >
                  <span
                    className={`text-xs tabular-nums ${
                      day.isToday ? "font-bold text-[var(--jade-deep)]" : "text-[var(--ink)]"
                    }`}
                  >
                    {day.day}
                  </span>
                  <span className="mt-auto flex flex-col gap-0.5">
                    {blockCount > 0 ? (
                      <span className="truncate rounded px-0.5 text-[9px] leading-tight text-[var(--status-new-fg)] bg-[color-mix(in_oklab,var(--lantern)_22%,white)]">
                        {stayCalendarFilter === "all" && blockCount === 1
                          ? `Block · ${stayLabel(events!.blocks[0]!.slug)}`
                          : `Block${blockCount > 1 ? ` ×${blockCount}` : ""}`}
                      </span>
                    ) : null}
                    {bookingCount > 0 ? (
                      <span className="truncate rounded px-0.5 text-[9px] leading-tight text-[var(--status-confirmed-fg)] bg-[color-mix(in_oklab,var(--jade)_18%,white)]">
                        {stayCalendarFilter === "all" && bookingCount === 1
                          ? `Stay · ${stayLabel(primaryStaySlugFromSelection(events!.bookings[0]!.selection, packages))}`
                          : `Booked${bookingCount > 1 ? ` ×${bookingCount}` : ""}`}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
          {selectedDay ? (
            <p className="mt-2 text-xs text-[var(--ink-soft)]">
              Selected {selectedDay} — open the day panel for details; block form prefilled below.
            </p>
          ) : (
            <p className="mt-2 text-xs text-[var(--ink-soft)]">
              Click a day for blocks and confirmed stays. Nights use check-out as departure (same
              as public availability).
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-white/50 p-4 lg:sticky lg:top-24 lg:self-start">
          <p className="font-medium text-[var(--ink)]">{adminCopy.calendarNext14}</p>
          <p className="mt-1 text-xs text-[var(--ink-soft)]">{adminCopy.calendarNext14Hint}</p>
          <ul className="mt-3 max-h-[22rem] space-y-1 overflow-y-auto overscroll-contain scroll-pb-2 pb-1">
            {next14Summaries.map((day) => {
              const busy = day.blockCount + day.bookingCount;
              return (
                <li key={day.iso}>
                  <button
                    type="button"
                    onClick={() => onCalendarDayClick(day.iso)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-[var(--mist)] ${
                      selectedDay === day.iso
                        ? "bg-[color-mix(in_oklab,var(--jade)_12%,white)]"
                        : ""
                    }`}
                  >
                    <span className="text-[var(--ink)]">{day.label}</span>
                    <span className="shrink-0 text-xs text-[var(--ink-soft)]">
                      {busy === 0
                        ? "—"
                        : [
                            day.blockCount
                              ? adminCopy.calendarBusyBlocks(day.blockCount)
                              : null,
                            day.bookingCount
                              ? adminCopy.calendarBusyStays(day.bookingCount)
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        </div>

        <CalendarDayPanel
          dayIso={selectedDay}
          dayLabel={selectedDayLabel}
          blocks={selectedDayEvents.blocks}
          bookings={selectedDayEvents.bookings}
          labels={labels}
          packages={packages}
          onClose={() => setSelectedDay(null)}
          onSelectBooking={onOpenInquiry}
        />

        <fieldset
          disabled={readOnly}
          title={readOnly ? adminCopy.viewerControlHint : undefined}
          className="mt-4 grid gap-3 border-0 p-0 md:grid-cols-5"
        >
        <form
          onSubmit={(event) => void onBlock(event)}
          className="contents"
        >
          {stayOptions.length === 0 ? (
            <Select
              items={[{ value: "__none__", label: "No stays loaded" }]}
              value="__none__"
              disabled
            >
              <SelectTrigger aria-label="Stay slug">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__" disabled>
                  No stays loaded
                </SelectItem>
              </SelectContent>
            </Select>
          ) : (
            <Select
              required
              items={stayOptions.map((slug) => ({
                value: slug,
                label: `${stayLabel(slug)} · ${slug}`,
              }))}
              value={blockForm.slug || stayOptions[0] || null}
              onValueChange={(value) => {
                if (value == null) return;
                setBlockForm((prev) => ({ ...prev, slug: value }));
              }}
              disabled={readOnly}
            >
              <SelectTrigger aria-label="Stay for calendar block">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {stayOptions.map((slug) => {
                  const title = stayLabel(slug);
                  return (
                    <SelectItem key={slug} value={slug} title={`${title} · ${slug}`}>
                      {title} · {slug}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          )}
          <input
            type="date"
            required
            className="admin-input"
            value={blockForm.start}
            onChange={(event) => setBlockForm((prev) => ({ ...prev, start: event.target.value }))}
          />
          <input
            type="date"
            required
            className="admin-input"
            value={blockForm.end}
            onChange={(event) => setBlockForm((prev) => ({ ...prev, end: event.target.value }))}
          />
          <input
            className="admin-input"
            placeholder="Reason"
            value={blockForm.reason}
            onChange={(event) => setBlockForm((prev) => ({ ...prev, reason: event.target.value }))}
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy === "block"}
              className="admin-btn admin-btn-primary flex-1"
            >
              {blockForm.id ? "Update block" : "Add block"}
            </button>
            {blockForm.id ? (
              <button
                type="button"
                className="admin-btn admin-btn-ghost"
                onClick={resetBlockForm}
              >
                Cancel
              </button>
            ) : null}
          </div>
        </form>
        </fieldset>
        <ul className="mt-4 divide-y divide-[var(--line)]">
          {blocks.map((block) => (
            <li key={block.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span>
                <span className="font-medium text-[var(--ink)]">{stayLabel(block.slug)}</span>
                <span className="text-[var(--ink-soft)]">
                  {" "}
                  · {block.start} → {block.end}
                  {block.reason ? ` · ${block.reason}` : ""}
                </span>
              </span>
              <div className="flex shrink-0 gap-3">
                <button
                  type="button"
                  className="text-xs font-medium text-[var(--jade)]"
                  disabled={readOnly}
                  onClick={() =>
                    setBlockForm({
                      id: block.id,
                      slug: block.slug,
                      start: block.start,
                      end: block.end,
                      reason: block.reason ?? "",
                    })
                  }
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="text-xs font-medium text-red-700"
                  disabled={readOnly}
                  onClick={() => void removeBlock(block)}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
          {blocks.length === 0 ? (
            <li className="py-3 text-sm text-[var(--ink-soft)]">{adminCopy.calendarBlocksEmpty}</li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
