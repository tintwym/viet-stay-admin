import React, { useMemo, useState } from 'react';
import { CheckSquare, Download, FileSpreadsheet, FileText, Square } from 'lucide-react';
import { day, num, round2, sum, type Rec } from '@/lib/ws/core';
import { HOUSE_IN } from '@/lib/ws/model';
import { useAdminStore } from '../context/AdminStoreContext';
import type { ReportColumnDef } from '../types/admin';
import { exportToCsv, exportToExcel, exportToPdf, formatCurrency, shortId } from '../utils/csv';
import { FilterTabs, ModuleHeader } from './ui/SharedUI';

type ReportDatasetKey =
  | 'bookings'
  | 'customers'
  | 'homestays'
  | 'rooms'
  | 'schedules'
  | 'payments'
  | 'support';

const PREVIEW_LIMIT = 200;

/** Shortens generated IDs for display. Exports keep the full value. */

const pctOf = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
const money = (v: unknown) => round2(num(v));

export function ReportsAnalyticsView() {
  const { state, metrics, ws, notify } = useAdminStore();
  const { m } = ws;
  const currency = state.settings.currency;

  // Same basis as the dashboard: payments received minus completed refunds.
  const ledger = useMemo(() => {
    const refunds = m.refunds.filter((x) => x.status === 'completed');
    const byKey = new Map<string, { received: number; refunded: number; booking?: Rec }>();
    const add = (x: Rec, field: 'received' | 'refunded') => {
      const booking = m.bookingById.get(x.bookingId);
      const key = booking ? booking.id : x.id;
      const row = byKey.get(key) ?? { received: 0, refunded: 0, booking };
      row[field] += num(x.amount);
      byKey.set(key, row);
    };
    m.received.forEach((p) => add(p, 'received'));
    refunds.forEach((x) => add(x, 'refunded'));

    const split = (key: string) => {
      const row = byKey.get(key);
      const received = money(row?.received);
      const refunded = money(row?.refunded);
      const net = money(received - refunded);
      const rate = row?.booking ? num(row.booking.commissionRate) : 100;
      const commission = money((net * rate) / 100);
      return { received, refunded, net, commission, payout: money(net - commission) };
    };

    const rows = state.payments.map((p) => {
      const booking = m.bookingById.get(p.bookingId);
      const hasPayment = m.payments.some((x) => x.bookingId === p.bookingId || x.id === p.id);
      return {
        ...p,
        ref: booking?.ref ?? p.bookingId,
        methodLabel: hasPayment ? p.method : '',
        balance: money(booking ? booking.balance : p.remainingBalance),
        ...split(p.id),
      };
    });
    const listed = new Set(rows.map((x) => x.id));
    for (const x of [...m.received, ...refunds]) {
      const key = m.bookingById.has(x.bookingId) ? x.bookingId : x.id;
      if (listed.has(key)) continue;
      listed.add(key);
      rows.push({
        id: key, bookingId: x.bookingId || '', customerName: x.customer || '', method: 'Other', grossAmount: 0,
        platformFee: 0, netAmount: 0, status: 'Refunded', transactionDate: day(x.refundedOn || x.date),
        ref: x.bookingRef || '', methodLabel: '', balance: 0, ...split(key),
      });
    }

    const entries = Array.from(byKey, ([key, row]) => ({ booking: row.booking, ...split(key) }));
    return {
      rows,
      entries,
      split,
      refunded: money(sum(entries, (e) => e.refunded)),
      commission: money(sum(entries, (e) => e.commission)),
      payout: money(sum(entries, (e) => e.payout)),
    };
  }, [m, state.payments]);

  const [dataset, setDataset] = useState<ReportDatasetKey>('bookings');

  const datasetConfig = useMemo(() => {
    switch (dataset) {
      case 'bookings': {
        const columns: ReportColumnDef<(typeof state.bookings)[number]>[] = [
          { key: 'id', label: 'Booking ID', defaultVisible: true, accessor: (r) => m.bookingById.get(r.id)?.ref || r.id },
          { key: 'customerName', label: 'Customer Name', defaultVisible: true, accessor: (r) => r.customerName },
          { key: 'serviceType', label: 'Service Type', defaultVisible: true, accessor: (r) => r.serviceType },
          { key: 'itemName', label: 'Property / Trip Item', defaultVisible: true, accessor: (r) => r.itemName },
          { key: 'startDate', label: 'Check-In / Start Date', defaultVisible: true, accessor: (r) => r.startDate },
          { key: 'endDate', label: 'Check-Out / End Date', defaultVisible: true, accessor: (r) => r.endDate },
          { key: 'guests', label: 'Guests', defaultVisible: true, accessor: (r) => r.guests },
          { key: 'totalAmount', label: 'Total Amount (USD)', defaultVisible: true, accessor: (r) => money(r.totalAmount) },
          { key: 'revenue', label: 'Revenue Received (USD)', defaultVisible: true, accessor: (r) => ledger.split(r.id).net },
          { key: 'paymentStatus', label: 'Payment Status', defaultVisible: true, accessor: (r) => r.paymentStatus },
          { key: 'status', label: 'Booking Status', defaultVisible: true, accessor: (r) => r.status },
          { key: 'createdAt', label: 'Created Date', defaultVisible: false, accessor: (r) => r.createdAt },
        ];
        return {
          title: 'Bookings & Revenue Report',
          filename: 'an-viet-bookings-report.csv',
          rows: state.bookings,
          columns,
        };
      }
      case 'customers': {
        const columns: ReportColumnDef<(typeof state.customers)[number]>[] = [
          { key: 'id', label: 'Customer ID', defaultVisible: true, accessor: (r) => r.id },
          { key: 'fullName', label: 'Full Name', defaultVisible: true, accessor: (r) => r.fullName },
          { key: 'email', label: 'Email Address', defaultVisible: true, accessor: (r) => r.email },
          { key: 'phone', label: 'Phone Number', defaultVisible: true, accessor: (r) => r.phone },
          { key: 'nationality', label: 'Nationality', defaultVisible: true, accessor: (r) => r.nationality },
          { key: 'address', label: 'Address', defaultVisible: false, accessor: (r) => r.address ?? '' },
          { key: 'tier', label: 'Account Tier', defaultVisible: true, accessor: (r) => r.tier },
          { key: 'status', label: 'Account Status', defaultVisible: true, accessor: (r) => r.status },
          {
            key: 'verification',
            label: 'Verification',
            defaultVisible: false,
            accessor: (r) => {
              const v = r.verification;
              const count = [v?.email, v?.phone, v?.identity].filter(Boolean).length;
              return `${count}/3 Verified`;
            },
          },
          { key: 'totalBookings', label: 'Total Bookings', defaultVisible: true, accessor: (r) => r.totalBookings },
          { key: 'totalSpend', label: 'Lifetime Spend (USD)', defaultVisible: true, accessor: (r) => money(r.totalSpend) },
          { key: 'registeredAt', label: 'Registered Date', defaultVisible: true, accessor: (r) => r.registeredAt },
          { key: 'lastActiveAt', label: 'Last Active Date', defaultVisible: false, accessor: (r) => r.lastActiveAt },
        ];
        return {
          title: 'Customer Directory Report',
          filename: 'an-viet-customers-report.csv',
          rows: state.customers,
          columns,
        };
      }
      case 'homestays': {
        const columns: ReportColumnDef<(typeof state.homestays)[number]>[] = [
          { key: 'id', label: 'Property ID', defaultVisible: true, accessor: (r) => r.id },
          { key: 'name', label: 'Homestay Name', defaultVisible: true, accessor: (r) => r.name },
          { key: 'location', label: 'Location', defaultVisible: true, accessor: (r) => r.location },
          { key: 'province', label: 'Province', defaultVisible: false, accessor: (r) => r.province ?? '' },
          { key: 'region', label: 'Region', defaultVisible: true, accessor: (r) => r.region },
          { key: 'ownerType', label: 'Owner Type', defaultVisible: false, accessor: (r) => (r.hostName ? r.ownerType ?? '' : '') },
          { key: 'hostName', label: 'Host Name', defaultVisible: true, accessor: (r) => r.hostName || HOUSE_IN },
          { key: 'hostEmail', label: 'Host Email', defaultVisible: false, accessor: (r) => r.hostEmail },
          { key: 'totalRooms', label: 'Total Rooms', defaultVisible: true, accessor: (r) => r.totalRooms },
          { key: 'basePricePerNight', label: 'Base Nightly Rate (USD)', defaultVisible: true, accessor: (r) => r.basePricePerNight },
          { key: 'rating', label: 'Guest Rating', defaultVisible: true, accessor: (r) => num(m.stayById.get(r.id)?.rating) || '' },
          { key: 'revenue', label: 'Revenue Received (USD)', defaultVisible: true, accessor: (r) => money(sum(ledger.entries.filter((e) => e.booking?.selection === `homestay:${r.id}`), (e) => e.net)) },
          { key: 'featured', label: 'Featured', defaultVisible: false, accessor: (r) => (r.featured ? 'Yes' : 'No') },
          { key: 'propertyStatus', label: 'Property Status', defaultVisible: true, accessor: (r) => r.propertyStatus ?? 'Active' },
          { key: 'approvalStatus', label: 'Approval Status', defaultVisible: true, accessor: (r) => r.approvalStatus },
          { key: 'createdAt', label: 'Onboarded Date', defaultVisible: false, accessor: (r) => r.createdAt },
        ];
        return {
          title: 'Homestay Portfolio Report',
          filename: 'an-viet-homestays-report.csv',
          rows: state.homestays,
          columns,
        };
      }
      case 'rooms': {
        const columns: ReportColumnDef<(typeof state.rooms)[number]>[] = [
          { key: 'id', label: 'Room ID', defaultVisible: true, accessor: (r) => r.id },
          { key: 'roomCode', label: 'Room Code', defaultVisible: true, accessor: (r) => r.roomCode },
          { key: 'homestayName', label: 'Homestay Property', defaultVisible: true, accessor: (r) => r.homestayName },
          { key: 'roomType', label: 'Room Name', defaultVisible: true, accessor: (r) => r.roomType },
          { key: 'roomCategory', label: 'Room Type', defaultVisible: true, accessor: (r) => r.roomCategory ?? '' },
          { key: 'maxAdults', label: 'Max Adults', defaultVisible: true, accessor: (r) => r.maxAdults ?? r.capacity },
          { key: 'maxChildren', label: 'Max Children', defaultVisible: false, accessor: (r) => r.maxChildren ?? 0 },
          { key: 'totalUnits', label: 'Total Units', defaultVisible: true, accessor: (r) => r.totalUnits ?? 1 },
          { key: 'availableUnits', label: 'Available Units', defaultVisible: true, accessor: (r) => r.availableUnits ?? 0 },
          { key: 'pricePerNight', label: 'Standard Rate (USD)', defaultVisible: true, accessor: (r) => r.pricePerNight },
          { key: 'seasonalPrice', label: 'Seasonal Rate (USD)', defaultVisible: false, accessor: (r) => r.seasonalPrice ?? '' },
          { key: 'weekendPrice', label: 'Weekend Rate (USD)', defaultVisible: false, accessor: (r) => r.specialPricing?.weekendPrice ?? '' },
          { key: 'amenities', label: 'Facilities', defaultVisible: false, accessor: (r) => (r.amenities ?? []).join('; ') },
          { key: 'status', label: 'Maintenance Status', defaultVisible: true, accessor: (r) => (r.roomStatus === 'Inactive' ? '' : r.status) },
          { key: 'roomStatus', label: 'Room Status', defaultVisible: true, accessor: (r) => r.roomStatus ?? 'Active' },
        ];
        return {
          title: 'Room Inventory & Availability Report',
          filename: 'an-viet-rooms-report.csv',
          rows: state.rooms,
          columns,
        };
      }
      case 'schedules': {
        const columns: ReportColumnDef<(typeof state.tripSchedules)[number]>[] = [
          { key: 'id', label: 'Schedule ID', defaultVisible: true, accessor: (r) => r.id },
          { key: 'packageTitle', label: 'Trip Package', defaultVisible: true, accessor: (r) => r.packageTitle },
          { key: 'departureDate', label: 'Departure Date', defaultVisible: true, accessor: (r) => r.departureDate },
          { key: 'departureTime', label: 'Departure Time', defaultVisible: false, accessor: (r) => r.departureTime ?? '' },
          { key: 'returnDate', label: 'Return Date', defaultVisible: true, accessor: (r) => r.returnDate },
          { key: 'returnTime', label: 'Return Time', defaultVisible: false, accessor: (r) => r.returnTime ?? '' },
          { key: 'guideName', label: 'Assigned Tour Guide', defaultVisible: true, accessor: (r) => r.guideName },
          { key: 'transportName', label: 'Transportation', defaultVisible: true, accessor: (r) => r.transportName },
          { key: 'totalSeats', label: 'Total Seats', defaultVisible: true, accessor: (r) => r.totalSeats },
          { key: 'bookedSeats', label: 'Booked Seats', defaultVisible: true, accessor: (r) => r.bookedSeats },
          { key: 'availableSeats', label: 'Available Seats', defaultVisible: true, accessor: (r) => Math.max(0, num(r.totalSeats) - num(r.bookedSeats)) },
          { key: 'status', label: 'Schedule Status', defaultVisible: true, accessor: (r) => r.status },
        ];
        return {
          title: 'Trip Schedules & Seat Capacity Report',
          filename: 'an-viet-trip-schedules-report.csv',
          rows: state.tripSchedules,
          columns,
        };
      }
      case 'payments': {
        const columns: ReportColumnDef<(typeof ledger.rows)[number]>[] = [
          { key: 'id', label: 'Transaction ID', defaultVisible: false, accessor: (r) => r.id },
          { key: 'bookingId', label: 'Booking ID', defaultVisible: true, accessor: (r) => r.ref },
          { key: 'customerName', label: 'Customer Name', defaultVisible: true, accessor: (r) => r.customerName },
          { key: 'method', label: 'Payment Method', defaultVisible: true, accessor: (r) => r.methodLabel },
          { key: 'grossAmount', label: 'Gross Amount (USD)', defaultVisible: true, accessor: (r) => money(r.grossAmount) },
          { key: 'received', label: 'Received (USD)', defaultVisible: true, accessor: (r) => r.received },
          { key: 'refunded', label: 'Refunded (USD)', defaultVisible: false, accessor: (r) => r.refunded },
          { key: 'revenue', label: 'Net Revenue (USD)', defaultVisible: true, accessor: (r) => r.net },
          { key: 'balance', label: 'Outstanding (USD)', defaultVisible: false, accessor: (r) => r.balance },
          { key: 'platformFee', label: 'Platform Commission (USD)', defaultVisible: true, accessor: (r) => r.commission },
          { key: 'netAmount', label: 'Provider Share (USD)', defaultVisible: true, accessor: (r) => r.payout },
          { key: 'status', label: 'Payment Status', defaultVisible: true, accessor: (r) => r.status },
          { key: 'transactionDate', label: 'Transaction Date', defaultVisible: true, accessor: (r) => day(r.transactionDate) },
        ];
        return {
          title: 'Financial Ledger & Commission Report',
          filename: 'an-viet-financial-ledger-report.csv',
          rows: ledger.rows,
          columns,
        };
      }
      case 'support': {
        const columns: ReportColumnDef<(typeof state.supportTickets)[number]>[] = [
          { key: 'id', label: 'Ticket ID', defaultVisible: true, accessor: (r) => r.id },
          { key: 'customerName', label: 'Customer Name', defaultVisible: true, accessor: (r) => r.customerName },
          { key: 'customerEmail', label: 'Customer Email', defaultVisible: false, accessor: (r) => r.customerEmail },
          { key: 'subject', label: 'Subject', defaultVisible: true, accessor: (r) => r.subject },
          { key: 'category', label: 'Category', defaultVisible: true, accessor: (r) => r.category },
          { key: 'priority', label: 'Priority', defaultVisible: true, accessor: (r) => r.priority },
          { key: 'assignedAgent', label: 'Assigned Agent', defaultVisible: true, accessor: (r) => r.assignedAgent },
          { key: 'status', label: 'Ticket Status', defaultVisible: true, accessor: (r) => r.status },
          { key: 'createdAt', label: 'Created Date', defaultVisible: true, accessor: (r) => day(r.createdAt) },
        ];
        return {
          title: 'Customer Support Report',
          filename: 'an-viet-support-report.csv',
          rows: state.supportTickets,
          columns,
        };
      }
    }
  }, [dataset, state, m, ledger]);

  const [selectedColsByDataset, setSelectedColsByDataset] = useState<
    Partial<Record<ReportDatasetKey, string[]>>
  >({});

  const activeColumnKeys = useMemo(() => {
    const stored = selectedColsByDataset[dataset];
    if (stored && stored.length > 0) return stored;
    return datasetConfig.columns.filter((c) => c.defaultVisible).map((c) => c.key);
  }, [dataset, datasetConfig.columns, selectedColsByDataset]);

  const activeColumns = useMemo(
    () =>
      (datasetConfig.columns as ReportColumnDef<unknown>[]).filter((c) =>
        activeColumnKeys.includes(c.key),
      ),
    [datasetConfig.columns, activeColumnKeys],
  );

  const toggleColumn = (key: string) => {
    setSelectedColsByDataset((prev) => {
      const current = prev[dataset] ?? datasetConfig.columns.filter((c) => c.defaultVisible).map((c) => c.key);
      const exists = current.includes(key);
      if (exists && current.length === 1) return prev; // Keep at least 1 column
      const next = exists ? current.filter((k) => k !== key) : [...current, key];
      return { ...prev, [dataset]: next };
    });
  };

  const selectAllColumns = () => {
    setSelectedColsByDataset((prev) => ({
      ...prev,
      [dataset]: datasetConfig.columns.map((c) => c.key),
    }));
  };

  const exportColumns = useMemo(
    () =>
      activeColumns.map((col) => ({
        key: col.key,
        label: col.label,
        accessor: col.accessor,
      })),
    [activeColumns],
  );

  const rows = datasetConfig.rows as unknown[];
  const previewRows = rows.slice(0, PREVIEW_LIMIT);
  const hasRows = () => {
    if (!rows.length) notify('There are no records to export in this report', 'error');
    return rows.length > 0;
  };

  const handleDownloadExcel = () => {
    if (!hasRows()) return;
    exportToExcel(
      datasetConfig.filename,
      exportColumns,
      datasetConfig.rows as unknown[],
      datasetConfig.title,
    );
  };

  const handleDownloadCsv = () => {
    if (!hasRows()) return;
    exportToCsv(
      datasetConfig.filename,
      exportColumns,
      datasetConfig.rows as unknown[],
    );
  };

  const handleDownloadPdf = () => {
    if (!hasRows()) return;
    exportToPdf(
      datasetConfig.filename,
      datasetConfig.title,
      exportColumns,
      datasetConfig.rows as unknown[],
    );
  };

  // Analytics calculations
  const revenueByService = useMemo(() => {
    const groups: Record<string, number> = {
      Homestay: 0,
      'Trip Package': 0,
      Combined: 0,
    };
    const typeOf = new Map(state.bookings.map((b) => [b.id, b.serviceType]));
    ledger.entries.forEach((e) => {
      const key = (e.booking && typeOf.get(e.booking.id)) || 'Unassigned';
      groups[key] = (groups[key] ?? 0) + e.net;
    });
    const total = sum(Object.values(groups), (v) => Math.max(0, v));
    return Object.entries(groups).map(([name, amount]) => ({
      name,
      amount: money(amount),
      pct: Math.min(100, pctOf(Math.max(0, amount), total)),
    }));
  }, [ledger, state.bookings]);

  const usableRooms = sum(m.homestays, (h) => num(h.usable));
  const activeSchedules = state.tripSchedules.filter((s) => s.status !== 'Cancelled');
  const totalSeats = sum(activeSchedules, (s) => num(s.totalSeats));
  const bookedSeats = sum(activeSchedules, (s) => num(s.bookedSeats));
  const ratedReviews = state.reviews.filter((r) => !r.sample && r.status === 'Published' && num(r.rating) > 0);
  const avgRating = ratedReviews.length ? sum(ratedReviews, (r) => num(r.rating)) / ratedReviews.length : 0;

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Reports & Analytics"
        description="Analyze performance metrics, customize report columns, preview structured tables, and download reports in Excel, CSV, or PDF."
        onExportExcel={handleDownloadExcel}
        onExportCsv={handleDownloadCsv}
        onExportPdf={handleDownloadPdf}
      />

      {/* Analytics KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Net Revenue Received
          </span>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {formatCurrency(metrics.totalRevenue, currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {ledger.entries.length
              ? `${formatCurrency(ledger.commission, currency)} platform · ${formatCurrency(ledger.payout, currency)} providers${
                  ledger.refunded > 0 ? ` · after ${formatCurrency(ledger.refunded, currency)} refunds` : ''
                }`
              : 'No payments received yet'}
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Room Occupancy Rate
          </span>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {usableRooms > 0 ? `${Math.min(100, num(metrics.occupancyRate))}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {usableRooms > 0
              ? `${metrics.occupiedRooms} of ${usableRooms} bookable rooms occupied tonight`
              : 'No bookable rooms'}
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Trip Seat Utilization
          </span>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {totalSeats > 0 ? `${pctOf(bookedSeats, totalSeats)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {totalSeats > 0 ? `${metrics.availableSeats} open seats across upcoming trips` : 'No scheduled trips'}
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Avg. Guest Rating
          </span>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {avgRating > 0 ? `${avgRating.toFixed(1)} / 5.0` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {ratedReviews.length
              ? `Across ${ratedReviews.length} published ${ratedReviews.length === 1 ? 'review' : 'reviews'}`
              : 'No published reviews yet'}
          </p>
        </div>
      </div>

      {/* Revenue Breakdown by Channel */}
      <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
          Revenue Distribution by Service Line
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {ledger.entries.length ? 'Payments received, less completed refunds.' : 'No payments have been received yet.'}
        </p>
        <div className={`mt-4 grid grid-cols-1 gap-6 ${revenueByService.length > 3 ? 'md:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-3'}`}>
          {revenueByService.map((item) => (
            <div key={item.name}>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-slate-700 dark:text-slate-300">{item.name}</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatCurrency(item.amount, currency)} · {item.pct}%
                </span>
              </div>
              <div className="mt-2 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-teal-700 dark:bg-teal-500 rounded-full"
                  style={{ width: `${item.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Custom Report Builder & Column Selector */}
      <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Exportable Report & Column Builder
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select a dataset, toggle the exact report columns you want included, and download {datasetConfig.title} as Excel, CSV, or PDF.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={!rows.length}
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 hover:bg-teal-800 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={!rows.length}
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              <span>CSV (.csv)</span>
            </button>
            <button
              type="button"
              disabled={!rows.length}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FileText className="w-4 h-4 text-rose-700 dark:text-rose-400" />
              <span>PDF (.pdf)</span>
            </button>
          </div>
        </div>

        {/* Dataset Selector */}
        <FilterTabs<ReportDatasetKey>
          value={dataset}
          onChange={setDataset}
          options={[
            { value: 'bookings', label: 'Bookings', count: state.bookings.length },
            { value: 'customers', label: 'Customers', count: state.customers.length },
            { value: 'homestays', label: 'Homestays', count: state.homestays.length },
            { value: 'rooms', label: 'Rooms', count: state.rooms.length },
            { value: 'schedules', label: 'Trip Schedules', count: state.tripSchedules.length },
            { value: 'payments', label: 'Payments', count: ledger.rows.length },
            { value: 'support', label: 'Support Tickets', count: state.supportTickets.length },
          ]}
        />

        {/* Report Columns Selector */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Report Columns ({activeColumns.length} of {datasetConfig.columns.length} selected)
            </span>
            <button
              type="button"
              onClick={selectAllColumns}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Select All Columns
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {datasetConfig.columns.map((col) => {
              const checked = activeColumnKeys.includes(col.key);
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => toggleColumn(col.key)}
                  className={`flex items-center gap-2 px-3 py-2 text-xs rounded-lg border text-left transition-colors cursor-pointer ${
                    checked
                      ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-slate-100 font-medium'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span className="truncate">{col.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Report Columns Preview Table */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {activeColumns.map((col) => {
                    const isNumericCol = previewRows.some(
                      (row) => typeof col.accessor(row) === 'number',
                    );
                    return (
                      <th
                        key={col.key}
                        className={`py-3 px-4 whitespace-nowrap ${isNumericCol ? 'text-right' : 'text-left'}`}
                      >
                        {col.label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={Math.max(1, activeColumns.length)} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                      No records available for this report yet.
                    </td>
                  </tr>
                )}
                {previewRows.map((row, idx) => (
                  <tr
                    key={idx}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    {activeColumns.map((col) => {
                      const raw = col.accessor(row);
                      const isNumeric = typeof raw === 'number' && Number.isFinite(raw);
                      const text = raw === null || raw === undefined || (typeof raw === 'number' && !isNumeric) ? '' : String(raw);
                      const shown = !text ? '—' : (col.key === 'id' || col.key === 'bookingId') && dataset !== 'homestays' ? shortId(text) : text;
                      return (
                        <td
                          key={col.key}
                          title={text && shown !== text ? text : undefined}
                          className={`py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap ${
                            isNumeric ? 'text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100' : ''
                          }`}
                        >
                          {shown}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > PREVIEW_LIMIT && (
            <p className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              Showing the first {PREVIEW_LIMIT} of {rows.length} records. Downloads include every record.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
