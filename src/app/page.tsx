"use client";

import { FormEvent, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { BellOff, Loader2, Search } from "lucide-react";
import { DashboardShell, type DashboardSection } from "@/components/dashboard-shell";
import { GuestsPanel } from "@/components/guests-panel";
import { InquiryDrawer } from "@/components/inquiry-drawer";
import { InquiryTable } from "@/components/inquiry-table";
import { KpiGrid } from "@/components/kpi-grid";
import { LoginScreen } from "@/components/login-screen";
import { OpsPanel } from "@/components/ops-panel";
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
  fetchAdminHealth,
  fetchAdminRedemptions,
  fetchAdminTripPlans,
  fetchAdminUsers,
  fetchBookingTargets,
  fetchCalendarBlocks,
  fetchHomestays,
  fetchPackages,
  fetchNotifyChannels,
  fetchTours,
  getAdminRole,
  getAdminToken,
  setAdminRole,
  setAdminToken,
  subscribeAdminToken,
  updateBookingStatus,
  type AdminBooking,
  type AdminUser,
  type BookingStatus,
  type CalendarBlock,
  type GuestProfile,
  type Homestay,
  type Redemption,
  type Tour,
  type TravelPackage,
} from "@/lib/api";

type Health = Awaited<ReturnType<typeof fetchAdminHealth>>;
type Channels = Awaited<ReturnType<typeof fetchNotifyChannels>>;
type Filter = BookingStatus | "all";

