'use client';

import React, { useState } from 'react';
import {
  BarChart3,
  BedDouble,
  Bus,
  CalendarDays,
  ClipboardList,
  Compass,
  CreditCard,
  Headphones,
  Home,
  LayoutDashboard,
  LogOut,
  Loader2,
  FolderOpen,
  Sparkles,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Star,
  Sun,
  Tag,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { AdminStoreProvider, useAdminStore } from './context/AdminStoreContext';
import { useWs } from '@/components/ws/context';
import { DocumentsPage, PlansPage } from '@/components/ws/extras';
import { MODULE_OF } from './data/map';
import { linkedExtra, useExtras } from './components/Extras';
import type { NavSectionId } from './types/admin';
import { DashboardView } from './components/DashboardView';
import { ReportsAnalyticsView } from './components/ReportsAnalyticsView';
import { CustomerManagementView } from './components/modules/CustomerManagementView';
import {
  HomestayManagementView,
  RoomManagementView,
} from './components/modules/PropertyRoomViews';
import {
  TourGuideManagementView,
  TransportationManagementView,
  TripPackageManagementView,
  TripScheduleManagementView,
} from './components/modules/TripOperationsViews';
import {
  BookingManagementView,
  PaymentFinanceView,
} from './components/modules/BookingsFinanceViews';
import {
  CustomerSupportView,
  PromotionCouponsView,
  ReviewsRatingsView,
} from './components/modules/EngagementSettingsViews';
import { SystemSettingsView } from './components/modules/SystemSettingsView';
import { AdminChatbot } from './components/AdminChatbot';
import { EmptyState, FilterTabs } from './components/ui/SharedUI';
const anvietLogoUrl = '/images/panel/anviet_logo_white.jpg';

const SIDEBAR_COLLAPSE_KEY = 'anviet_sidebar_collapsed_v1';

interface NavItem {
  id: NavSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'customers', label: 'Customer', icon: Users },
  { id: 'homestays', label: 'Homestay', icon: Home },
  { id: 'rooms', label: 'Room', icon: BedDouble },
  { id: 'trip-packages', label: 'Trip Package', icon: Compass },
  { id: 'trip-schedules', label: 'Trip Schedule', icon: CalendarDays },
  { id: 'tour-guides', label: 'Tour Guide', icon: UserCheck },
  { id: 'transportation', label: 'Transportation', icon: Bus },
  { id: 'bookings', label: 'Booking', icon: ClipboardList },
  { id: 'payments', label: 'Payment & Finance', icon: CreditCard },
  { id: 'reviews', label: 'Reviews & Ratings', icon: Star },
  { id: 'promotions', label: 'Promotion & Coupons', icon: Tag },
  { id: 'support', label: 'Customer Support', icon: Headphones },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
  { id: 'plans', label: 'AI Trip Plans', icon: Sparkles },
  { id: 'documents', label: 'Documents', icon: FolderOpen },
  { id: 'settings', label: 'System Settings', icon: Settings },
];

