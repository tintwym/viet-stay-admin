"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { CalendarDayPanel } from "@/components/calendar-day-panel";
import { CatalogEditor } from "@/components/catalog-editor";
import { AlertsPanel } from "@/components/alerts-panel";
import { CreditsPanel } from "@/components/credits-panel";
import { MmqrPanel } from "@/components/mmqr-panel";
import { StripePanel } from "@/components/stripe-panel";
import { ExpensesPanel } from "@/components/expenses-panel";
import { GuidesPanel } from "@/components/guides-panel";
import { ReviewsModerationPanel } from "@/components/reviews-moderation-panel";
import { RoomsPanel } from "@/components/rooms-panel";
import { PackageEditor } from "@/components/package-editor";
import { SupportTicketsPanel } from "@/components/support-tickets-panel";
import { TourDeparturesPanel } from "@/components/tour-departures-panel";
import { TransportPanel } from "@/components/transport-panel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createAdminUser,
  createCalendarBlock,
  deleteCalendarBlock,
  deleteHomestay,
  deletePackage,
  deleteTour,
  fetchAdminOverview,
  homestaySlugsFromSelection,
  primaryStaySlugFromSelection,
  updateCalendarBlock,
  type AdminOverview,
  type AdminBooking,
  type AdminStayReview,
  type AdminUser,
  type CalendarBlock,
  type Homestay,
  type Tour,
  type TravelPackage,
} from "@/lib/api";
import {
  WEEKDAY_LABELS,
  buildMonthGrid,
  buildNextDays,
  dayInNightRange,
} from "@/lib/calendar";
import { statusOf } from "@/lib/format";
import { adminCopy } from "@/lib/ui-copy";

type CatalogDraft =
  | { kind: "tour"; item: Tour | null }
  | { kind: "homestay"; item: Homestay | null }
  | { kind: "package"; item: TravelPackage | null }
  | null;

type StayCalendarFilter = "all" | string;

const HOMESTAY_OPS_FILTER_ITEMS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];
const HOMESTAY_FEATURED_FILTER_ITEMS = [
  { value: "all", label: "All" },
  { value: "featured", label: "Featured only" },
];
const PACKAGE_INQUIRY_FILTER_ITEMS = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
];
const ADMIN_ROLE_ITEMS = [
  { value: "owner", label: "owner" },
  { value: "ops", label: "ops" },
  { value: "viewer", label: "viewer" },
];

function duplicatePackageSlug(source: string, taken: Set<string>) {
  let candidate = `${source}-copy`;
  let n = 2;
  while (taken.has(candidate)) {
    candidate = `${source}-copy-${n}`;
    n += 1;
  }
  return candidate;
}

export type OpsFocus =
  | "all"
  | "calendar"
  | "reviews"
  | "departures"
  | "schedule"
  | "finance"
  | "guides"
  | "transport"
  | "support"
  | "rooms"
  | "homestays"
  | "packages"
  | "tours"
  | "admins"
  | "promotions";

function FinanceOverviewStrip({ refreshKey }: { refreshKey: string }) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchAdminOverview()
      .then(setOverview)
      .catch((err) => {
        setOverview(null);
        setError(err instanceof Error ? err.message : "Could not load overview");
      });
  }, [refreshKey]);

  return (
    <section className="admin-panel p-4">
      <h2 className="font-[family-name:var(--font-display),serif] text-lg text-[var(--jade-deep)]">
        Finance overview
      </h2>
      {error ? (
        <p className="admin-error-banner mt-2" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <OverviewStat
          label="Deposits paid"
          value={overview != null ? String(overview.depositsPaidCount) : "—"}
        />
        <OverviewStat
          label="Deposit volume"
          value={
            overview != null ? `$${overview.depositsPaidUsd.toLocaleString()}` : "—"
          }
        />
        <OverviewStat
          label="Pending expenses"
          value={
            overview != null ? `$${overview.expensesPendingUsd.toLocaleString()}` : "—"
          }
        />
      </div>
    </section>
  );
}

function OverviewStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 py-2.5">
      <p className="text-[11px] tracking-wide text-[var(--ink-soft)] uppercase">{label}</p>
      <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--ink)]">{value}</p>
    </div>
  );
}

