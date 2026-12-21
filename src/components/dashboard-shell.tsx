"use client";

import { useEffect, useState, type ReactNode } from "react";
import { NotificationCenter } from "@/components/notification-center";
import { fetchAdminOverview, type AdminBooking } from "@/lib/api";
import {
  BarChart3,
  BedDouble,
  Bus,
  CalendarRange,
  Headphones,
  Home,
  Inbox,
  LayoutDashboard,
  LogOut,
  Map,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  Sparkles,
  Star,
  Ticket,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";

export type DashboardSection =
  | "overview"
  | "guests"
  | "homestays"
  | "rooms"
  | "packages"
  | "tours"
  | "schedule"
  | "guides"
  | "transport"
  | "inquiries"
  | "finance"
  | "reviews"
  | "promotions"
  | "support"
  | "analytics"
  | "plans"
  | "settings";

const SECTION_TITLE: Record<DashboardSection, string> = {
  overview: "Dashboard",
  guests: "Customer Management",
  homestays: "Homestay Management",
  rooms: "Room Management",
  packages: "Trip Package Management",
  tours: "Tour Catalog",
  schedule: "Trip Schedule Management",
  guides: "Tour Guide Management",
  transport: "Transportation Management",
  inquiries: "Booking Management",
  finance: "Payment & Finance",
  reviews: "Reviews & Ratings",
  promotions: "Promotion & Coupons",
  support: "Customer Support",
  analytics: "Reports & Analytics",
  plans: "Trip Plans",
  settings: "System Settings",
};

const SIDEBAR_COLLAPSE_KEY = "anviet_admin_sidebar_collapsed_v1";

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
  session,
  bookings = [],
  unseenInquiryCount = 0,
  openSupportCount,
  onOpenInquiry,
  children,
}: {
  section: DashboardSection;
  onSectionChange: (section: DashboardSection) => void;
  onRefresh: () => void;
  onLogout: () => void;
  refreshing: boolean;
  session?: { email: string | null; role: string | null };
  bookings?: AdminBooking[];
  unseenInquiryCount?: number;
  /** Optional; when omitted, shell loads overview once for the support badge. */
  openSupportCount?: number;
  onOpenInquiry?: (id: string) => void;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [supportOpen, setSupportOpen] = useState(0);
  const [tooltip, setTooltip] = useState<{ label: string; top: number } | null>(null);

  useEffect(() => {
    if (typeof openSupportCount === "number") {
      setSupportOpen(openSupportCount);
      return;
    }
    let active = true;
    fetchAdminOverview()
      .then((row) => {
        if (active) setSupportOpen(row.ticketsOpen);
      })
      .catch(() => {
        /* badge is optional */
      });
    return () => {
      active = false;
    };
  }, [openSupportCount, refreshing]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
      } catch {
        /* ignore */
      }
      setTooltip(null);
      return next;
    });
  }

  const items: { id: DashboardSection; label: string; icon: ReactNode; badge?: number }[] = [
    {
      id: "overview",
      label: "Dashboard",
      icon: <LayoutDashboard className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "guests",
      label: "Customers",
      icon: <Users className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "homestays",
      label: "Homestays",
      icon: <Home className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "rooms",
      label: "Rooms",
      icon: <BedDouble className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "packages",
      label: "Packages",
      icon: <Package className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "tours",
      label: "Tours",
      icon: <Map className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "schedule",
      label: "Schedule",
      icon: <CalendarRange className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "guides",
      label: "Tour Guides",
      icon: <UserRound className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "transport",
      label: "Transport",
      icon: <Bus className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "inquiries",
      label: "Bookings",
      icon: <Inbox className="size-4 shrink-0" aria-hidden />,
      badge: unseenInquiryCount > 0 ? unseenInquiryCount : undefined,
    },
    {
      id: "finance",
      label: "Finance",
      icon: <Wallet className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "reviews",
      label: "Reviews",
      icon: <Star className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "promotions",
      label: "Promotions",
      icon: <Ticket className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "support",
      label: "Support",
      icon: <Headphones className="size-4 shrink-0" aria-hidden />,
      badge: supportOpen > 0 ? supportOpen : undefined,
    },
    {
      id: "analytics",
      label: "Reports",
      icon: <BarChart3 className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "plans",
      label: "Trip Plans",
      icon: <Sparkles className="size-4 shrink-0" aria-hidden />,
    },
    {
      id: "settings",
      label: "Settings",
      icon: <Settings className="size-4 shrink-0" aria-hidden />,
    },
  ];

  return (
    <div
      className={`grid min-h-screen min-w-[64rem] transition-[grid-template-columns] duration-200 ${
        collapsed
          ? "grid-cols-[4.5rem_minmax(0,1fr)]"
          : "grid-cols-[16.5rem_minmax(0,1fr)]"
      }`}
    >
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

        <div
          className={`relative flex items-center gap-3 py-5 ${collapsed ? "justify-center px-2" : "px-5"}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/mark-on-dark.png"
            alt=""
            width={40}
            height={40}
            className="object-contain"
          />
          {!collapsed ? (
            <div>
              <p className="font-[family-name:var(--font-display),serif] text-[1.65rem] leading-none tracking-tight">
                An Việt
              </p>
              <p className="mt-1 text-[10px] tracking-[0.18em] text-white/50 uppercase">
                Admin Panel
              </p>
            </div>
          ) : null}
        </div>

        <div className={`relative px-2 pb-2 ${collapsed ? "flex justify-center" : "px-3"}`}>
          <button
            type="button"
            onClick={toggleCollapsed}
            className="inline-flex h-8 w-full items-center justify-center gap-2 rounded-lg border border-white/12 text-xs text-white/70 hover:bg-white/8 hover:text-white"
            aria-pressed={collapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-3.5" aria-hidden />
            ) : (
              <>
                <PanelLeftClose className="size-3.5" aria-hidden />
                Collapse
              </>
            )}
          </button>
        </div>

        <nav
          className={`relative flex flex-1 flex-col gap-0.5 overflow-y-auto pb-2 ${collapsed ? "px-2" : "px-3"}`}
          aria-label="Admin modules"
        >
          {items.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSectionChange(item.id)}
                onMouseEnter={(e) => {
                  if (!collapsed) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  setTooltip({ label: item.label, top: rect.top + rect.height / 2 });
                }}
                onMouseLeave={() => setTooltip(null)}
                className={`relative flex items-center rounded-xl text-[13px] transition ${
                  collapsed ? "justify-center px-0 py-2.5" : "gap-2.5 px-3 py-2"
                } ${
                  active
                    ? "admin-nav-active bg-white/14 font-medium text-white"
                    : "text-white/60 hover:bg-white/8 hover:text-white"
                }`}
                aria-label={
                  item.badge != null ? `${item.label}, ${item.badge} open` : item.label
                }
                title={collapsed ? item.label : undefined}
              >
                {active ? (
                  <span
                    className="absolute top-1/2 left-0 h-5 w-0.5 -translate-y-1/2 rounded-full bg-[var(--lantern)]"
                    aria-hidden
                  />
                ) : null}
                <span className="relative">
                  {item.icon}
                  {collapsed && item.badge != null ? (
                    <span className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-[var(--lantern)] px-1 text-[9px] font-bold leading-4 text-[var(--jade-deep)] tabular-nums">
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  ) : null}
                </span>
                {!collapsed ? (
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate">{item.label}</span>
                    {item.badge != null ? (
                      <span className="rounded-full bg-[var(--lantern)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--jade-deep)] tabular-nums">
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {collapsed && tooltip ? (
          <div
            className="pointer-events-none fixed z-50 -translate-y-1/2 rounded-md bg-[var(--jade-deep)] px-2.5 py-1.5 text-xs font-medium text-white shadow-lg"
            style={{ left: "4.75rem", top: tooltip.top }}
            role="tooltip"
          >
            {tooltip.label}
          </div>
        ) : null}

        <div
          className={`relative mt-auto space-y-2 border-t border-white/10 py-5 ${collapsed ? "px-2" : "px-5"}`}
        >
          <button
            type="button"
            onClick={onRefresh}
            className={`inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-white/15 text-sm text-white/85 hover:bg-white/8 ${collapsed ? "w-full px-0" : "w-full"}`}
            aria-label="Refresh"
            title="Refresh"
          >
            <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
            {!collapsed ? "Refresh" : null}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className={`inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm text-white hover:bg-white/15 ${collapsed ? "w-full px-0" : "w-full"}`}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="size-3.5" aria-hidden />
            {!collapsed ? "Sign out" : null}
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--mist)_82%,white)] px-6 py-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-3">
            <h1 className="font-[family-name:var(--font-display),serif] text-2xl tracking-tight text-[var(--jade-deep)]">
              {SECTION_TITLE[section]}
            </h1>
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
            </div>
          </div>
        </header>
        <div className="px-6 py-6">{children}</div>
      </div>
    </div>
  );
}