function AdminShell() {
  const { state, activeRole, adminName, signOut, updateSettings, metrics, section: activeSection, navigate, canOpen, saving, ws } = useAdminStore();
  const linked = linkedExtra(activeSection, ws);
  const extras = [...useExtras(activeSection, ws), ...(linked ? [linked] : [])];
  const [tab, setTab] = useState(() => linked?.id ?? (extras.some((x) => x.id === ws.nav.tab) ? ws.nav.tab! : 'main'));
  const extra = extras.find((x) => x.id === tab);
  const logo = state.settings.logoUrl || anvietLogoUrl;
  const brand = state.settings.companyName && state.settings.companyName !== 'An Việt' ? state.settings.companyName : 'AN VIET';
  const items = NAV_ITEMS.filter((i) => canOpen(i.id));
  const readOnly = ws.m.s.permissions[MODULE_OF[activeSection]] === 'view' && activeSection !== 'dashboard';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [hoveredTooltip, setHoveredTooltip] = useState<{
    label: string;
    hint?: string;
    top: number;
  } | null>(null);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    setHoveredTooltip(null);
  };

  const showHoverLabel = (
    e: React.MouseEvent<HTMLElement>,
    label: string,
    hint?: string,
  ) => {
    if (!sidebarCollapsed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setHoveredTooltip({
      label,
      hint,
      top: rect.top + rect.height / 2,
    });
  };

  const hideHoverLabel = () => {
    setHoveredTooltip(null);
  };

  const handleSelectSection = (id: NavSectionId) => {
    navigate(id);
    setTab('main');
    setMobileMenuOpen(false);
    setHoveredTooltip(null);
  };

  const renderContent = () => {
    switch (activeSection) {
      case 'dashboard':
        return <DashboardView onNavigate={handleSelectSection} />;
      case 'customers':
        return <CustomerManagementView />;
      case 'homestays':
        return <HomestayManagementView />;
      case 'rooms':
        return <RoomManagementView />;
      case 'trip-packages':
        return <TripPackageManagementView />;
      case 'trip-schedules':
        return <TripScheduleManagementView />;
      case 'tour-guides':
        return <TourGuideManagementView />;
      case 'transportation':
        return <TransportationManagementView />;
      case 'bookings':
        return <BookingManagementView />;
      case 'payments':
        return <PaymentFinanceView />;
      case 'reviews':
        return <ReviewsRatingsView />;
      case 'promotions':
        return <PromotionCouponsView />;
      case 'support':
        return <CustomerSupportView />;
      case 'reports':
        return <ReportsAnalyticsView />;
      case 'plans':
        return <div className="ws-root ws-embed"><PlansPage /></div>;
      case 'documents':
        return <div className="ws-root ws-embed"><DocumentsPage /></div>;
      case 'settings':
        return <SystemSettingsView />;
    }
  };

  const renderSidebar = (isCollapsed: boolean, isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div
        className={`h-16 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0 ${
          isCollapsed ? 'px-2 gap-1' : 'px-5'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectSection(items[0]?.id ?? 'dashboard')}
          onMouseEnter={(e) => isCollapsed && showHoverLabel(e, 'AN VIET', 'Dashboard')}
          onMouseLeave={hideHoverLabel}
          aria-label="AN VIET Dashboard"
          className="flex items-center gap-2.5 font-display font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap cursor-pointer shrink-0"
        >
          <img
            src={logo}
            alt="AN VIET Logo"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover bg-white border border-slate-200 dark:border-slate-700 shrink-0"
          />
          {!isCollapsed && <span className="text-lg max-w-[140px] truncate">{brand}</span>}
        </button>

        {!isMobileDrawer ? (
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            onMouseEnter={(e) =>
              isCollapsed && showHoverLabel(e, 'Expand sidebar')
            }
            onMouseLeave={hideHoverLabel}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Hide sidebar'}
            title={isCollapsed ? 'Expand sidebar' : 'Hide sidebar'}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <nav
        onScroll={hideHoverLabel}
        className={`flex-1 overflow-y-auto py-4 space-y-0.5 ${
          isCollapsed ? 'px-2' : 'px-3'
        }`}
        aria-label="Admin Navigation"
      >
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === activeSection;
          const countHint =
            item.id === 'bookings' && metrics.pendingBookings > 0
              ? metrics.pendingBookings
              : item.id === 'support' &&
                  state.supportTickets.filter((t) => t.status === 'Open').length > 0
                ? state.supportTickets.filter((t) => t.status === 'Open').length
                : undefined;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectSection(item.id)}
              onMouseEnter={(e) =>
                isCollapsed &&
                showHoverLabel(
                  e,
                  item.label,
                  countHint !== undefined ? `${countHint} open` : undefined,
                )
              }
              onMouseLeave={hideHoverLabel}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center rounded-lg transition-colors cursor-pointer ${
                isCollapsed
                  ? 'justify-center px-2 py-2.5 relative'
                  : 'justify-between gap-2.5 px-3 py-2 text-sm font-medium text-left'
              } ${
                isActive
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
              }`}
            >
              {isCollapsed ? (
                <>
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      isActive ? 'text-teal-700 dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  {countHint !== undefined && (
                    <span className="absolute top-1.5 right-2.5 text-[10px] font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                      {countHint}
                    </span>
                  )}
                </>
              ) : (
                <>
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {countHint !== undefined && (
                    <span className="text-xs font-mono font-medium text-amber-700 dark:text-amber-400 tabular-nums shrink-0">
                      {countHint}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </nav>

      <div
        className={`border-t border-slate-200 dark:border-slate-800 shrink-0 ${
          isCollapsed ? 'p-2.5' : 'p-4'
        }`}
      >
        <div
          className={`flex items-center ${
            isCollapsed ? 'flex-col gap-2.5' : 'justify-between gap-2'
          }`}
        >
          <div
            onMouseEnter={(e) =>
              isCollapsed && showHoverLabel(e, adminName, activeRole)
            }
            onMouseLeave={hideHoverLabel}
            className="flex items-center gap-2.5 min-w-0"
          >
            <span aria-hidden className="w-9 h-9 rounded-lg bg-teal-700 text-white text-sm font-semibold flex items-center justify-center uppercase shrink-0">{adminName.slice(0, 2)}</span>
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {adminName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {activeRole}
                </p>
              </div>
            )}
          </div>
          <div
            className={`flex items-center gap-1 shrink-0 ${
              isCollapsed ? 'flex-col' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => updateSettings({ darkMode: !state.settings.darkMode })}
              onMouseEnter={(e) =>
                isCollapsed &&
                showHoverLabel(
                  e,
                  state.settings.darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode',
                )
              }
              onMouseLeave={hideHoverLabel}
              aria-label="Toggle color theme" title="Toggle color theme"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {state.settings.darkMode ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={signOut}
              onMouseEnter={(e) => isCollapsed && showHoverLabel(e, 'Sign Out')}
              onMouseLeave={hideHoverLabel}
              aria-label="Sign out" title="Sign out"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        {renderSidebar(sidebarCollapsed, false)}
      </aside>

      {/* Non-clipped Floating Hover Label when Sidebar is Collapsed to Icon-Only */}
      {sidebarCollapsed && hoveredTooltip && (
        <div
          role="tooltip"
          style={{ top: hoveredTooltip.top }}
          className="hidden lg:flex fixed left-[88px] -translate-y-1/2 z-50 pointer-events-none items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shadow-lg whitespace-nowrap"
        >
          <span>{hoveredTooltip.label}</span>
          {hoveredTooltip.hint && (
            <span className="text-[11px] opacity-75 font-mono">
              · {hoveredTooltip.hint}
            </span>
          )}
        </div>
      )}

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            {renderSidebar(false, true)}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden h-14 px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <img
              src={logo}
              alt="AN VIET Logo"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-md object-cover bg-white border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {brand}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => updateSettings({ darkMode: !state.settings.darkMode })}
              aria-label="Toggle color theme" title="Toggle color theme"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {state.settings.darkMode ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={signOut}
              aria-label="Sign out" title="Sign out"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {readOnly && <p className="mb-4 px-4 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-sm text-amber-800 dark:text-amber-300">You have view-only access to this page.</p>}
          {extras.length > 0 && (
            <div className="mb-5">
              <FilterTabs value={tab} onChange={setTab} options={[{ value: 'main', label: 'Overview' }, ...extras.map((x) => ({ value: x.id, label: x.label }))]} />
            </div>
          )}
          {!items.length ? <EmptyState title="No modules assigned" description="Ask an owner to give your account access." />
            : extra ? <div key={extra.id} className="ws-root ws-embed">{extra.render(ws)}</div>
            : renderContent()}
        </main>
      </div>

      {saving && (
        <div role="status" className="fixed top-3 right-3 z-[90] flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs shadow-lg">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving…
        </div>
      )}
      <AdminChatbot activeSection={activeSection} />
    </div>
  );
}

export default function App({ section, navigate }: { section: NavSectionId; navigate: (s: NavSectionId) => void }) {
  return (
    <AdminStoreProvider section={section} navigate={navigate}>
      <AdminShell />
    </AdminStoreProvider>
  );
}
