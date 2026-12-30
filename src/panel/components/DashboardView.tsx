import React, { useState } from 'react';
import { Dropdown } from '@/components/ui/dropdown';
import {
  ArrowRight,
  Bell,
  Building2,
  Check,
  Compass,
  FileBarChart2,
  Plus,
  X,
} from 'lucide-react';
import { cityCenter } from '@/components/ws/catalog';
import { buckets } from '@/lib/ws/reports';
import { useAdminStore } from '../context/AdminStoreContext';
import type { NavSectionId } from '../types/admin';
import { formatCurrency, formatDateTime, formatShortDate } from '../utils/csv';
import { FilterTabs, inputClass, labelClass, Modal } from './ui/SharedUI';
import {
  DonutPieChart,
  HorizontalBarList,
  MiniColumnBarGraph,
  RevenueBarLineChart,
} from './charts/DashboardCharts';

type RevenuePeriod = 'daily' | 'monthly' | 'yearly';

export function DashboardView({
  onNavigate,
}: {
  onNavigate: (section: NavSectionId) => void;
}) {
  const {
    state,
    metrics,
    ws,
    addHomestay,
    addTripPackage,
    approveHomestay,
    approveTripPackage,
    approveTourGuide,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAdminStore();

  const [revenuePeriod, setRevenuePeriod] = useState<RevenuePeriod>('monthly');
  const [quickHomestayOpen, setQuickHomestayOpen] = useState(false);
  const [quickPackageOpen, setQuickPackageOpen] = useState(false);

  // Quick Add Homestay form state
  const [hmsName, setHmsName] = useState('');
  const [hmsLocation, setHmsLocation] = useState('');
  const [hmsCoords, setHmsCoords] = useState('');
  const needsCoords = !!hmsLocation.trim() && !cityCenter(hmsLocation);
  const [hmsRegion, setHmsRegion] = useState<
    'Northern Highlands' | 'Central Heritage' | 'Southern Coast' | 'Mekong Delta'
  >('Central Heritage');
  const [hmsHostName, setHmsHostName] = useState('');
  const [hmsHostEmail, setHmsHostEmail] = useState('');
  const [hmsRooms, setHmsRooms] = useState('1');
  const [hmsPrice, setHmsPrice] = useState('');

  // Quick Add Package form state
  const [pkgTitle, setPkgTitle] = useState('');
  const [pkgDestination, setPkgDestination] = useState('');
  const [pkgDays, setPkgDays] = useState('3');
  const [pkgNights, setPkgNights] = useState('2');
  const [pkgPrice, setPkgPrice] = useState('');
  const [pkgMaxGroup, setPkgMaxGroup] = useState('12');

  const currency = state.settings.currency;
  const { m } = ws;
  const flows = [...m.received.map((p) => ({ d: String(p.date), v: p.amount })), ...m.refunds.filter((r) => r.status === 'completed').map((r) => ({ d: String(r.refundedOn || r.date), v: -r.amount }))];
  const grain = revenuePeriod === 'daily' ? 'day' : revenuePeriod === 'monthly' ? 'month' : 'year';
  const activeSeries = buckets(flows, (f) => f.d, (f) => f.v, grain, m.now).slice(grain === 'day' ? -7 : grain === 'month' ? -6 : 0).map((b) => ({ ...b, value: Math.max(0, Math.round(b.value)) }));

  const pendingHomestays = state.homestays.filter((h) => h.approvalStatus === 'Pending Approval');
  const pendingPackages = state.tripPackages.filter((p) => p.approvalStatus === 'Pending Approval');
  const pendingGuides = state.tourGuides.filter(
    (g) => g.status === 'Pending Approval' || g.verification?.status === 'Pending',
  );

  const upcomingSchedules = state.tripSchedules.filter((s) =>
    ['Scheduled', 'Full', 'Ongoing', 'Upcoming', 'In Progress'].includes(s.status),
  );

  // Homestay room state breakdown for Pie Chart
  const maintenanceRooms = Math.max(0, metrics.totalRooms - metrics.occupiedRooms - metrics.availableRooms);

  // Trip seat breakdown for Pie Chart
  const totalScheduledSeats = upcomingSchedules.reduce((sum, s) => sum + s.totalSeats, 0);
  const bookedScheduledSeats = upcomingSchedules.reduce((sum, s) => sum + s.bookedSeats, 0);

  // Customer tier & status breakdown for Pie & Column Graphs
  const standardCustomers = state.customers.filter((c) => c.tier === 'Standard').length;
  const vipCustomers = state.customers.filter((c) => c.tier === 'VIP').length;
  const corporateCustomers = state.customers.filter((c) => c.tier === 'Corporate' || c.tier === 'Partner').length;
  const pendingCustomers = state.customers.filter(
    (c) => !c.verification?.email,
  ).length;
  const suspendedCustomers = state.customers.filter(
    (c) => c.status === 'Suspended' || c.status === 'Deactivated',
  ).length;

  const handleCreateHomestay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hmsName.trim() || !hmsLocation.trim()) return;
    if (!(await addHomestay({
      name: hmsName.trim(),
      city: hmsLocation.trim(),
      ...(needsCoords ? { mapLocation: hmsCoords.trim() } : {}),
      description: '',
      region: hmsRegion,
      hostName: hmsHostName.trim(),
      hostEmail: hmsHostEmail.trim(),
      totalRooms: Math.max(1, Number(hmsRooms) || 4),
      basePricePerNight: Math.max(0, Number(hmsPrice) || 0),
      approvalStatus: 'Pending Approval',
      propertyStatus: 'Pending',
    }))) return;
    setHmsName('');
    setHmsLocation('');
    setHmsCoords('');
    setHmsHostName('');
    setHmsHostEmail('');
    setQuickHomestayOpen(false);
  };

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkgTitle.trim() || !pkgDestination.trim()) return;
    if (!(await addTripPackage({
      title: pkgTitle.trim(),
      destination: pkgDestination.trim(),
      durationDays: Math.max(1, Number(pkgDays) || 2),
      durationNights: Math.max(0, Number(pkgNights) || 0),
      pricePerGuest: Math.max(0, Number(pkgPrice) || 0),
      maxGroupSize: Math.max(1, Number(pkgMaxGroup) || 12),
      category: 'Sightseeing',
      description: '',
      packageStatus: 'Draft',
      approvalStatus: 'Pending Approval',
    }))) return;
    setPkgTitle('');
    setPkgDestination('');
    setQuickPackageOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Executive Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Visual performance summary across revenue, bookings, properties, and trips.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={!ws.can('homestays')}
            onClick={() => setQuickHomestayOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Homestay</span>
          </button>
          <button
            type="button"
            disabled={!ws.can('packages')}
            onClick={() => setQuickPackageOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Compass className="w-4 h-4" />
            <span>Create Trip Package</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('bookings')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Manage Bookings</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileBarChart2 className="w-4 h-4" />
            <span>Export Reports</span>
          </button>
        </div>
      </div>

      {/* 1. Business Overview (6 compact KPI tiles) */}
      <section aria-label="Business Overview">
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('customers')}
            className="text-left p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl hover:border-teal-600/50 transition-colors cursor-pointer"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Customers</span>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {metrics.totalCustomers}
            </p>
            <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
              {metrics.activeCustomers} active
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('homestays')}
            className="text-left p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl hover:border-teal-600/50 transition-colors cursor-pointer"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Homestays</span>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {metrics.totalHomestays}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {metrics.approvedHomestays} approved
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('rooms')}
            className="text-left p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl hover:border-teal-600/50 transition-colors cursor-pointer"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Rooms</span>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {metrics.totalRooms}
            </p>
            <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
              {metrics.availableRooms} free
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('trip-packages')}
            className="text-left p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl hover:border-teal-600/50 transition-colors cursor-pointer"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Packages</span>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {state.tripPackages.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {metrics.activePackages} active
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('bookings')}
            className="text-left p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl hover:border-teal-600/50 transition-colors cursor-pointer"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Bookings</span>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {metrics.totalBookings}
            </p>
            <p className="mt-1 text-xs text-amber-700 dark:text-amber-400 tabular-nums">
              {metrics.pendingBookings} pending
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('payments')}
            className="text-left p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl hover:border-teal-600/50 transition-colors cursor-pointer"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Revenue</span>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {formatCurrency(metrics.monthlyRevenue, currency)}
            </p>
            <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatCurrency(metrics.dailyRevenue, currency)} today
            </p>
          </button>
        </div>
      </section>

      {/* 2. Revenue Overview (Bar + Trend Line Graph) & Booking Overview (Pie / Donut Chart) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Revenue Overview
            </h2>
            <FilterTabs
              value={revenuePeriod}
              onChange={setRevenuePeriod}
              options={[
                { value: 'daily', label: 'Daily' },
                { value: 'monthly', label: 'Monthly' },
                { value: 'yearly', label: 'Yearly' },
              ]}
            />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">Daily</span>
              <p className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
                {formatCurrency(metrics.dailyRevenue, currency)}
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">Monthly</span>
              <p className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
                {formatCurrency(metrics.monthlyRevenue, currency)}
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">Yearly</span>
              <p className="mt-0.5 text-lg font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
                {formatCurrency(metrics.yearlyRevenue, currency)}
              </p>
            </div>
          </div>

          <div className="mt-4">
            <RevenueBarLineChart
              data={activeSeries}
              formatValue={(val) => formatCurrency(val, currency)}
            />
          </div>
        </section>

        <section className="lg:col-span-5 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Booking Overview
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('bookings')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>Manage</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="my-auto py-4">
            <DonutPieChart
              centerValue={metrics.totalBookings}
              centerLabel="Bookings"
              size={168}
              strokeWidth={24}
              segments={[
                {
                  label: 'Pending',
                  value: metrics.pendingBookings,
                  color: '#f59e0b',
                  textClass: 'text-amber-700 dark:text-amber-400',
                },
                {
                  label: 'Confirmed',
                  value: metrics.confirmedBookings,
                  color: '#0d9488',
                  textClass: 'text-teal-700 dark:text-teal-400',
                },
                {
                  label: 'Completed',
                  value: metrics.completedBookings,
                  color: '#10b981',
                  textClass: 'text-emerald-700 dark:text-emerald-400',
                },
                {
                  label: 'Cancelled',
                  value: metrics.cancelledBookings,
                  color: '#f43f5e',
                  textClass: 'text-rose-700 dark:text-rose-400',
                },
              ]}
            />
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Confirmation Rate</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {Math.round(
                ((metrics.confirmedBookings + metrics.completedBookings) /
                  Math.max(1, metrics.totalBookings)) *
                  100,
              )}
              %
            </span>
          </div>
        </section>
      </div>

      {/* 3. Visual Charts: Homestay Overview (Pie + Bar), Trip Overview (Pie + Bar), Customer Overview (Pie + Bar) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Homestay Overview */}
        <section className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Homestay Overview
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('homestays')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Properties
            </button>
          </div>

          <DonutPieChart
            centerValue={`${metrics.occupancyRate}%`}
            centerLabel="Occupied"
            size={124}
            strokeWidth={18}
            segments={[
              {
                label: 'Occupied',
                value: metrics.occupiedRooms,
                color: '#0f766e',
                textClass: 'text-teal-700 dark:text-teal-400',
              },
              {
                label: 'Available',
                value: metrics.availableRooms,
                color: '#10b981',
                textClass: 'text-emerald-700 dark:text-emerald-400',
              },
              {
                label: 'Blocked',
                value: maintenanceRooms,
                color: '#f59e0b',
                textClass: 'text-amber-700 dark:text-amber-400',
              },
            ]}
          />

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <HorizontalBarList
              items={state.homestays.slice(0, 4).map((h) => {
                const row = m.stayById.get(h.id)!;
                const avail = row.available;
                const total = Math.max(1, row.totalRooms);
                return {
                  id: h.id,
                  label: h.name,
                  primaryValue: avail,
                  maxValue: total,
                  metricText: `${avail}/${row.totalRooms} free`,
                  barColorClass: 'bg-emerald-600 dark:bg-emerald-500',
                };
              })}
            />
          </div>
        </section>

        {/* Trip Overview */}
        <section className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Trip Overview
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('trip-schedules')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Schedules
            </button>
          </div>

          <DonutPieChart
            centerValue={totalScheduledSeats}
            centerLabel="Total Seats"
            size={124}
            strokeWidth={18}
            segments={[
              {
                label: 'Booked',
                value: bookedScheduledSeats,
                color: '#0f766e',
                textClass: 'text-teal-700 dark:text-teal-400',
              },
              {
                label: 'Open',
                value: metrics.availableSeats,
                color: '#94a3b8',
                textClass: 'text-slate-700 dark:text-slate-300',
              },
            ]}
          />

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <HorizontalBarList
              items={upcomingSchedules.slice(0, 4).map((sch) => ({
                id: sch.id,
                label: `${sch.packageTitle} (${formatShortDate(sch.departureDate)})`,
                primaryValue: sch.bookedSeats,
                maxValue: sch.totalSeats,
                metricText: `${sch.bookedSeats}/${sch.totalSeats} seats`,
                barColorClass: 'bg-teal-600 dark:bg-teal-500',
              }))}
            />
          </div>
        </section>

        {/* Customer Overview */}
        <section className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Customer Overview
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Directory
            </button>
          </div>

          <DonutPieChart
            centerValue={metrics.totalCustomers}
            centerLabel="Accounts"
            size={124}
            strokeWidth={18}
            segments={[
              {
                label: 'Standard',
                value: standardCustomers,
                color: '#64748b',
              },
              {
                label: 'VIP',
                value: vipCustomers,
                color: '#0f766e',
                textClass: 'text-teal-700 dark:text-teal-400',
              },
              {
                label: 'Business',
                value: corporateCustomers,
                color: '#0284c7',
                textClass: 'text-sky-700 dark:text-sky-400',
              },
            ]}
          />

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <MiniColumnBarGraph
              bars={[
                { label: 'New (30d)', value: metrics.newRegistrations30d, color: '#0d9488' },
                { label: 'Active', value: metrics.activeCustomers, color: '#10b981' },
                { label: 'Unverified', value: pendingCustomers, color: '#f59e0b' },
                { label: 'Suspended', value: suspendedCustomers, color: '#f43f5e' },
              ]}
            />
          </div>
        </section>
      </div>

      {/* 4. Compact Action Feeds: Pending Approvals + Recent Activities + Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Pending Approvals */}
        <section className="lg:col-span-5 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Pending Approvals
            </h2>
            <span className="text-xs font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
              {metrics.pendingApprovalsCount} pending
            </span>
          </div>

          {metrics.pendingApprovalsCount === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No items awaiting approval.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {pendingHomestays.map((h) => (
                <div key={h.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {h.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Homestay · {h.location}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!ws.can('homestays')}
                      onClick={() => approveHomestay(h.id, true)}
                      title="Approve homestay"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={!ws.can('homestays')}
                      onClick={() => approveHomestay(h.id, false)}
                      title="Reject homestay"
                      className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}

              {pendingPackages.map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {p.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Package · {formatCurrency(p.pricePerGuest, currency)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!ws.can('packages')}
                      onClick={() => approveTripPackage(p.id, true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={!ws.can('packages')}
                      onClick={() => approveTripPackage(p.id, false)}
                      className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}

              {pendingGuides.map((g) => (
                <div key={g.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {g.fullName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Guide{g.regionSpecialty ? ` · ${g.regionSpecialty}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!ws.can('guides')}
                      onClick={() => approveTourGuide(g.id, true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={!ws.can('guides')}
                      onClick={() => approveTourGuide(g.id, false)}
                      className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Activities */}
        <section className="lg:col-span-4 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Recent Activities
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {!state.activities.length && <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">No activity yet</p>}
              {state.activities.slice(0, 5).map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => onNavigate(act.targetSection)}
                className="w-full text-left py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {act.title}
                  </span>
                  <span className="text-xs font-mono text-slate-400 shrink-0 tabular-nums">
                    {formatDateTime(act.timestamp)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {act.detail}
                </p>
              </button>
            ))}
          </div>
        </section>

        {/* Notifications */}
        <section className="lg:col-span-3 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-slate-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Notifications
              </h2>
            </div>
            {metrics.unreadNotificationsCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {!state.notifications.length && <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">You are all caught up</p>}
              {state.notifications.slice(0, 5).map((ntf) => (
              <div
                key={ntf.id}
                className={`py-2.5 first:pt-0 last:pb-0 transition-opacity ${
                  ntf.read ? 'opacity-60' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      markNotificationRead(ntf.id);
                      onNavigate(ntf.targetSection);
                    }}
                    className="text-left cursor-pointer min-w-0"
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {ntf.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {ntf.message}
                    </p>
                  </button>
                  {!ntf.read && (
                    <button
                      type="button"
                      onClick={() => markNotificationRead(ntf.id)}
                      className="text-xs font-medium text-teal-700 dark:text-teal-400 shrink-0 hover:underline cursor-pointer"
                    >
                      Read
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Quick Action Modal: Add Homestay */}
      <Modal
        open={quickHomestayOpen}
        onClose={() => setQuickHomestayOpen(false)}
        title="Quick Add Homestay"
        subtitle="Register a new homestay property for AN VIET review"
      >
        <form onSubmit={handleCreateHomestay} className="space-y-4">
          <div>
            <label className={labelClass}>Property Name</label>
            <input
              required
              value={hmsName}
              onChange={(e) => setHmsName(e.target.value)}
              placeholder="e.g., Tam Coc Bamboo Retreat"
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>City / Province</label>
              <input
                required
                value={hmsLocation}
                onChange={(e) => setHmsLocation(e.target.value)}
                placeholder="e.g., Ninh Binh"
                className={inputClass}
              />
            </div>
            {needsCoords && (
              <div>
                <label className={labelClass}>Map Coordinates</label>
                <input required value={hmsCoords} onChange={(e) => setHmsCoords(e.target.value)} placeholder="e.g., 20.2506, 105.9745" pattern="\s*-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+\s*" title="Latitude, longitude" className={inputClass} />
              </div>
            )}
            <div>
              <label className={labelClass}>Region</label>
              <Dropdown
                value={hmsRegion}
                onChange={(e) => setHmsRegion(e.target.value as typeof hmsRegion)}
                className={inputClass}
              >
                <option value="Northern Highlands">Northern Highlands</option>
                <option value="Central Heritage">Central Heritage</option>
                <option value="Southern Coast">Southern Coast</option>
                <option value="Mekong Delta">Mekong Delta</option>
              </Dropdown>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Host Name</label>
              <input
                value={hmsHostName}
                onChange={(e) => setHmsHostName(e.target.value)}
                placeholder="e.g., Tran Van Binh"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Host Email</label>
              <input
                type="email"
                value={hmsHostEmail}
                onChange={(e) => setHmsHostEmail(e.target.value)}
                placeholder="host@example.vn"
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Total Rooms</label>
              <input
                type="number"
                min={1}
                value={hmsRooms}
                onChange={(e) => setHmsRooms(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Base Nightly Rate (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={hmsPrice}
                onChange={(e) => setHmsPrice(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuickHomestayOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
            >
              <Building2 className="w-4 h-4" />
              <span>Save Homestay</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Action Modal: Create Trip Package */}
      <Modal
        open={quickPackageOpen}
        onClose={() => setQuickPackageOpen(false)}
        title="Quick Create Trip Package"
        subtitle="Publish a curated travel itinerary for approval"
      >
        <form onSubmit={handleCreatePackage} className="space-y-4">
          <div>
            <label className={labelClass}>Package Title</label>
            <input
              required
              value={pkgTitle}
              onChange={(e) => setPkgTitle(e.target.value)}
              placeholder="e.g., Ha Giang Loop Heritage Expedition"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Destination</label>
            <input
              required
              value={pkgDestination}
              onChange={(e) => setPkgDestination(e.target.value)}
              placeholder="e.g., Ha Giang & Dong Van"
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className={labelClass}>Days</label>
              <input
                type="number"
                min={1}
                value={pkgDays}
                onChange={(e) => setPkgDays(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Nights</label>
              <input
                type="number"
                min={0}
                value={pkgNights}
                onChange={(e) => setPkgNights(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Price (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={pkgPrice}
                onChange={(e) => setPkgPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Max Group</label>
              <input
                type="number"
                min={1}
                value={pkgMaxGroup}
                onChange={(e) => setPkgMaxGroup(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuickPackageOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
            >
              Create Package
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
