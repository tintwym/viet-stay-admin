"use client";

import { FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Loader2, Search } from "lucide-react";
import { DashboardShell, type DashboardSection } from "@/components/dashboard-shell";
import { DashboardOverview } from "@/components/dashboard-overview";
import { GuestsPanel } from "@/components/guests-panel";
import { CreateInquiryForm } from "@/components/create-inquiry-form";
import { InquiryDrawer } from "@/components/inquiry-drawer";
import { PlanDrawer } from "@/components/plan-drawer";
import { AuditLogPanel } from "@/components/audit-log-panel";
import { AnalyticsPanel } from "@/components/analytics-panel";
import { NotifyChannelsPanel } from "@/components/notify-channels-panel";
import { ReportsExportsPanel } from "@/components/reports-exports-panel";
import { FunnelPanel } from "@/components/funnel-panel";
import { InquiryTable } from "@/components/inquiry-table";
import { KpiGrid } from "@/components/kpi-grid";
import { LoginScreen } from "@/components/login-screen";
import { OpsPanel } from "@/components/ops-panel";
import { PromosPanel } from "@/components/promos-panel";
import { PlansTable, type TripPlanRow } from "@/components/plans-table";
import { statusOf } from "@/lib/format";
import {
  adminCopy,
  dashboardKpiItems,
  plansKpiItems,
} from "@/lib/ui-copy";
import {
  ApiError,
  adminLogin,
  ensureApiAwake,
  isRenderHostedApi,
  deleteBooking,
  fetchAdminBookings,
  fetchAdminGuests,
  fetchAdminRedemptions,
  fetchAdminTripPlans,
  fetchAdminUsers,
  fetchAdminAuditLog,
  fetchBookingTargets,
  fetchCalendarBlocks,
  fetchStayReviews,
  fetchHomestays,
  fetchPackages,
  fetchTours,
  getAdminEmail,
  getAdminRole,
  getAdminToken,
  setAdminEmail,
  setAdminRole,
  setAdminToken,
  subscribeAdminToken,
  updateBookingStatus,
  type ReplyChannel,
  type AdminAuditEntry,
  type AdminBooking,
  type AdminUser,
  type BookingStatus,
  type CalendarBlock,
  type AdminStayReview,
  type GuestProfile,
  type Homestay,
  type Redemption,
  type Tour,
  type TravelPackage,
} from "@/lib/api";
import { downloadCsv, inquiriesToCsv } from "@/lib/csv-export";
import { downloadInquiriesPdf } from "@/lib/pdf-export";
import { markInquirySeen, unseenInquiryCount } from "@/lib/inquiry-notifications";

type Filter = BookingStatus | "all";

