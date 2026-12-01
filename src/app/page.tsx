"use client";

import { FormEvent, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  BOOKING_STATUSES,
  adminLogin,
  fetchAdminBookings,
  fetchAdminHealth,
  fetchAdminTripPlans,
  fetchBookingTargets,
  fetchNotifyChannels,
  getAdminToken,
  setAdminToken,
  subscribeAdminToken,
  updateBookingStatus,
  type AdminBooking,
  type BookingStatus,
} from "@/lib/api";

type Health = Awaited<ReturnType<typeof fetchAdminHealth>>;
type Channels = Awaited<ReturnType<typeof fetchNotifyChannels>>;
type Filter = BookingStatus | "all";

const STATUS_STYLE: Record<BookingStatus, string> = {
  new: "bg-amber-100 text-amber-900",
  replied: "bg-sky-100 text-sky-900",
  confirmed: "bg-emerald-100 text-emerald-900",
  closed: "bg-zinc-200 text-zinc-700",
};

function statusOf(booking: AdminBooking): BookingStatus {
  return booking.status ?? "new";
}

function nightsBetween(start: string, end: string) {
  const ms = Date.parse(`${end}T00:00:00`) - Date.parse(`${start}T00:00:00`);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86_400_000)) : 0;
}

function formatWhen(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

function whatsappHref(phone: string) {
  const digits = phone.replace(/[^\d]/g, "");
  return digits.length >= 8 ? `https://wa.me/${digits}` : null;
}

export default function AdminHomePage() {
  const token = useSyncExternalStore(subscribeAdminToken, getAdminToken, () => null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [channels, setChannels] = useState<Channels | null>(null);
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [plans, setPlans] = useState<unknown[]>([]);
  const [filter, setFilter] = useState<Filter>("new");
  const [query, setQuery] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  if (token !== loadedFor) {
    setLoadedFor(token);
    if (token) {
      setLoading(true);
      setError(null);
    }
  }

  useEffect(() => {
    if (!token) return;
    let active = true;

    Promise.all([
      fetchAdminHealth(),
      fetchAdminBookings(),
      fetchAdminTripPlans(),
      fetchNotifyChannels(),
      fetchBookingTargets(),
    ])
      .then(([nextHealth, nextBookings, nextPlans, nextChannels, targets]) => {
        if (!active) return;
        setHealth(nextHealth);
        setBookings(nextBookings);
        setPlans(nextPlans);
        setChannels(nextChannels);
        setLabels(Object.fromEntries(targets.map((t) => [t.value, t.label.en])));
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load admin data");
        if (String(err).includes("401") || String(err).includes("Unauthorized")) {
          setAdminToken(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const counts = useMemo(() => {
    const result: Record<Filter, number> = { all: bookings.length, new: 0, replied: 0, confirmed: 0, closed: 0 };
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

  async function onLogin(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await adminLogin(password);
      setPassword("");
      setAdminToken(result.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
      setLoading(false);
    }
  }

  function onLogout() {
    setAdminToken(null);
    setBookings([]);
    setPlans([]);
    setHealth(null);
    setChannels(null);
    setLoading(false);
  }

  async function onStatusChange(id: string, status: BookingStatus) {
    setSavingId(id);
    setError(null);
    try {
      const updated = await updateBookingStatus(id, status);
      setBookings((prev) => prev.map((item) => (item.id === id ? updated : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status");
    } finally {
      setSavingId(null);
    }
  }

  if (!token) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-16">
        <p className="font-[family-name:var(--font-display),serif] text-4xl text-[var(--jade-deep)]">
          An Việt
        </p>
        <h1 className="mt-1 text-lg font-medium text-[var(--ink)]">Admin</h1>
        <p className="mt-2 text-sm text-[var(--ink-soft)]">
          Sign in to manage inquiries and trip plans.
        </p>
        <form
          onSubmit={onLogin}
          className="mt-8 space-y-4 rounded-3xl border border-black/10 bg-white/88 p-6 shadow-sm backdrop-blur"
        >
          <label className="block text-sm font-medium">
            Admin password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-[var(--ink-soft)]/18 bg-white/92 px-3 text-[var(--ink)] shadow-sm outline-none transition-[border-color,box-shadow] focus:border-[var(--jade)]/45 focus:ring-4 focus:ring-[color:color-mix(in_oklab,var(--jade)_18%,transparent)]"
              required
            />
          </label>
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          <button
            type="submit"
            disabled={loading}
            className="h-11 w-full rounded-full bg-[var(--jade)] text-sm font-medium text-white shadow-sm transition hover:bg-[var(--jade-deep)] disabled:opacity-60"
          >
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-10 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-[family-name:var(--font-display),serif] text-3xl text-[var(--jade-deep)]">
            An Việt
          </p>
          <h1 className="mt-0.5 text-sm font-medium text-[var(--ink-soft)]">
            Admin · inquiries & trip plans
          </h1>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="rounded-full border border-black/10 bg-white px-4 py-2 text-sm"
        >
          Sign out
        </button>
      </header>

      {error ? (
        <p role="alert" className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-10 text-sm text-[var(--ink-soft)]">Loading…</p>
      ) : (
        <>
          <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["New inquiries", counts.new],
              ["Confirmed", counts.confirmed],
              ["All inquiries", counts.all],
              ["Trip plans", plans.length],
            ].map(([label, value]) => (
              <div
                key={String(label)}
                className="rounded-2xl border border-black/10 bg-white/80 p-4"
              >
                <p className="text-xs tracking-wide text-[var(--ink-soft)] uppercase">
                  {label}
                </p>
                <p className="mt-2 text-2xl font-semibold text-[var(--jade-deep)]">
                  {value}
                </p>
              </div>
            ))}
          </section>

          <p className="mt-3 text-xs text-[var(--ink-soft)]">
            Gemini: {health?.aiConfigured ? "on" : "sample fallback"} · Database:{" "}
            {health?.database ? "on" : "memory"} · Telegram alerts:{" "}
            {channels?.telegram ? "on" : "off"} · Email alerts:{" "}
            {channels?.email ? "on" : "off"}
          </p>
          {channels && !channels.telegram && !channels.email ? (
            <p className="mt-2 rounded-xl bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              New inquiries only show here. Add TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID or
              RESEND_API_KEY + NOTIFY_EMAIL_FROM + NOTIFY_EMAIL_TO to backend .env to get alerts.
            </p>
          ) : null}

          <section className="mt-10">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-xl font-semibold text-[var(--jade-deep)]">
                Inquiries
              </h2>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, email, stay…"
                aria-label="Search inquiries"
                className="h-10 w-full rounded-full border border-black/10 bg-white px-4 text-sm outline-none focus:border-[var(--jade)]/45 sm:w-64"
              />
            </div>

            <div role="tablist" aria-label="Filter by status" className="mt-4 flex flex-wrap gap-2">
              {(["new", "replied", "confirmed", "closed", "all"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  onClick={() => setFilter(key)}
                  className={`h-9 rounded-full border px-4 text-sm capitalize transition ${
                    filter === key
                      ? "border-[var(--jade)] bg-[var(--jade)] text-white"
                      : "border-black/10 bg-white text-[var(--ink)] hover:border-[var(--jade)]/40"
                  }`}
                >
                  {key} <span className="opacity-70">({counts[key]})</span>
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-3">
              {visible.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-black/15 bg-white/60 px-4 py-8 text-center text-sm text-[var(--ink-soft)]">
                  No inquiries here.
                </p>
              ) : (
                visible.map((item) => {
                  const status = statusOf(item);
                  const nights = nightsBetween(item.checkIn, item.checkOut);
                  const wa = item.phone ? whatsappHref(item.phone) : null;
                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-black/10 bg-white/85 p-4 text-sm shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 font-medium">
                            <span>{item.name}</span>
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_STYLE[status]}`}>
                              {status}
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                            {formatWhen(item.createdAt)} · {item.id}
                          </p>
                        </div>
                        <label className="flex items-center gap-2 text-xs text-[var(--ink-soft)]">
                          Status
                          <select
                            value={status}
                            disabled={savingId === item.id}
                            onChange={(e) => onStatusChange(item.id, e.target.value as BookingStatus)}
                            className="h-9 rounded-full border border-black/10 bg-white px-3 text-sm text-[var(--ink)] capitalize disabled:opacity-60"
                          >
                            {BOOKING_STATUSES.map((value) => (
                              <option key={value} value={value}>
                                {value}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <dl className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                        <div className="flex gap-2">
                          <dt className="w-16 shrink-0 text-[var(--ink-soft)]">For</dt>
                          <dd className="min-w-0">
                            {item.selection ? labels[item.selection] ?? item.selection : item.interest}
                          </dd>
                        </div>
                        <div className="flex gap-2">
                          <dt className="w-16 shrink-0 text-[var(--ink-soft)]">Dates</dt>
                          <dd>
                            {item.checkIn} → {item.checkOut} · {nights} night{nights === 1 ? "" : "s"}
                          </dd>
                        </div>
                        <div className="flex gap-2">
                          <dt className="w-16 shrink-0 text-[var(--ink-soft)]">Guests</dt>
                          <dd>{item.guests}</dd>
                        </div>
                        <div className="flex gap-2">
                          <dt className="w-16 shrink-0 text-[var(--ink-soft)]">Contact</dt>
                          <dd className="min-w-0 break-all">
                            {item.email}
                            {item.phone ? ` · ${item.phone}` : ""}
                          </dd>
                        </div>
                      </dl>

                      {item.message ? (
                        <p className="mt-3 rounded-xl bg-[var(--mist)] px-3 py-2 whitespace-pre-wrap text-[var(--ink)]">
                          {item.message}
                        </p>
                      ) : null}

                      <div className="mt-3 flex flex-wrap gap-2">
                        <a
                          href={`mailto:${item.email}?subject=${encodeURIComponent("Your An Việt inquiry")}`}
                          className="inline-flex h-8 items-center rounded-full bg-[var(--jade)] px-3 text-xs font-medium text-white hover:bg-[var(--jade-deep)]"
                        >
                          Reply by email
                        </a>
                        {wa ? (
                          <a
                            href={wa}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center rounded-full border border-black/10 bg-white px-3 text-xs font-medium"
                          >
                            WhatsApp
                          </a>
                        ) : null}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>

          <section className="mt-10 pb-16">
            <h2 className="text-xl font-semibold text-[var(--jade-deep)]">
              AI trip plans
            </h2>
            <div className="mt-3 space-y-3">
              {plans.length === 0 ? (
                <p className="text-sm text-[var(--ink-soft)]">No trip plans yet.</p>
              ) : (
                plans.map((item, index) => {
                  const row = item as {
                    id?: string;
                    source?: string;
                    estimatedUsd?: number;
                    createdAt?: string;
                    summary?: { en?: string };
                    days?: unknown[];
                  };
                  return (
                    <article
                      key={String(row.id ?? index)}
                      className="rounded-2xl border border-black/10 bg-white/80 p-4 text-sm"
                    >
                      <p className="font-medium">
                        {row.summary?.en ?? row.id ?? `Plan ${index + 1}`}
                      </p>
                      <p className="mt-1 text-[var(--ink-soft)]">
                        {row.source ?? "—"} · {row.days?.length ?? 0} days · est $
                        {row.estimatedUsd ?? "—"}
                        {row.createdAt ? ` · ${formatWhen(row.createdAt)}` : ""}
                      </p>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