function showOps(focus: OpsFocus, id: Exclude<OpsFocus, "all" | "schedule" | "promotions">) {
  if (focus === "all") return true;
  if (focus === "schedule") return id === "calendar" || id === "departures";
  if (focus === "promotions") return false;
  return focus === id;
}

export function OpsPanel({
  blocks,
  bookings,
  tours,
  stays,
  packages,
  admins,
  stayReviews,
  labels,
  readOnly = false,
  focus = "all",
  onChanged,
  onOpenInquiry,
}: {
  blocks: CalendarBlock[];
  bookings: AdminBooking[];
  tours: Tour[];
  stays: Homestay[];
  packages: TravelPackage[];
  admins: AdminUser[];
  stayReviews: AdminStayReview[];
  labels: Record<string, string>;
  readOnly?: boolean;
  focus?: OpsFocus;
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
  const [financeRefreshKey, setFinanceRefreshKey] = useState(0);

  useEffect(() => {
    if (focus === "finance" || focus === "all") {
      setFinanceRefreshKey((n) => n + 1);
    }
  }, [focus]);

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

  const tourSlugs = useMemo(() => tours.map((tour) => tour.slug), [tours]);
  const staySlugs = useMemo(() => stays.map((stay) => stay.slug), [stays]);
  const packageSlugs = useMemo(() => new Set(packages.map((pkg) => pkg.slug)), [packages]);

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
    setBlockForm((prev) => ({
      ...prev,
      start: iso,
      end: iso,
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
  const [adminForm, setAdminForm] = useState({
    email: "",
    password: "",
    role: "ops",
  });
  const [catalogDraft, setCatalogDraft] = useState<CatalogDraft>(null);
  const [homestayOpsFilter, setHomestayOpsFilter] = useState<"all" | "active" | "inactive">(
    "all",
  );
  const [homestayFeaturedFilter, setHomestayFeaturedFilter] = useState<"all" | "featured">("all");
  const [packageInquiryFilter, setPackageInquiryFilter] = useState<"all" | "open" | "closed">(
    "all",
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filteredStays = useMemo(() => {
    return stays.filter((stay) => {
      const ops = stay.opsStatus === "inactive" ? "inactive" : "active";
      if (homestayOpsFilter !== "all" && ops !== homestayOpsFilter) return false;
      if (homestayFeaturedFilter === "featured" && stay.featured !== true) return false;
      return true;
    });
  }, [stays, homestayOpsFilter, homestayFeaturedFilter]);

  const filteredPackages = useMemo(() => {
    return packages.filter((pkg) => {
      if (packageInquiryFilter === "open") return pkg.inquiryOpen !== false;
      if (packageInquiryFilter === "closed") return pkg.inquiryOpen === false;
      return true;
    });
  }, [packages, packageInquiryFilter]);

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
    if (blockForm.end < blockForm.start) {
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

  async function onAdmin(event: FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    setBusy("admin");
    setError(null);
    try {
      await createAdminUser(adminForm);
      setAdminForm({ email: "", password: "", role: "ops" });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Admin create failed");
    } finally {
      setBusy(null);
    }
  }

  async function removeCatalog(kind: "tour" | "homestay" | "package", slug: string) {
    if (readOnly) return;
    const label = kind === "tour" ? "tour" : kind === "homestay" ? "homestay" : "package";
    if (
      !window.confirm(
        `Delete catalog override for ${label} “${slug}”? Seed entries revert; custom slugs disappear.`,
      )
    ) {
      return;
    }
    setError(null);
    try {
      if (kind === "tour") await deleteTour(slug);
      else if (kind === "homestay") await deleteHomestay(slug);
      else await deletePackage(slug);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  }

  const opsNav = [
    { id: "ops-homestays", label: adminCopy.opsNavHomestays },
    { id: "ops-rooms", label: adminCopy.opsNavRooms },
    { id: "ops-packages", label: adminCopy.opsNavPackages },
    { id: "ops-tours", label: adminCopy.opsNavTours },
    { id: "ops-departures", label: adminCopy.opsNavDepartures },
    { id: "ops-guides", label: adminCopy.opsNavGuides },
    { id: "ops-transport", label: adminCopy.opsNavTransport },
    { id: "ops-calendar", label: adminCopy.opsNavCalendar },
    { id: "ops-reviews", label: adminCopy.opsNavReviews },
    { id: "ops-finance", label: adminCopy.opsNavFinance },
    { id: "ops-support", label: adminCopy.opsNavSupport },
    { id: "ops-alerts", label: adminCopy.opsNavAlerts },
    { id: "ops-admins", label: adminCopy.opsNavAdmins },
  ] as const;

  return (
    <div className="admin-rise space-y-6">
      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      {focus === "all" ? (
        <nav
          className="sticky top-[3.25rem] z-10 -mx-1 flex gap-1 overflow-x-auto rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--mist)_88%,white)] px-2 py-2 backdrop-blur-md"
          aria-label="Catalog and operations sections"
        >
          {opsNav.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--ink-soft)] transition hover:bg-white hover:text-[var(--ink)]"
            >
              {item.label}
            </a>
          ))}
        </nav>
      ) : null}

      {showOps(focus, "calendar") ? (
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
      ) : null}

      {showOps(focus, "reviews") ? (
      <div id="ops-reviews" className="scroll-mt-28">
        <ReviewsModerationPanel
          stays={stays}
          reviews={stayReviews}
          readOnly={readOnly}
          onChanged={onChanged}
        />
      </div>
      ) : null}

      {showOps(focus, "departures") ? (
      <div id="ops-departures" className="scroll-mt-28">
        <TourDeparturesPanel tours={tours} readOnly={readOnly} onChanged={onChanged} />
      </div>
      ) : null}

      {showOps(focus, "finance") ? (
      <div id="ops-finance" className="scroll-mt-28 space-y-5">
        <FinanceOverviewStrip refreshKey={`${financeRefreshKey}:${bookings.filter((item) => item.depositStatus === "paid").length}`} />
        <StripePanel />
        <MmqrPanel bookings={bookings} readOnly={readOnly} onOpenInquiry={onOpenInquiry} />
        <ExpensesPanel readOnly={readOnly} onChanged={onChanged} />
        <CreditsPanel readOnly={readOnly} onChanged={onChanged} />
      </div>
      ) : null}

      {showOps(focus, "guides") ? (
      <div id="ops-guides" className="scroll-mt-28">
        <GuidesPanel readOnly={readOnly} onChanged={onChanged} />
      </div>
      ) : null}

      {showOps(focus, "transport") ? (
      <div id="ops-transport" className="scroll-mt-28">
        <TransportPanel readOnly={readOnly} onChanged={onChanged} />
      </div>
      ) : null}

      {showOps(focus, "support") ? (
      <div id="ops-support" className="scroll-mt-28">
        <SupportTicketsPanel
          readOnly={readOnly}
          onChanged={onChanged}
          onOpenInquiry={onOpenInquiry}
        />
      </div>
      ) : null}

      {showOps(focus, "rooms") ? (
      <div id="ops-rooms" className="scroll-mt-28">
        <RoomsPanel
          stays={stays}
          bookings={bookings}
          packages={packages}
          readOnly={readOnly}
          onChanged={onChanged}
        />
      </div>
      ) : null}

      {showOps(focus, "homestays") ? (
      <section id="ops-homestays" className="admin-panel scroll-mt-28 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
              Homestay Management
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">
              Create, edit, or clear DB overrides for Da Nang stays.
            </p>
          </div>
          <button
            type="button"
            className="admin-btn admin-btn-primary"
            disabled={readOnly}
            onClick={() => setCatalogDraft({ kind: "homestay", item: null })}
          >
            Add stay
          </button>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <div className="flex min-w-[8rem] flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Ops status
            <Select
              items={HOMESTAY_OPS_FILTER_ITEMS}
              value={homestayOpsFilter}
              onValueChange={(value) => {
                if (value == null) return;
                setHomestayOpsFilter(value as "all" | "active" | "inactive");
              }}
            >
              <SelectTrigger size="sm" aria-label="Filter homestays by ops status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HOMESTAY_OPS_FILTER_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-[8rem] flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Featured
            <Select
              items={HOMESTAY_FEATURED_FILTER_ITEMS}
              value={homestayFeaturedFilter}
              onValueChange={(value) => {
                if (value == null) return;
                setHomestayFeaturedFilter(value as "all" | "featured");
              }}
            >
              <SelectTrigger size="sm" aria-label="Filter homestays by featured">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HOMESTAY_FEATURED_FILTER_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="mt-4">
          <CatalogList
            readOnly={readOnly}
            title="Homestays"
            rows={filteredStays.map((stay) => {
              const ops = stay.opsStatus === "inactive" ? "inactive" : "active";
              const featuredLabel = stay.featured === true ? "featured" : "not featured";
              return {
                key: stay.slug,
                label: stay.title.en,
                meta: `${featuredLabel} · ops ${ops} · ${adminCopy.guestsMeta(stay.priceFromUsd, stay.maxGuests)}`,
                onEdit: () => setCatalogDraft({ kind: "homestay", item: stay }),
                onDelete: () => void removeCatalog("homestay", stay.slug),
              };
            })}
          />
        </div>
      </section>
      ) : null}

      {showOps(focus, "packages") ? (
      <section id="ops-packages" className="admin-panel scroll-mt-28 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
              Trip Package Management
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">
              Combo packages — stay + tour bundles guests can inquire about.
            </p>
          </div>
          <button
            type="button"
            className="admin-btn admin-btn-primary"
            disabled={readOnly}
            onClick={() => setCatalogDraft({ kind: "package", item: null })}
          >
            Add package
          </button>
        </div>
        <div className="mt-4">
          <div className="flex min-w-[10rem] flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Inquiry
            <Select
              items={PACKAGE_INQUIRY_FILTER_ITEMS}
              value={packageInquiryFilter}
              onValueChange={(value) => {
                if (value == null) return;
                setPackageInquiryFilter(value as "all" | "open" | "closed");
              }}
            >
              <SelectTrigger size="sm" aria-label="Filter packages by inquiry">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PACKAGE_INQUIRY_FILTER_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="mt-4">
          <CatalogList
            readOnly={readOnly}
            title="Packages"
            rows={filteredPackages.map((pkg) => {
              const inquiryLabel =
                pkg.inquiryOpen === false
                  ? adminCopy.packageInquiryClosed
                  : adminCopy.packageInquiryOpen;
              return {
                key: pkg.slug,
                label: pkg.title.en,
                meta: `${inquiryLabel} · $${pkg.priceFromUsd} · ${pkg.daysHint}d + ${pkg.nightsHint}n`,
                onEdit: () => setCatalogDraft({ kind: "package", item: pkg }),
                onDuplicate: () => {
                  const slug = duplicatePackageSlug(pkg.slug, packageSlugs);
                  setCatalogDraft({
                    kind: "package",
                    item: {
                      ...pkg,
                      slug,
                      title: {
                        en: `${pkg.title.en} (copy)`,
                        my: pkg.title.my,
                      },
                    },
                  });
                },
                onDelete: () => void removeCatalog("package", pkg.slug),
              };
            })}
          />
        </div>
      </section>
      ) : null}

      {showOps(focus, "tours") ? (
      <section id="ops-tours" className="admin-panel scroll-mt-28 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
              Tours
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">
              Guided routes across Vietnam — edit itineraries and pricing overrides.
            </p>
          </div>
          <button
            type="button"
            className="admin-btn admin-btn-primary"
            disabled={readOnly}
            onClick={() => setCatalogDraft({ kind: "tour", item: null })}
          >
            Add tour
          </button>
        </div>
        <div className="mt-4">
          <CatalogList
            readOnly={readOnly}
            title="Tours"
            rows={tours.map((tour) => ({
              key: tour.slug,
              label: tour.title.en,
              meta: `$${tour.priceFromUsd} · ${tour.days}d`,
              onEdit: () => setCatalogDraft({ kind: "tour", item: tour }),
              onDelete: () => void removeCatalog("tour", tour.slug),
            }))}
          />
        </div>
      </section>
      ) : null}

      {showOps(focus, "admins") ? (
      <div id="ops-settings-stack" className="scroll-mt-28 space-y-5">
      <section id="ops-admins" className="admin-panel scroll-mt-28 p-5">
        <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
          System Settings
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-soft)]">
          Admin user accounts, roles, and console access.
        </p>
        <fieldset
          disabled={readOnly}
          title={readOnly ? adminCopy.viewerControlHint : undefined}
          className="mt-4 grid gap-3 border-0 p-0 md:grid-cols-4"
        >
        <form onSubmit={(event) => void onAdmin(event)} className="contents">
          <input
            type="email"
            required
            placeholder="Email"
            className="admin-input"
            value={adminForm.email}
            onChange={(event) => setAdminForm((prev) => ({ ...prev, email: event.target.value }))}
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Password"
            className="admin-input"
            value={adminForm.password}
            onChange={(event) =>
              setAdminForm((prev) => ({ ...prev, password: event.target.value }))
            }
          />
          <Select
            items={ADMIN_ROLE_ITEMS}
            value={adminForm.role}
            onValueChange={(value) => {
              if (value == null) return;
              setAdminForm((prev) => ({ ...prev, role: value }));
            }}
          >
            <SelectTrigger aria-label="Admin role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ADMIN_ROLE_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <button
            type="submit"
            disabled={busy === "admin"}
            className="admin-btn admin-btn-primary"
          >
            Add admin
          </button>
        </form>
        </fieldset>
        <ul className="mt-4 divide-y divide-[var(--line)] text-sm">
          {admins.map((admin) => (
            <li key={admin.id} className="flex justify-between py-2">
              <span>{admin.email}</span>
              <span className="text-[var(--ink-soft)]">{admin.role}</span>
            </li>
          ))}
          {admins.length === 0 ? (
            <li className="py-3 text-[var(--ink-soft)]">
              Bootstrap login via ADMIN_PASSWORD creates an owner account and a normal session token.
            </li>
          ) : null}
        </ul>
      </section>
      <div id="ops-alerts" className="scroll-mt-28">
        <AlertsPanel readOnly={readOnly} onChanged={onChanged} />
      </div>
      </div>
      ) : null}

      {catalogDraft?.kind === "package" ? (
        <PackageEditor
          initial={catalogDraft.item}
          tourSlugs={tourSlugs}
          staySlugs={staySlugs}
          existingSlugs={packages.map((pkg) => pkg.slug)}
          onClose={() => setCatalogDraft(null)}
          onSaved={onChanged}
          onDuplicate={(source) => {
            const slug = duplicatePackageSlug(source.slug, packageSlugs);
            setCatalogDraft({
              kind: "package",
              item: {
                ...source,
                slug,
                title: { en: `${source.title.en} (copy)`, my: source.title.my },
              },
            });
          }}
        />
      ) : null}
      {catalogDraft && catalogDraft.kind !== "package" ? (
        <CatalogEditor
          kind={catalogDraft.kind}
          initial={catalogDraft.item}
          onClose={() => setCatalogDraft(null)}
          onSaved={onChanged}
        />
      ) : null}
    </div>
  );
}

function CatalogList({
  title,
  rows,
  readOnly = false,
}: {
  title: string;
  readOnly?: boolean;
  rows: {
    key: string;
    label: string;
    meta: string;
    onEdit: () => void;
    onDuplicate?: () => void;
    onDelete: () => void;
  }[];
}) {
  return (
    <div>
      <h3 className="admin-meta">{title}</h3>
      <ul className="mt-3 divide-y divide-[var(--line)]">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-[var(--ink)]">{row.label}</p>
              <p className="truncate text-xs text-[var(--ink-soft)]">
                {row.key} · {row.meta}
              </p>
            </div>
            <button
              type="button"
              className="text-xs font-medium text-[var(--jade)]"
              disabled={readOnly}
              onClick={row.onEdit}
            >
              Edit
            </button>
            {row.onDuplicate ? (
              <button
                type="button"
                className="text-xs font-medium text-[var(--ink-soft)] hover:text-[var(--ink)]"
                disabled={readOnly}
                onClick={row.onDuplicate}
              >
                {adminCopy.duplicatePackage}
              </button>
            ) : null}
            <button
              type="button"
              className="text-xs font-medium text-red-700"
              disabled={readOnly}
              onClick={row.onDelete}
            >
              Delete
            </button>
          </li>
        ))}
        {rows.length === 0 ? (
          <li className="py-3 text-sm text-[var(--ink-soft)]">{adminCopy.catalogListEmpty}</li>
        ) : null}
      </ul>
    </div>
  );
}