export default function AdminHomePage() {
  const token = useSyncExternalStore(subscribeAdminToken, getAdminToken, () => null);
  const adminRole = useSyncExternalStore(subscribeAdminToken, getAdminRole, () => null);
  const readOnly = adminRole === "viewer";
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [channels, setChannels] = useState<Channels | null>(null);
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [plans, setPlans] = useState<TripPlanRow[]>([]);
  const [guests, setGuests] = useState<GuestProfile[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [blocks, setBlocks] = useState<CalendarBlock[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [stays, setStays] = useState<Homestay[]>([]);
  const [packages, setPackages] = useState<TravelPackage[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [section, setSection] = useState<DashboardSection>("overview");
  const [filter, setFilter] = useState<Filter>("new");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [loginStatusHint, setLoginStatusHint] = useState<string | null>(null);
  const [consoleStatusHint, setConsoleStatusHint] = useState<string | null>(null);

  function resetSession() {
    setBookings([]);
    setPlans([]);
    setHealth(null);
    setChannels(null);
    setGuests([]);
    setRedemptions([]);
    setBlocks([]);
    setTours([]);
    setStays([]);
    setPackages([]);
    setAdmins([]);
    setLabels({});
    setSelectedId(null);
    setError(null);
    setLoading(false);
    setSection("overview");
    setFilter("new");
    setQuery("");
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
    // Clear dashboard data after logout/401 — do not touch login loading state.
    setBookings([]);
    setPlans([]);
    setHealth(null);
    setChannels(null);
    setGuests([]);
    setRedemptions([]);
    setBlocks([]);
    setTours([]);
    setStays([]);
    setPackages([]);
    setAdmins([]);
    setLabels({});
    setSelectedId(null);
    setSection("overview");
    setFilter("new");
    setQuery("");
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true);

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

      const results = await Promise.allSettled([
        fetchAdminHealth(),
        fetchAdminBookings(),
        fetchAdminTripPlans(),
        fetchNotifyChannels(),
        fetchBookingTargets(),
        fetchAdminGuests(),
        fetchAdminRedemptions(),
        fetchCalendarBlocks(),
        fetchTours(),
        fetchHomestays(),
        fetchPackages(),
        fetchAdminUsers(),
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
          reason instanceof Error ? reason.message : `Request ${index} failed`;
        return [{ message, reason }];
      });

      const unauthorized = failures.some(({ message, reason }) => {
        return (
          (reason instanceof ApiError && reason.status === 401) ||
          /401|unauthorized/i.test(message)
        );
      });

      if (unauthorized) {
        setError(failures[0]?.message ?? "Unauthorized");
        setAdminToken(null);
        return;
      }

      setHealth(value(0, null));
      setBookings(value(1, []));
      setPlans(value(2, []) as TripPlanRow[]);
      setChannels(value(3, null));
      setLabels(
        Object.fromEntries(
          value(4, [] as Awaited<ReturnType<typeof fetchBookingTargets>>).map((t) => [
            t.value,
            t.label.en,
          ]),
        ),
      );
      setGuests(value(5, []));
      setRedemptions(value(6, []));
      setBlocks(value(7, []));
      setTours(value(8, []));
      setStays(value(9, []));
      setPackages(value(10, []));
      setAdmins(value(11, []));

      if (failures.length > 0) {
        setError(
          failures.length === 1
            ? failures[0].message
            : `${failures[0].message} (+${failures.length - 1} more)`,
        );
      } else {
        setError(null);
      }
    };

    void load().finally(() => {
      if (active) {
        setLoading(false);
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
      const result = await adminLogin(password);
      setPassword("");
      setAdminRole(result.role);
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
  ) {
    setSavingId(id);
    setError(null);
    try {
      const updated = await updateBookingStatus(id, status, hostItineraryNotes);
      setBookings((prev) => prev.map((item) => (item.id === id ? updated : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.statusUpdateFailed);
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

  if (!token) {
    return (
      <LoginScreen
        password={password}
        error={error}
        loading={loading}
        statusHint={loginStatusHint}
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
        onRefresh={() => {
          setLoading(true);
          setTick((n) => n + 1);
        }}
        onLogout={onLogout}
        refreshing={loading}
        system={{
          gemini: !!health?.aiConfigured,
          database: !!health?.database,
          telegram: !!channels?.telegram,
          email: !!channels?.email,
        }}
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

        {channels && !channels.telegram && !channels.email ? (
          <p className="admin-rise mb-4 flex items-start gap-2 rounded-xl border border-[color-mix(in_oklab,var(--lantern)_35%,transparent)] bg-[var(--status-new-bg)] px-4 py-3 text-xs text-[var(--status-new-fg)]">
            <BellOff className="mt-0.5 size-4 shrink-0" aria-hidden />
            {adminCopy.alertsOff}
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
          <div className="space-y-5">
            {(section === "overview" || section === "inquiries") && <KpiGrid items={kpiItems} />}

            {section === "overview" ? (
              <div className="space-y-5">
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
                    onSelect={setSelectedId}
                  />
                </section>
              </div>
            ) : null}

            {section === "inquiries" ? (
              <section className="admin-rise space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(["new", "replied", "confirmed", "closed", "all"] as const).map((key) => (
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
                <InquiryTable
                  rows={visible}
                  labels={labels}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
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
                <PlansTable rows={plans} />
              </section>
            ) : null}

            {section === "guests" ? (
              <GuestsPanel
                guests={guests}
                redemptions={redemptions}
                readOnly={readOnly}
                onChanged={() => setTick((n) => n + 1)}
              />
            ) : null}

            {section === "ops" ? (
              <OpsPanel
                blocks={blocks}
                bookings={bookings}
                tours={tours}
                stays={stays}
                packages={packages}
                admins={admins}
                readOnly={readOnly}
                onChanged={() => setTick((n) => n + 1)}
              />
            ) : null}
          </div>
        )}
      </DashboardShell>

      <InquiryDrawer
        inquiry={selected}
        labels={labels}
        readOnly={readOnly}
        saving={savingId === selected?.id}
        deleting={deletingId === selected?.id}
        onClose={() => setSelectedId(null)}
        onStatusChange={onStatusChange}
        onDelete={readOnly ? undefined : onDeleteBooking}
      />
    </>
  );
}
