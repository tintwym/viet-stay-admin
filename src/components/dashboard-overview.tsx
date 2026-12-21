"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BedDouble,
  Bus,
  Home,
  Inbox,
  Map,
  Package,
  Ticket,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import { DonutPieChart } from "@/components/admin-charts";
import { fetchAdminHealth, fetchAdminOverview, type AdminOverview } from "@/lib/api";
import type { DashboardSection } from "@/components/dashboard-shell";

export function DashboardOverview({
  onNavigate,
  onOpenInquiries,
  refreshKey = 0,
}: {
  onNavigate: (section: DashboardSection) => void;
  onOpenInquiries?: (filter: "new" | "confirmed" | "all") => void;
  /** Bump when shell Refresh runs so overview refetches. */
  refreshKey?: number;
}) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dbWarning, setDbWarning] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAdminOverview()
      .then((row) => {
        if (active) setData(row);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load overview");
      });
    fetchAdminHealth()
      .then((health) => {
        if (!active) return;
        if (!health.database) {
          setDbWarning(
            health.databaseConfigured
              ? "Database URL is set but Neon is not ready — bookings may stay in memory only."
              : "DATABASE_URL missing on Render — bookings will not persist to Neon.",
          );
        } else {
          setDbWarning(null);
        }
      })
      .catch(() => {
        /* health is optional for the overview strip */
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const cards = data
    ? [
        {
          label: "Customers",
          value: data.guests,
          icon: Users,
          section: "guests" as const,
        },
        {
          label: "Homestays",
          value: data.homestays,
          icon: Home,
          section: "homestays" as const,
        },
        {
          label: "Rooms",
          value: data.rooms,
          icon: BedDouble,
          section: "rooms" as const,
        },
        {
          label: "Tours",
          value: data.tours,
          icon: Map,
          section: "tours" as const,
        },
        {
          label: "Packages",
          value: data.packages,
          icon: Package,
          section: "packages" as const,
        },
        {
          label: "Open inquiries",
          value: data.inquiriesOpen,
          icon: Inbox,
          section: "inquiries" as const,
          inquiryFilter: "new" as const,
          hint: `${data.inquiriesAll} total`,
        },
        {
          label: "Confirmed",
          value: data.inquiriesConfirmed,
          icon: Ticket,
          section: "inquiries" as const,
          inquiryFilter: "confirmed" as const,
        },
        {
          label: "Deposits paid",
          value: data.depositsPaidCount,
          hint: `$${data.depositsPaidUsd}`,
          icon: Wallet,
          section: "finance" as const,
        },
        {
          label: "Active guides",
          value: data.guidesActive,
          icon: UserRound,
          section: "guides" as const,
        },
        {
          label: "Vehicles ready",
          value: data.vehiclesAvailable,
          icon: Bus,
          section: "transport" as const,
        },
        {
          label: "Open tickets",
          value: data.ticketsOpen,
          icon: Inbox,
          section: "support" as const,
        },
      ]
    : [];

  const bookingMix = useMemo(() => {
    if (!data) return [];
    const other = Math.max(
      0,
      data.inquiriesAll - data.inquiriesOpen - data.inquiriesConfirmed,
    );
    return [
      { label: "Open", value: data.inquiriesOpen, color: "var(--lantern)" },
      { label: "Confirmed", value: data.inquiriesConfirmed, color: "var(--jade)" },
      {
        label: "Closed / other",
        value: other,
        color: "color-mix(in oklab, var(--ink-soft) 55%, white)",
      },
    ].filter((item) => item.value > 0);
  }, [data]);

  const opsMix = useMemo(() => {
    if (!data) return [];
    return [
      { label: "Guides active", value: data.guidesActive, color: "var(--jade)" },
      {
        label: "Vehicles ready",
        value: data.vehiclesAvailable,
        color: "var(--lagoon)",
      },
      {
        label: "Open tickets",
        value: data.ticketsOpen,
        color: "var(--lantern)",
      },
    ].filter((item) => item.value > 0);
  }, [data]);

  return (
    <div className="space-y-5">
      <section className="admin-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
              Business Overview
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">
              Live counts across catalog, bookings, finance, and support.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="admin-btn admin-btn-primary"
              onClick={() => onNavigate("inquiries")}
            >
              Review bookings
            </button>
            <button
              type="button"
              className="admin-btn admin-btn-ghost"
              onClick={() => onNavigate("homestays")}
            >
              Manage stays
            </button>
            <button
              type="button"
              className="admin-btn admin-btn-ghost"
              onClick={() => onNavigate("packages")}
            >
              Manage packages
            </button>
          </div>
        </div>

        {error ? (
          <p className="admin-error-banner mt-4" role="alert">
            {error}
          </p>
        ) : null}
        {dbWarning ? (
          <p className="admin-error-banner mt-4" role="alert">
            {dbWarning}
          </p>
        ) : null}

        <div className="mt-5 grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                onClick={() => {
                  if (
                    "inquiryFilter" in card &&
                    card.inquiryFilter &&
                    onOpenInquiries
                  ) {
                    onOpenInquiries(card.inquiryFilter);
                    return;
                  }
                  onNavigate(card.section);
                }}
                className="rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-left transition hover:border-[var(--jade)]/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium tracking-wide text-[var(--ink-soft)] uppercase">
                    {card.label}
                  </p>
                  <Icon className="size-4 text-[var(--jade)]" aria-hidden />
                </div>
                <p className="mt-2 font-[family-name:var(--font-display),serif] text-2xl text-[var(--jade-deep)] tabular-nums">
                  {card.value}
                </p>
                {"hint" in card && card.hint ? (
                  <p className="mt-1 text-xs text-[var(--ink-soft)]">{card.hint}</p>
                ) : null}
              </button>
            );
          })}
          {!data && !error
            ? Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-2xl border border-[var(--line)] bg-[var(--mist)]/40"
                />
              ))
            : null}
        </div>
      </section>

      {data ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="admin-panel p-5">
            <h3 className="font-[family-name:var(--font-display),serif] text-lg text-[var(--jade-deep)]">
              Booking mix
            </h3>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">
              Open vs confirmed vs closed from live overview counts.
            </p>
            <div className="mt-4">
              <DonutPieChart items={bookingMix} emptyLabel="No bookings yet." />
            </div>
          </section>
          <section className="admin-panel p-5">
            <h3 className="font-[family-name:var(--font-display),serif] text-lg text-[var(--jade-deep)]">
              Ops pulse
            </h3>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">
              Guides, transport, and open support tickets.
            </p>
            <div className="mt-4">
              <DonutPieChart items={opsMix} emptyLabel="No ops activity yet." />
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