export default function AdminHomePage() {
  const token = useSyncExternalStore(subscribeAdminToken, getAdminToken, () => null);
  const adminRole = useSyncExternalStore(subscribeAdminToken, getAdminRole, () => null);
  const adminEmail = useSyncExternalStore(subscribeAdminToken, getAdminEmail, () => null);
  const readOnly = adminRole === "viewer";
  const [loginEmail, setLoginEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [plans, setPlans] = useState<TripPlanRow[]>([]);
  const [guests, setGuests] = useState<GuestProfile[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [blocks, setBlocks] = useState<CalendarBlock[]>([]);
  const [stayReviews, setStayReviews] = useState<AdminStayReview[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [stays, setStays] = useState<Homestay[]>([]);
  const [packages, setPackages] = useState<TravelPackage[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [auditLog, setAuditLog] = useState<AdminAuditEntry[]>([]);
  const [selectedInquiryIds, setSelectedInquiryIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [section, setSection] = useState<DashboardSection>("overview");
  const [filter, setFilter] = useState<Filter>("new");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [highlightGuestId, setHighlightGuestId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedOnceRef = useRef(false);
  const [tick, setTick] = useState(0);
  const [loginStatusHint, setLoginStatusHint] = useState<string | null>(null);
  const [consoleStatusHint, setConsoleStatusHint] = useState<string | null>(null);

  function resetSession() {
    setBookings([]);
    setPlans([]);
    setGuests([]);
    setRedemptions([]);
    setBlocks([]);
    setStayReviews([]);
    setTours([]);
    setStays([]);
    setPackages([]);
    setAdmins([]);
    setAuditLog([]);
    setSelectedInquiryIds(new Set());
    setLabels({});
    setSelectedId(null);
    setSelectedPlanId(null);
    setHighlightGuestId(null);
    setError(null);
    setLoading(false);
    setSection("overview");
    setFilter("new");
    setQuery("");
    hasLoadedOnceRef.current = false;
    setRefreshing(false);
  }

  if (token !== loadedFor) {
    setLoadedFor(token);
    if (token) {
      setLoading(true);
      setError(null);
    }
  }

  useEffect(() => {
    if (token) return;
    hasLoadedOnceRef.current = false;
    // Clear dashboard data after logout/401 — do not touch login loading state.
    setBookings([]);
    setPlans([]);
    setGuests([]);
    setRedemptions([]);
    setBlocks([]);
    setStayReviews([]);
    setTours([]);
    setStays([]);
    setPackages([]);
    setAdmins([]);
    setAuditLog([]);
    setSelectedInquiryIds(new Set());
    setLabels({});
    setSelectedId(null);
    setSelectedPlanId(null);
    setHighlightGuestId(null);
    setSection("overview");
    setFilter("new");
    setQuery("");
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const isRefresh = hasLoadedOnceRef.current;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    const load = async () => {
      setConsoleStatusHint(
        isRenderHostedApi() ? adminCopy.loadingConsoleWaking : adminCopy.loadingConsole,
      );
      if (isRenderHostedApi()) {
        try {
          await ensureApiAwake();
        } catch (err) {
          if (!active) return;
          setError(err instanceof Error ? err.message : adminCopy.loginFailed);
          setLoading(false);
          setConsoleStatusHint(null);
          return;
        }
      }
      setConsoleStatusHint(adminCopy.loadingConsole);

      const resourceNames = [
        "Inquiries",
        "Trip plans",
        "Booking targets",
        "Guests",
        "Redemptions",
        "Calendar blocks",
        "Tours",
        "Homestays",
        "Packages",
        "Admin users",
        "Audit log",
        "Stay reviews",
      ] as const;

      const results = await Promise.allSettled([
        fetchAdminBookings(),
        fetchAdminTripPlans(),
        fetchBookingTargets(),
        fetchAdminGuests(),
        fetchAdminRedemptions(),
        fetchCalendarBlocks(),
        fetchTours(),
        fetchHomestays(),
        fetchPackages(),
        fetchAdminUsers(),
        fetchAdminAuditLog(40),
        fetchStayReviews(),
      ]);
      if (!active) return;

      const value = <T,>(index: number, fallback: T): T => {
        const result = results[index];
        return result.status === "fulfilled" ? (result.value as T) : fallback;
      };

      const failures = results.flatMap((result, index) => {
        if (result.status !== "rejected") return [];
        const reason = result.reason;
        const message =
          reason instanceof Error ? reason.message : `${resourceNames[index]} failed`;
        return [{ message, reason, name: resourceNames[index] }];
      });

      const unauthorized = failures.some(({ message, reason }) => {
        return (
          (reason instanceof ApiError && reason.status === 401) ||
          /401|unauthorized/i.test(message)
        );
      });

      if (unauthorized) {
        active = false;
        resetSession();
        setConsoleStatusHint(null);
        setError(failures[0]?.message ?? "Unauthorized");
        setAdminToken(null);
        return;
      }

      setBookings(value(0, []));
      setPlans(value(1, []) as TripPlanRow[]);
      setLabels(
        Object.fromEntries(
          value(2, [] as Awaited<ReturnType<typeof fetchBookingTargets>>).map((t) => [
            t.value,
            t.label.en,
          ]),
        ),
      );
      setGuests(value(3, []));
      setRedemptions(value(4, []));
      setBlocks(value(5, []));
      setTours(value(6, []));
      setStays(value(7, []));
      setPackages(value(8, []));
      setAdmins(value(9, []));
      setAuditLog(value(10, []));
      setStayReviews(value(11, []));

      if (failures.length > 0) {
        setError(adminCopy.loadFailedNamed(failures.map((item) => item.name).join(", ")));
      } else {
        setError(null);
      }
    };

    void load().finally(() => {
      if (active) {
        setLoading(false);
        setRefreshing(false);
        hasLoadedOnceRef.current = true;
        setConsoleStatusHint(null);
      }
    });

    return () => {
      active = false;
    };
  }, [token, tick]);

  const counts = useMemo(() => {
    const result: Record<Filter, number> = {
      all: bookings.length,
      new: 0,
      replied: 0,
      confirmed: 0,
      closed: 0,
      canceled: 0,
    };
    bookings.forEach((item) => {
      result[statusOf(item)] += 1;
    });
    return result;
  }, [bookings]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return bookings.filter((item) => {
      if (filter !== "all" && statusOf(item) !== filter) return false;
      if (!needle) return true;
      return [item.name, item.email, item.phone ?? "", item.selection ?? "", item.message ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [bookings, filter, query]);

  const selected = bookings.find((item) => item.id === selectedId) ?? null;
  const selectedPlan = plans.find((item) => item.id === selectedPlanId) ?? null;

  const guestByEmail = useMemo(() => {
    const map = new Map<string, string>();
    guests.forEach((guest) => {
      map.set(guest.email.trim().toLowerCase(), guest.id);
    });
    return map;
  }, [guests]);

  const matchedGuestForInquiry = useMemo(() => {
    if (!selected) return null;
    if (selected.userId && guests.some((guest) => guest.id === selected.userId)) {
      return selected.userId;
    }
    return guestByEmail.get(selected.email.trim().toLowerCase()) ?? null;
  }, [guestByEmail, guests, selected]);

  const unseenCount = useMemo(() => unseenInquiryCount(bookings), [bookings, tick]);

  const planRelatedInquiryIds = useMemo(() => {
    if (!selectedPlan?.userId) return [];
    return bookings
      .filter((item) => item.userId === selectedPlan.userId)
      .map((item) => item.id);
  }, [bookings, selectedPlan?.userId]);

  async function onLogin(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    setLoginStatusHint(isRenderHostedApi() ? adminCopy.wakingApi : adminCopy.signingIn);
    try {
      if (isRenderHostedApi()) {
        await ensureApiAwake();
      }
      setLoginStatusHint(adminCopy.signingIn);
      const result = await adminLogin(password, loginEmail.trim() || undefined);
      setPassword("");
      setLoginEmail("");
      setAdminRole(result.role);
      setAdminEmail(result.email);
      setAdminToken(result.token);
      setLoginStatusHint(null);
      // Dashboard fetch effect owns loading once token is set.
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.loginFailed);
      setLoading(false);
      setLoginStatusHint(null);
    }
  }

  function onLogout() {
    setAdminToken(null);
    resetSession();
  }

  async function onStatusChange(
    id: string,
    status: BookingStatus,
    hostItineraryNotes?: string,
    replyChannel?: ReplyChannel,
    options?: { confirmable?: boolean; depositRequested?: boolean },
  ) {
    setSavingId(id);
    setError(null);
    try {
      const updated = await updateBookingStatus(id, status, hostItineraryNotes, replyChannel, options);
      setBookings((prev) => prev.map((item) => (item.id === id ? updated : item)));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(adminCopy.datesConflict);
      } else {
        setError(err instanceof Error ? err.message : adminCopy.statusUpdateFailed);
      }
    } finally {
      setSavingId(null);
    }
  }

  async function onDeleteBooking(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      await deleteBooking(id);
      setBookings((prev) => prev.filter((item) => item.id !== id));
      setSelectedId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.deleteInquiryFailed);
    } finally {
      setDeletingId(null);
    }
  }

  function openInquiries(nextFilter: Filter = "new") {
    setFilter(nextFilter);
    setSection("inquiries");
  }

  function openGuestForUserId(userId: string) {
    setHighlightGuestId(userId);
    setSection("guests");
    setSelectedPlanId(null);
  }

  function openGuestFromInquiry(guestId: string) {
    setSelectedId(null);
    openGuestForUserId(guestId);
  }

  function openInquiriesForEmail(email: string) {
    setSection("inquiries");
    setFilter("all");
    setQuery(email.trim());
    setSelectedId(null);
    setSelectedPlanId(null);
  }

  function openInquiryById(id: string) {
    setSection("inquiries");
    setFilter("all");
    setQuery("");
    setSelectedId(id);
    setSelectedPlanId(null);
  }

  function selectInquiry(id: string) {
    markInquirySeen(id);
    setSelectedId(id);
    setSelectedPlanId(null);
  }

  function toggleInquirySelect(id: string) {
    setSelectedInquiryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleInquirySelectAll(ids: string[], checked: boolean) {
    setSelectedInquiryIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function bulkSetStatus(status: BookingStatus) {
    if (readOnly || selectedInquiryIds.size === 0) return;
    const ids = [...selectedInquiryIds];
    const confirm =
      status === "closed"
        ? adminCopy.bulkConfirmClosed(ids.length)
        : adminCopy.bulkConfirmReplied(ids.length);
    if (!window.confirm(confirm)) return;
    setBulkBusy(true);
    setError(null);
    try {
      const updates = await Promise.all(
        ids.map((id) => updateBookingStatus(id, status, undefined, status === "replied" ? "mark" : undefined)),
      );
      const byId = new Map(updates.map((item) => [item.id, item]));
      setBookings((prev) => prev.map((item) => byId.get(item.id) ?? item));
      setSelectedInquiryIds(new Set());
      setTick((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.statusUpdateFailed);
    } finally {
      setBulkBusy(false);
    }
  }

  function exportInquiriesCsv(rows: AdminBooking[], suffix: string) {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`anviet-inquiries-${suffix}-${stamp}.csv`, inquiriesToCsv(rows, labels));
  }

  function exportInquiriesPdf(rows: AdminBooking[]) {
    downloadInquiriesPdf(rows, labels);
  }

  function selectPlan(id: string) {
    setSelectedPlanId(id);
    setSelectedId(null);
  }

  if (!token) {
    return (
      <LoginScreen
        email={loginEmail}
        password={password}
        error={error}
        loading={loading}
        statusHint={loginStatusHint}
        onEmailChange={setLoginEmail}
        onPasswordChange={setPassword}
        onSubmit={onLogin}
      />
    );
  }

  const kpiItems = dashboardKpiItems({
    counts,
    plansCount: plans.length,
    section,
    filter,
    openInquiries,
    setSection,
  });

  return (
    <>
      <DashboardShell
        section={section}
        onSectionChange={setSection}
        onRefresh={() => setTick((n) => n + 1)}
        onLogout={onLogout}
        refreshing={refreshing}
        session={{ email: adminEmail, role: adminRole }}
        bookings={bookings}
        unseenInquiryCount={unseenCount}
        onOpenInquiry={openInquiryById}
      >
        {readOnly ? (
          <p className="admin-rise mb-4 rounded-xl border border-[var(--line)] bg-white/90 px-4 py-3 text-sm text-[var(--ink-soft)]">
            {adminCopy.viewerReadOnly}
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="admin-rise mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        ) : null}

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-sm text-[var(--ink-soft)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/mark.png" alt="" width={48} height={48} className="opacity-80" />
            <span className="inline-flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {consoleStatusHint ?? adminCopy.loadingConsole}
            </span>
          </div>
        ) : (
          <div
            className={`space-y-5 transition-opacity ${refreshing ? "opacity-90" : "opacity-100"}`}
          >
            {section === "inquiries" ? <KpiGrid items={kpiItems} /> : null}

            {section === "analytics" ? (
              <div className="space-y-5">
                <AnalyticsPanel
                  bookings={bookings}
                  plans={plans}
                  guests={guests}
                  labels={labels}
                />
                <ReportsExportsPanel />
              </div>
            ) : null}

            {section === "overview" ? (
              <div className="space-y-5">
                <DashboardOverview
                  onNavigate={setSection}
                  onOpenInquiries={openInquiries}
                  refreshKey={tick}
                />
                <FunnelPanel bookings={bookings} labels={labels} />

                {counts.new > 0 ? (
                  <section className="admin-rise-delay overflow-hidden rounded-[1.15rem] border border-[color-mix(in_oklab,var(--lantern)_40%,transparent)] bg-[color-mix(in_oklab,var(--lantern)_8%,white)] px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="admin-meta text-[var(--status-new-fg)]">
                          {adminCopy.needsAttention}
                        </p>
                        <p className="mt-1 font-[family-name:var(--font-display),serif] text-2xl text-[var(--jade-deep)]">
                          {adminCopy.newInquiries(counts.new)}
                        </p>
                        <p className="mt-1 text-sm text-[var(--ink-soft)]">
                          {adminCopy.replyOrConfirm}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openInquiries("new")}
                        className="admin-btn admin-btn-primary"
                      >
                        {adminCopy.reviewQueue}
                      </button>
                    </div>
                  </section>
                ) : null}

                <section className="admin-rise-delay-2 space-y-3">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
                        {adminCopy.latestInquiries}
                      </h2>
                      <p className="text-sm text-[var(--ink-soft)]">
                        {adminCopy.latestInquiriesHint}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openInquiries("all")}
                      className="text-sm font-semibold text-[var(--jade)] hover:text-[var(--jade-deep)]"
                    >
                      {adminCopy.viewAll}
                    </button>
                  </div>
                  <InquiryTable
                    rows={bookings.slice(0, 8)}
                    labels={labels}
                    selectedId={selectedId}
                    onSelect={selectInquiry}
                  />
                </section>
              </div>
            ) : null}

            {section === "inquiries" ? (
              <section className="admin-rise space-y-3">
                <p className="text-sm text-[var(--ink-soft)]">{adminCopy.bookingsSectionHint}</p>
                <CreateInquiryForm
                  readOnly={readOnly}
                  labels={labels}
                  packages={packages}
                  onCreated={(booking) => {
                    setBookings((prev) => [booking, ...prev]);
                    setSelectedId(booking.id);
                    setSection("inquiries");
                  }}
                />
                <div className="sticky top-[3.25rem] z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--mist)_88%,white)] px-3 py-3 backdrop-blur-md">
                  <div className="flex flex-wrap gap-1.5">
                    {(["new", "replied", "confirmed", "closed", "canceled", "all"] as const).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFilter(key)}
                        className={`h-8 rounded-lg px-3 text-xs capitalize transition ${
                          filter === key
                            ? "bg-[var(--jade)] text-white"
                            : "bg-white/70 text-[var(--ink-soft)] hover:bg-white hover:text-[var(--ink)]"
                        }`}
                      >
                        {key}
                        <span className="ml-1 tabular-nums opacity-70">({counts[key]})</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedInquiryIds.size > 0 ? (
                      <span className="text-xs font-medium text-[var(--ink-soft)]">
                        {adminCopy.bulkSelected(selectedInquiryIds.size)}
                      </span>
                    ) : null}
                    {!readOnly && selectedInquiryIds.size > 0 ? (
                      <>
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() => void bulkSetStatus("replied")}
                          className="admin-btn admin-btn-ghost h-8 px-3 text-xs"
                        >
                          {bulkBusy ? adminCopy.bulkBusy : adminCopy.bulkMarkReplied}
                        </button>
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() => void bulkSetStatus("closed")}
                          className="admin-btn admin-btn-ghost h-8 px-3 text-xs"
                        >
                          {adminCopy.bulkMarkClosed}
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      onClick={() =>
                        exportInquiriesCsv(
                          selectedInquiryIds.size > 0
                            ? visible.filter((item) => selectedInquiryIds.has(item.id))
                            : visible,
                          selectedInquiryIds.size > 0 ? "selected" : "filtered",
                        )
                      }
                      className="admin-btn admin-btn-ghost h-8 px-3 text-xs"
                    >
                      {selectedInquiryIds.size > 0
                        ? adminCopy.exportCsvSelected
                        : adminCopy.exportCsv}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportInquiriesPdf(
                          selectedInquiryIds.size > 0
                            ? visible.filter((item) => selectedInquiryIds.has(item.id))
                            : visible,
                        )
                      }
                      className="admin-btn admin-btn-ghost h-8 px-3 text-xs"
                    >
                      {adminCopy.exportPdf}
                    </button>
                    <label className="relative">
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[var(--ink-soft)]"
                        aria-hidden
                      />
                      <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={adminCopy.searchInquiries}
                        aria-label={adminCopy.searchInquiriesAria}
                        className="admin-input h-9 w-56 pl-9 sm:w-64"
                      />
                    </label>
                  </div>
                </div>
                <InquiryTable
                  rows={visible}
                  labels={labels}
                  selectedId={selectedId}
                  selectedIds={selectedInquiryIds}
                  selectable={!readOnly}
                  onSelect={selectInquiry}
                  onToggleSelect={toggleInquirySelect}
                  onToggleSelectAll={toggleInquirySelectAll}
                />
              </section>
            ) : null}

            {section === "plans" ? (
              <section className="admin-rise space-y-3">
                <div>
                  <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
                    {adminCopy.aiTripPlans}
                  </h2>
                  <p className="text-sm text-[var(--ink-soft)]">
                    {adminCopy.aiTripPlansHint}
                  </p>
                </div>
                <KpiGrid
                  items={plansKpiItems({
                    plansTotal: plans.length,
                    plansGemini: plans.filter((p) => p.source === "gemini").length,
                    plansSample: plans.filter((p) => p.source === "sample").length,
                    newInquiries: counts.new,
                    openInquiries,
                  })}
                />
                <PlansTable
                  rows={plans}
                  selectedId={selectedPlanId}
                  onSelect={selectPlan}
                />
              </section>
            ) : null}

            {section === "guests" ? (
              <GuestsPanel
                guests={guests}
                bookings={bookings}
                redemptions={redemptions}
                highlightGuestId={highlightGuestId}
                readOnly={readOnly}
                onChanged={() => setTick((n) => n + 1)}
                onOpenInquiriesForEmail={openInquiriesForEmail}
                onOpenInquiry={openInquiryById}
                onClearHighlight={() => setHighlightGuestId(null)}
              />
            ) : null}

            {section === "homestays" ||
            section === "rooms" ||
            section === "packages" ||
            section === "tours" ||
            section === "schedule" ||
            section === "guides" ||
            section === "transport" ||
            section === "finance" ||
            section === "reviews" ||
            section === "settings" ? (
              <div className="space-y-5">
                <OpsPanel
                  blocks={blocks}
                  bookings={bookings}
                  tours={tours}
                  stays={stays}
                  packages={packages}
                  admins={admins}
                  stayReviews={stayReviews}
                  labels={labels}
                  readOnly={readOnly}
                  focus={
                    section === "homestays"
                      ? "homestays"
                      : section === "rooms"
                        ? "rooms"
                        : section === "packages"
                          ? "packages"
                          : section === "tours"
                            ? "tours"
                            : section === "schedule"
                              ? "schedule"
                              : section === "guides"
                                ? "guides"
                                : section === "transport"
                                  ? "transport"
                                  : section === "finance"
                                    ? "finance"
                                    : section === "reviews"
                                      ? "reviews"
                                      : "admins"
                  }
                  onChanged={() => setTick((n) => n + 1)}
                  onOpenInquiry={openInquiryById}
                />
                {section === "settings" ? (
                  <>
                    <NotifyChannelsPanel />
                    <AuditLogPanel entries={auditLog} />
                  </>
                ) : null}
              </div>
            ) : null}

            {section === "promotions" ? (
              <PromosPanel readOnly={readOnly} onChanged={() => setTick((n) => n + 1)} />
            ) : null}

            {section === "support" ? (
              <OpsPanel
                blocks={blocks}
                bookings={bookings}
                tours={tours}
                stays={stays}
                packages={packages}
                admins={admins}
                stayReviews={stayReviews}
                labels={labels}
                readOnly={readOnly}
                focus="support"
                onChanged={() => setTick((n) => n + 1)}
                onOpenInquiry={openInquiryById}
              />
            ) : null}
          </div>
        )}
      </DashboardShell>

      <InquiryDrawer
        inquiry={selected}
        labels={labels}
        packages={packages}
        readOnly={readOnly}
        saving={savingId === selected?.id}
        deleting={deletingId === selected?.id}
        onClose={() => setSelectedId(null)}
        onStatusChange={onStatusChange}
        onDelete={readOnly ? undefined : onDeleteBooking}
        onGuestShareCreated={(id, token) =>
          setBookings((prev) =>
            prev.map((item) => (item.id === id ? { ...item, guestShareToken: token } : item)),
          )
        }
        matchedGuestId={matchedGuestForInquiry}
        onOpenGuest={openGuestFromInquiry}
        onAssignmentSaved={(booking) =>
          setBookings((prev) =>
            prev.map((item) => (item.id === booking.id ? { ...item, ...booking } : item)),
          )
        }
      />

      <PlanDrawer
        plan={selectedPlan}
        relatedInquiryIds={planRelatedInquiryIds}
        onClose={() => setSelectedPlanId(null)}
        onOpenGuest={openGuestForUserId}
        onOpenInquiry={openInquiryById}
      />
    </>
  );
}
