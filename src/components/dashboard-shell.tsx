"use client";

import type { ReactNode } from "react";
import { NotificationCenter } from "@/components/notification-center";
import type { AdminBooking } from "@/lib/api";
import {
  BarChart3,
  CalendarRange,
  Inbox,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Sparkles,
  Users,
} from "lucide-react";

export type DashboardSection =
  | "overview"
  | "analytics"
  | "inquiries"
  | "plans"
  | "guests"
  | "ops";

const SECTION_TITLE: Record<DashboardSection, string> = {
  overview: "Overview",
  analytics: "Analytics & reports",
  inquiries: "Inquiries",
  plans: "Trip plans",
  guests: "Guests & points",
  ops: "Catalog & ops",
};

function roleLabel(role: string | null) {
  if (!role) return "Host";
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export function DashboardShell({
  section,
  onSectionChange,
  onRefresh,
  onLogout,
  refreshing,
  system,
  session,
  bookings = [],
  unseenInquiryCount = 0,
  onOpenInquiry,
  children,
}: {
  section: DashboardSection;
  onSectionChange: (section: DashboardSection) => void;
  onRefresh: () => void;
  onLogout: () => void;
  refreshing: boolean;
  system: { gemini: boolean; database: boolean; telegram: boolean; email: boolean };
  session?: { email: string | null; role: string | null };
  bookings?: AdminBooking[];
  unseenInquiryCount?: number;
  onOpenInquiry?: (id: string) => void;
  children: ReactNode;
}) {
  const items: { id: DashboardSection; label: string; icon: ReactNode; badge?: number }[] = [
    {
      id: "overview",
      label: "Overview",
      icon: <LayoutDashboard className="size-4" aria-hidden />,
    },
    {
      id: "analytics",
      label: "Analytics",
      icon: <BarChart3 className="size-4" aria-hidden />,
    },
    {
      id: "inquiries",
      label: "Inquiries",
      icon: <Inbox className="size-4" aria-hidden />,
      badge: unseenInquiryCount > 0 ? unseenInquiryCount : undefined,
    },
    { id: "plans", label: "Trip plans", icon: <Sparkles className="size-4" aria-hidden /> },
    { id: "guests", label: "Guests", icon: <Users className="size-4" aria-hidden /> },
    { id: "ops", label: "Ops", icon: <CalendarRange className="size-4" aria-hidden /> },
  ];

  return (
    <div className="grid min-h-screen min-w-[64rem] grid-cols-[15.75rem_minmax(0,1fr)]">
      {refreshing ? (
        <div className="admin-refresh-bar" role="progressbar" aria-label="Refreshing data" />
      ) : null}
      <aside className="relative sticky top-0 flex h-screen flex-col border-r border-white/10 bg-[color-mix(in_oklab,var(--rail)_92%,black)] text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{
            background:
              "radial-gradient(ellipse 90% 50% at 0% 0%, #2f8a6888 0%, transparent 55%), radial-gradient(ellipse 40% 30% at 100% 100%, #ca8a2c33 0%, transparent 50%)",
          }}
          aria-hidden
        />

        <div className="relative flex items-center gap-3 px-5 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/mark-on-dark.png"
            alt=""
            width={40}
            height={40}
            className="object-contain"
          />
          <div>
            <p className="font-[family-name:var(--font-display),serif] text-[1.65rem] leading-none tracking-tight">
              An Việt
            </p>
            <p className="mt-1 text-[10px] tracking-[0.18em] text-white/50 uppercase">
              Host console
            </p>
          </div>
        </div>

        <nav className="relative flex flex-1 flex-col gap-1 px-3">
          {items.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSectionChange(item.id)}
                className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                  active
                    ? "admin-nav-active bg-white/14 font-medium text-white"
                    : "text-white/60 hover:bg-white/8 hover:text-white"
                }`}
              >
                {active ? (
                  <span
                    className="absolute top-1/2 left-0 h-6 w-0.5 -translate-y-1/2 rounded-full bg-[var(--lantern)]"
                    aria-hidden
                  />
                ) : null}
                {item.icon}
                <span className="flex items-center gap-2">
                  {item.label}
                  {item.badge != null ? (
                    <span className="rounded-full bg-[var(--lantern)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--jade-deep)] tabular-nums">
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </nav>

        {session?.email || session?.role ? (
          <div className="relative border-t border-white/10 px-5 py-4">
            <p className="text-[10px] tracking-[0.14em] text-white/40 uppercase">Signed in</p>
            <p className="mt-2 truncate text-sm text-white/90">{session.email ?? "Admin"}</p>
            {session.role ? (
              <span className="mt-2 inline-flex rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-white/85 uppercase">
                {roleLabel(session.role)}
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="relative mt-auto border-t border-white/10 px-5 py-5">
          <p className="text-[10px] tracking-[0.14em] text-white/40 uppercase">System</p>
          <dl className="mt-3 space-y-2 text-xs text-white/70">
            {(
              [
                ["Gemini", system.gemini],
                ["Database", system.database],
                ["Telegram", system.telegram],
                ["Email", system.email],
              ] as const
            ).map(([label, on]) => (
              <div key={label} className="flex items-center justify-between gap-2">
                <dt>{label}</dt>
                <dd className="inline-flex items-center gap-1.5">
                  <span
                    className={`size-1.5 rounded-full ${on ? "bg-[var(--lantern)]" : "bg-white/25"}`}
                    aria-hidden
                  />
                  {on ? "On" : "Off"}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-white/15 text-sm text-white/85 hover:bg-white/8"
            >
              <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
              Refresh data
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm text-white hover:bg-white/15"
            >
              <LogOut className="size-3.5" aria-hidden />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--mist)_82%,white)] px-6 py-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="admin-meta">An Việt admin</p>
              <h1 className="mt-0.5 font-[family-name:var(--font-display),serif] text-2xl tracking-tight text-[var(--jade-deep)]">
                {SECTION_TITLE[section]}
              </h1>
            </div>
            <div className="flex items-center justify-end gap-2">
              {onOpenInquiry ? (
                <NotificationCenter bookings={bookings} onOpenInquiry={onOpenInquiry} />
              ) : null}
              {session?.email || session?.role ? (
                <div className="flex max-w-[min(100%,14rem)] items-center gap-2 rounded-full border border-[var(--line)] bg-white/80 px-3 py-1.5 text-xs">
                  <span className="truncate text-[var(--ink)]">{session.email ?? "Admin"}</span>
                  {session.role ? (
                    <span className="shrink-0 rounded-full bg-[var(--mist-deep)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-soft)] uppercase">
                      {roleLabel(session.role)}
                    </span>
                  ) : null}
                </div>
              ) : null}
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ["AI", system.gemini],
                    ["DB", system.database],
                    ["TG", system.telegram],
                    ["Mail", system.email],
                  ] as const
                ).map(([label, on]) => (
                  <span
                    key={label}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold tracking-wide uppercase ${
                      on
                        ? "bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]"
                        : "bg-[var(--mist-deep)] text-[var(--ink-soft)]"
                    }`}
                  >
                    <span
                      className={`size-1.5 rounded-full ${on ? "bg-[var(--jade)]" : "bg-[var(--ink-soft)]/40"}`}
                      aria-hidden
                    />
                    {label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </header>
        <div className="px-6 py-6">{children}</div>
      </div>
    </div>
  );
}
