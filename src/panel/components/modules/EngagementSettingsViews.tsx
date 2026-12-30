import React, { useMemo, useRef, useState } from 'react';
import { ComboInput, Dropdown } from '@/components/ui/dropdown';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Globe,
  Headphones,
  ImageIcon,
  Lock,
  MessageSquare,
  Paperclip,
  Pencil,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  TicketCheck,
  Trash2,
  Upload,
  UserCheck,
  Wand2,
} from 'lucide-react';
import { promosRes, ticketsRes } from '@/components/ws/engage';
import { GROUPS } from '@/components/ws/shared';
import { addDays, label as wsLabel, round2, type Doc, type Rec } from '@/lib/ws/core';
import type { Model } from '@/lib/ws/model';
import { useAdminStore } from '../../context/AdminStoreContext';
import { keyOf, PROMO, ROLE, SCOPE, T_CAT, T_PRI, T_STATUS, TIER } from '../../data/map';
import type {
  Booking,
  CouponValidationResult,
  Customer,
  Promotion,
  PromotionServiceScope,
  PromotionStatus,
  Review,
  SupportFaqItem,
  SupportResponseTemplate,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../types/admin';
import {
  dayFromNow,
  exportToCsv,
  exportToExcel,
  exportToPdf,
  formatCurrency,
  formatDateTime,
  formatShortDate,
  numOr,
  shortId,
} from '../../utils/csv';
import {
  EmptyState,
  FilterTabs,
  inputClass,
  labelClass,
  Modal,
  ModuleHeader,
  StatusText,
} from '../ui/SharedUI';

/** Backend IDs start with a prefix and timestamp, so the tail is the distinctive part. */

const bookingRef = (m: Model, id: string) => {
  const ref = String(m.bookingById.get(id)?.ref ?? id);
  return ref !== id ? ref : shortId(id);
};

const withCurrent = <V extends string>(options: readonly V[], current?: V | ''): V[] =>
  current && !options.includes(current) ? [...options, current] : [...options];

const formatRating = (rating: number) => (rating > 0 ? rating.toFixed(1) : '—');

/** Blocks double submits while a mutation is running. */
function useSubmit(saving: boolean) {
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const submit = async (fn: () => Promise<boolean>) => {
    if (lock.current) return false;
    lock.current = true;
    setPending(true);
    try {
      return await fn();
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  return { busy: pending || saving, submit };
}

type ReviewCategoryTab =
  | 'ALL'
  | 'Homestay'
  | 'Trip Package'
  | 'Tour Guide'
  | 'Transportation'
  | 'REPORTED';

type ReviewStatusFilter = 'ALL' | 'Pending' | 'Published' | 'Hidden' | 'Reported' | 'Sample';

const normalizeStatus = (r: Review): ReviewStatusFilter =>
  r.sample ? 'Sample' : r.status === 'Flagged' ? 'Reported' : r.status;

export function ReviewsRatingsView() {
  const {
    ws,
    state,
    saving,
    notify,
    updateReview,
    deleteReview,
    replyAsProvider,
    reportReview,
    verifyReviewBooking,
  } = useAdminStore();
  const canWrite = ws.can('reviews');
  const { busy, submit } = useSubmit(saving);

  const [search, setSearch] = useState('');
  const [categoryTab, setCategoryTab] = useState<ReviewCategoryTab>('ALL');
  const [statusFilter, setStatusFilter] = useState<ReviewStatusFilter>('ALL');
  const [showRatingsBreakdown, setShowRatingsBreakdown] = useState(false);

  // Modals
  const [detailTarget, setDetailTarget] = useState<Review | null>(null);
  const [replyTarget, setReplyTarget] = useState<{
    review: Review;
    mode: 'provider' | 'admin';
  } | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replySenderName, setReplySenderName] = useState('');

  const [reportTarget, setReportTarget] = useState<Review | null>(null);
  const [reportBy, setReportBy] = useState<'Customer' | 'Provider'>('Provider');
  const [reportReason, setReportReason] = useState('');

  const [verifyTarget, setVerifyTarget] = useState<Review | null>(null);
  const [verifyBookingInput, setVerifyBookingInput] = useState('');

  const completedBookings = useMemo(
    () => state.bookings.filter((b) => b.status === 'Completed'),
    [state.bookings],
  );
  const completedIds = useMemo(() => new Set(completedBookings.map((b) => b.id)), [completedBookings]);
  const isVerified = (r: Review) => !r.sample && Boolean(r.bookingId && completedIds.has(r.bookingId));

  const matchesService = (r: Review, b: Booking) =>
    !r.targetId ||
    b.itemId === r.targetId ||
    [b.assignments?.homestayId, b.assignments?.tripPackageId, b.assignments?.guideId, b.assignments?.transportId].includes(r.targetId);
  const sameCustomer = (r: Review, b: Booking) =>
    b.customerName.trim().toLowerCase() === r.customerName.trim().toLowerCase();

  // A booking recorded by the backend on the review itself cannot be replaced.
  const lockedBooking = (r: Review) =>
    String(ws.m.reviews.find((x) => x.id === r.id)?.core?.bookingId ?? '');

  const verifyOptions = useMemo(() => {
    if (!verifyTarget) return [];
    const locked = lockedBooking(verifyTarget);
    const rank = (b: Booking) => (sameCustomer(verifyTarget, b) ? 0 : 2) + (matchesService(verifyTarget, b) ? 0 : 1);
    return completedBookings.filter((b) => !locked || b.id === locked).sort((a, b) => rank(a) - rank(b));
  }, [verifyTarget, completedBookings, ws.m]);

  const openVerify = (r: Review) => {
    const locked = lockedBooking(r);
    const suggested =
      r.bookingId && completedIds.has(r.bookingId)
        ? r.bookingId
        : locked
          ? ''
          : completedBookings.find((b) => sameCustomer(r, b) && matchesService(r, b))?.id ?? '';
    setVerifyTarget(r);
    setVerifyBookingInput(suggested);
  };

  // Live Rating Management Calculations (calculated from Published reviews)
  const ratingStats = useMemo(() => {
    const real = state.reviews.filter((r) => !r.sample);
    const published = real.filter((r) => normalizeStatus(r) === 'Published' && r.rating > 0);
    const calcAvg = (list: Review[]) =>
      list.length > 0
        ? (list.reduce((sum, r) => sum + r.rating, 0) / list.length).toFixed(1)
        : '—';

    const byTargetMap = new Map<
      string,
      { targetName: string; targetType: Review['targetType']; sum: number; count: number }
    >();
    for (const r of published) {
      const key = `${r.targetType}:${r.targetName}`;
      const existing = byTargetMap.get(key) ?? {
        targetName: r.targetName,
        targetType: r.targetType,
        sum: 0,
        count: 0,
      };
      existing.sum += r.rating;
      existing.count += 1;
      byTargetMap.set(key, existing);
    }

    const perItemRatings = Array.from(byTargetMap.values())
      .map((item) => ({
        ...item,
        avg: (item.sum / item.count).toFixed(1),
      }))
      .sort((a, b) => Number(b.avg) - Number(a.avg) || b.count - a.count);

    const distribution = [5, 4, 3, 2, 1].map((stars) => {
      const count = published.filter((r) => Math.round(r.rating) === stars).length;
      const pct = published.length > 0 ? Math.round((count / published.length) * 100) : 0;
      return { stars, count, pct };
    });

    return {
      publishedCount: published.length,
      overallAvg: calcAvg(published),
      homestayAvg: calcAvg(published.filter((r) => r.targetType === 'Homestay')),
      tripAvg: calcAvg(published.filter((r) => r.targetType === 'Trip Package')),
      guideAvg: calcAvg(published.filter((r) => r.targetType === 'Tour Guide')),
      transportAvg: calcAvg(published.filter((r) => r.targetType === 'Transportation')),
      realCount: real.length,
      sampleCount: state.reviews.length - real.length,
      verifiedCount: real.filter(isVerified).length,
      reportedCount: real.filter((r) => normalizeStatus(r) === 'Reported').length,
      pendingCount: real.filter((r) => normalizeStatus(r) === 'Pending').length,
      distribution,
      perItemRatings,
    };
  }, [state.reviews, completedIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.reviews.filter((r) => {
      const st = normalizeStatus(r);
      if (categoryTab === 'REPORTED') {
        if (st !== 'Reported') return false;
      } else if (categoryTab !== 'ALL' && r.targetType !== categoryTab) {
        return false;
      }
      if (statusFilter !== 'ALL' && st !== statusFilter) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        shortId(r.id).toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        (r.targetName ?? '').toLowerCase().includes(q) ||
        r.comment.toLowerCase().includes(q) ||
        (r.bookingId ?? '').toLowerCase().includes(q) ||
        (r.bookingId ? bookingRef(ws.m, r.bookingId) : '').toLowerCase().includes(q) ||
        (r.providerName ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.reviews, search, categoryTab, statusFilter]);

  const handleExportCsv = () => {
    exportToCsv(
      'an-viet-reviews.csv',
      [
        { key: 'id', label: 'Review ID', accessor: (r) => r.id },
        { key: 'bookingId', label: 'Booking Ref', accessor: (r) => r.bookingId ?? 'Unlinked' },
        { key: 'verifiedBooking', label: 'Verified Booking', accessor: (r) => (isVerified(r) ? 'Verified' : 'Unverified') },
        { key: 'customerName', label: 'Customer', accessor: (r) => r.customerName },
        { key: 'targetType', label: 'Category', accessor: (r) => r.targetType },
        { key: 'targetName', label: 'Service Item', accessor: (r) => r.targetName },
        { key: 'rating', label: 'Rating', accessor: (r) => r.rating },
        { key: 'comment', label: 'Comment', accessor: (r) => r.comment },
        { key: 'providerReply', label: 'Provider Reply', accessor: (r) => r.providerReply ?? '' },
        { key: 'status', label: 'Status', accessor: (r) => normalizeStatus(r) },
        { key: 'createdAt', label: 'Date', accessor: (r) => r.createdAt },
      ],
      filtered,
    );
  };

  const handleExportExcel = () => {
    exportToExcel(
      'an-viet-reviews.xlsx',
      [
        { key: 'id', label: 'Review ID', accessor: (r) => r.id },
        { key: 'bookingId', label: 'Booking Ref', accessor: (r) => r.bookingId ?? 'Unlinked' },
        { key: 'customerName', label: 'Customer', accessor: (r) => r.customerName },
        { key: 'targetType', label: 'Category', accessor: (r) => r.targetType },
        { key: 'targetName', label: 'Service Item', accessor: (r) => r.targetName },
        { key: 'rating', label: 'Rating', accessor: (r) => r.rating },
        { key: 'status', label: 'Status', accessor: (r) => normalizeStatus(r) },
        { key: 'createdAt', label: 'Date', accessor: (r) => r.createdAt },
      ],
      filtered,
      'Reviews & Ratings',
    );
  };

  const handleExportPdf = () => {
    exportToPdf(
      'an-viet-reviews.pdf',
      'AN VIET Customer Reviews & Ratings Report',
      [
        { key: 'id', label: 'ID', accessor: (r) => r.id },
        { key: 'targetType', label: 'Category', accessor: (r) => r.targetType },
        { key: 'targetName', label: 'Service', accessor: (r) => r.targetName },
        { key: 'customerName', label: 'Customer', accessor: (r) => r.customerName },
        { key: 'rating', label: 'Rating', accessor: (r) => r.rating > 0 ? `${r.rating.toFixed(1)} ★` : '—' },
        { key: 'bookingId', label: 'Booking', accessor: (r) => r.bookingId ?? '—' },
        { key: 'status', label: 'Status', accessor: (r) => normalizeStatus(r) },
      ],
      filtered,
    );
  };

  const handleSaveReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTarget) return;
    const text = replyText.trim();
    if (!text) return notify('Enter a reply.', 'error');
    const ok = await submit(() =>
      replyTarget.mode === 'provider'
        ? replyAsProvider(replyTarget.review.id, text, replySenderName.trim() || undefined)
        : updateReview(replyTarget.review.id, { adminReply: text }),
    );
    if (!ok) return;
    setReplyTarget(null);
    setReplyText('');
    setReplySenderName('');
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    if (!reportReason.trim()) return notify('Enter a reason for the report.', 'error');
    if (!(await submit(() => reportReview(reportTarget.id, reportBy, reportReason.trim())))) return;
    setReportTarget(null);
    setReportReason('');
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyTarget) return;
    if (!completedIds.has(verifyBookingInput)) return notify('Select a completed booking.', 'error');
    if (!(await submit(() => verifyReviewBooking(verifyTarget.id, verifyBookingInput)))) return;
    setVerifyTarget(null);
    setVerifyBookingInput('');
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Reviews & Ratings"
        description="Moderate homestay, trip package, tour guide, and transportation reviews, verify completed bookings, manage provider responses, and track average ratings."
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search review ID, customer, property, guide, vehicle, or booking ID..."
        onExportCsv={handleExportCsv}
        onExportExcel={handleExportExcel}
        onExportPdf={handleExportPdf}
        primaryActionLabel={showRatingsBreakdown ? 'Hide Rating Breakdown' : 'Rating Breakdown'}
        onPrimaryAction={() => setShowRatingsBreakdown((v) => !v)}
      />

      {/* Rating Management KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500">Overall Published Rating</span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {ratingStats.overallAvg}
            </span>
            <span className="text-xs text-slate-500">/ 5.0 · {ratingStats.publishedCount} published</span>
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500">Homestay & Trip Avg</span>
          <div className="mt-1.5 flex items-baseline gap-3 tabular-nums">
            <span className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {ratingStats.homestayAvg}★ <span className="text-xs font-normal text-slate-500">Homestay</span>
            </span>
            <span className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {ratingStats.tripAvg}★ <span className="text-xs font-normal text-slate-500">Trips</span>
            </span>
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500">Guide & Transport Avg</span>
          <div className="mt-1.5 flex items-baseline gap-3 tabular-nums">
            <span className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {ratingStats.guideAvg}★ <span className="text-xs font-normal text-slate-500">Guides</span>
            </span>
            <span className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {ratingStats.transportAvg}★ <span className="text-xs font-normal text-slate-500">Vehicles</span>
            </span>
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500">Verified Completed Bookings</span>
          <p className="mt-1.5 text-2xl font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
            {ratingStats.verifiedCount} / {ratingStats.realCount}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500">Moderation Queue</span>
          <div className="mt-1.5 flex items-baseline gap-3 tabular-nums">
            <span className="text-lg font-semibold text-amber-700 dark:text-amber-400">
              {ratingStats.pendingCount} <span className="text-xs font-normal text-slate-500">Pending</span>
            </span>
            <span className="text-lg font-semibold text-rose-700 dark:text-rose-400">
              {ratingStats.reportedCount} <span className="text-xs font-normal text-slate-500">Reported</span>
            </span>
          </div>
        </div>
      </div>

      {/* Rating Management Breakdown Panel (Toggleable) */}
      {showRatingsBreakdown && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Star Rating Distribution
            </h3>
            <div className="space-y-2">
              {ratingStats.distribution.map((row) => (
                <div key={row.stars} className="flex items-center gap-3 text-xs">
                  <span className="w-8 font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                    {row.stars}★
                  </span>
                  <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-500 rounded-full"
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                  <span className="w-16 text-right font-mono text-slate-500 tabular-nums">
                    {row.count} ({row.pct}%)
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Calculated Average Ratings by Listing & Provider
            </h3>
            {ratingStats.perItemRatings.length === 0 ? (
              <p className="text-xs text-slate-500">No published reviews available yet.</p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                      <th className="py-2 px-3">Service / Provider</th>
                      <th className="py-2 px-3">Category</th>
                      <th className="py-2 px-3 text-right">Reviews</th>
                      <th className="py-2 px-3 text-right">Average Rating</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {ratingStats.perItemRatings.map((item) => (
                      <tr key={`${item.targetType}-${item.targetName}`}>
                        <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                          {item.targetName || '—'}
                        </td>
                        <td className="py-2 px-3 text-slate-500">{item.targetType}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {item.count}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                          {item.avg} ★
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Category Tabs (All, Homestay, Trip Package, Tour Guide, Transportation, Reported) + Status Filter */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'ALL', label: `All Reviews (${state.reviews.length})` },
              {
                id: 'Homestay',
                label: `Homestay Reviews (${state.reviews.filter((r) => r.targetType === 'Homestay').length})`,
              },
              {
                id: 'Trip Package',
                label: `Trip Reviews (${state.reviews.filter((r) => r.targetType === 'Trip Package').length})`,
              },
              {
                id: 'Tour Guide',
                label: `Guide Reviews (${state.reviews.filter((r) => r.targetType === 'Tour Guide').length})`,
              },
              {
                id: 'Transportation',
                label: `Transportation Reviews (${state.reviews.filter((r) => r.targetType === 'Transportation').length})`,
              },
              {
                id: 'REPORTED',
                label: `Reported Reviews (${ratingStats.reportedCount})`,
              },
            ] as const
          ).map((tab) => {
            const active = categoryTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryTab(tab.id)}
                className={`px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <FilterTabs
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'ALL', label: 'All Statuses', count: state.reviews.length },
            {
              value: 'Pending',
              label: 'Pending',
              count: state.reviews.filter((r) => normalizeStatus(r) === 'Pending').length,
            },
            {
              value: 'Published',
              label: 'Published',
              count: state.reviews.filter((r) => normalizeStatus(r) === 'Published').length,
            },
            {
              value: 'Hidden',
              label: 'Hidden',
              count: state.reviews.filter((r) => normalizeStatus(r) === 'Hidden').length,
            },
            {
              value: 'Reported',
              label: 'Reported',
              count: state.reviews.filter((r) => normalizeStatus(r) === 'Reported').length,
            },
            ...(ratingStats.sampleCount > 0 || statusFilter === 'Sample'
              ? [{ value: 'Sample' as const, label: 'Sample', count: ratingStats.sampleCount }]
              : []),
          ]}
        />
      </div>

      {/* Reviews List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {filtered.length === 0 ? (
          <EmptyState
            title="No reviews match this filter"
            description="Adjust the category tab, status filter, or search query to view customer reviews."
          />
        ) : (
          filtered.map((r) => {
            const st = normalizeStatus(r);
            const verified = isVerified(r);

            return (
              <div
                key={r.id}
                className="p-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"
              >
                <div className="space-y-2 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {!r.sample && (
                      <>
                        <span className="font-mono font-medium text-slate-500" title={r.id}>{shortId(r.id)}</span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                      {r.targetName || '—'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{r.targetType}</span>
                    <span aria-hidden="true">·</span>
                    <span>by {r.customerName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatShortDate(r.createdAt)}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <div className="flex items-center gap-1 text-amber-500">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`w-3.5 h-3.5 ${
                            idx < r.rating
                              ? 'fill-amber-500 text-amber-500'
                              : 'text-slate-300 dark:text-slate-700'
                          }`}
                        />
                      ))}
                      <span className="ml-1 font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                        {formatRating(r.rating)}
                      </span>
                    </div>

                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>

                    <span className="font-mono text-slate-600 dark:text-slate-300">
                      Booking: {r.bookingId ? bookingRef(ws.m, r.bookingId) : 'Unlinked'}
                    </span>

                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>

                    <span
                      className={`font-medium ${
                        verified
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {r.sample ? 'Sample review · read-only' : verified ? 'Verified Completed Stay/Trip' : 'Unverified Booking'}
                    </span>
                  </div>

                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {r.comment}
                  </p>

                  {st === 'Reported' && r.reportReason && (
                    <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">
                          {r.reportedBy ? `Reported by ${r.reportedBy}:` : 'Reported:'}
                        </span>{' '}
                        {r.reportReason}
                      </div>
                    </div>
                  )}

                  {r.providerReply && (
                    <div className="text-xs text-slate-700 dark:text-slate-300 pt-1">
                      <span className="font-semibold text-teal-800 dark:text-teal-300">
                        Provider Response{r.providerName ? ` (${r.providerName})` : ''}:
                      </span>{' '}
                      {r.providerReply}
                    </div>
                  )}

                  {r.adminReply && (
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        Admin Note / Reply:
                      </span>{' '}
                      {r.adminReply}
                    </div>
                  )}
                </div>

                {/* Right Moderation & Response Controls */}
                <div className="flex flex-col items-start lg:items-end gap-2.5 shrink-0">
                  <div className="flex items-center gap-2.5 text-xs">
                    <StatusText status={st} />
                    {!r.sample && (
                    <Dropdown
                      aria-label={`Change review status ${r.id}`}
                      disabled={!canWrite || busy}
                      value={st}
                      onChange={(e) => {
                        if (e.target.value === 'Reported') {
                          setReportTarget(r);
                          setReportBy(r.reportedBy ?? 'Provider');
                          setReportReason(r.reportReason ?? '');
                          return;
                        }
                        void updateReview(r.id, { status: e.target.value as Review['status'] });
                      }}
                      className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 disabled:opacity-40"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Published">Published</option>
                      <option value="Hidden">Hidden</option>
                      <option value="Reported">Reported</option>
                    </Dropdown>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailTarget(r)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Details</span>
                    </button>

                    {!r.sample && (
                    <>
                    {st !== 'Published' && (
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() => updateReview(r.id, { status: 'Published' })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                    )}

                    {st !== 'Hidden' && (
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() => updateReview(r.id, { status: 'Hidden' })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => {
                        setReplyTarget({ review: r, mode: 'provider' });
                        setReplyText(r.providerReply ?? '');
                        setReplySenderName(r.providerName ?? '');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>Provider Reply</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => openVerify(r)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Verify</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => {
                        setReportTarget(r);
                        setReportBy(r.reportedBy ?? 'Provider');
                        setReportReason(r.reportReason ?? '');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>Report</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => deleteReview(r.id)}
                      title="Remove inappropriate review permanently"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                    </>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* MODAL 1: REVIEW DETAILS */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget ? detailTarget.sample ? 'Sample Review Details' : `Review Details · ${shortId(detailTarget.id)}` : ''}
        subtitle={
          detailTarget
            ? [detailTarget.targetType, detailTarget.targetName].filter(Boolean).join(' · ')
            : undefined
        }
      >
        {detailTarget && (() => {
          const linkedBooking = detailTarget.bookingId
            ? state.bookings.find((b) => b.id === detailTarget.bookingId)
            : undefined;
          const st = normalizeStatus(detailTarget);

          return (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-xs text-slate-500">Reviewer</span>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {detailTarget.customerName}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Moderation Status</span>
                  <div className="mt-0.5 text-xs">
                    <StatusText status={st} />
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Booking Reference</span>
                  <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {detailTarget.bookingId ? bookingRef(ws.m, detailTarget.bookingId) : 'No Booking Linked'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Booking Eligibility</span>
                  <p
                    className={`text-xs font-medium ${
                      linkedBooking?.status === 'Completed'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {linkedBooking
                      ? `${linkedBooking.status} · ${linkedBooking.paymentStatus}`
                      : 'Unverified / No Completed Booking'}
                  </p>
                </div>
              </div>

              <div>
                <span className="text-xs font-medium text-slate-500">Customer Rating & Comment</span>
                <div className="flex items-center gap-1 mt-1 text-amber-500">
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <Star
                      key={idx}
                      className={`w-4 h-4 ${
                        idx < detailTarget.rating
                          ? 'fill-amber-500 text-amber-500'
                          : 'text-slate-300 dark:text-slate-700'
                      }`}
                    />
                  ))}
                  <span className="ml-1.5 text-xs font-mono text-slate-700 dark:text-slate-200">
                    {detailTarget.rating > 0 ? `${formatRating(detailTarget.rating)} / 5.0` : '—'}
                  </span>
                </div>
                <p className="mt-2 text-slate-800 dark:text-slate-200">{detailTarget.comment}</p>
              </div>

              {detailTarget.providerReply && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs">
                  <div className="font-semibold text-teal-800 dark:text-teal-300">
                    Provider Reply{detailTarget.providerName ? ` (${detailTarget.providerName})` : ''}
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">
                    {detailTarget.providerReply}
                  </p>
                </div>
              )}

              {detailTarget.adminReply && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Admin Note / Reply (internal)
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">
                    {detailTarget.adminReply}
                  </p>
                </div>
              )}

              {detailTarget.sample && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sample review shown on the website until a real review is published. It cannot be edited.
                </p>
              )}

              {canWrite && !detailTarget.sample && (
                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTarget({ review: detailTarget, mode: 'admin' });
                      setReplyText(detailTarget.adminReply ?? '');
                      setDetailTarget(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Admin Reply</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTarget({ review: detailTarget, mode: 'provider' });
                      setReplyText(detailTarget.providerReply ?? '');
                      setReplySenderName(detailTarget.providerName ?? '');
                      setDetailTarget(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Provider Reply</span>
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* MODAL 2: PROVIDER OR ADMIN RESPONSE */}
      <Modal
        open={Boolean(replyTarget)}
        onClose={() => setReplyTarget(null)}
        title={
          replyTarget?.mode === 'provider'
            ? 'Post Provider Response'
            : 'Add Admin Note / Reply'
        }
        subtitle={
          replyTarget
            ? [replyTarget.review.customerName, replyTarget.review.targetName].filter(Boolean).join(' · ')
            : ''
        }
      >
        <form onSubmit={handleSaveReply} className="space-y-4">
          {replyTarget?.mode === 'provider' && (
            <div>
              <label className={labelClass}>Host / Operator / Guide / Driver Name</label>
              <input
                type="text"
                value={replySenderName}
                onChange={(e) => setReplySenderName(e.target.value)}
                placeholder="e.g. Giang A Phu or Emerald Bay Cruises JSC"
                className={inputClass}
              />
            </div>
          )}
          <div>
            <label className={labelClass}>
              {replyTarget?.mode === 'provider'
                ? 'Provider Public Reply'
                : 'Admin Note / Reply (visible to admins only)'}
            </label>
            <textarea
              rows={3}
              required
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              className={inputClass}
              placeholder={replyTarget?.mode === 'provider' ? 'Write a courteous public response...' : 'Write an internal note or reply...'}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReplyTarget(null)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50"
            >
              Save Reply
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 3: REVIEW VERIFICATION AGAINST COMPLETED BOOKING */}
      <Modal
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title="Verify Review Eligibility"
        subtitle={
          verifyTarget
            ? `${shortId(verifyTarget.id)} · ${verifyTarget.customerName}${verifyTarget.targetName ? ` (${verifyTarget.targetName})` : ''}`
            : undefined
        }
      >
        {verifyTarget && (
          <form onSubmit={handleVerifySubmit} className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Reviews require a linked booking with <span className="font-semibold">Completed</span>{' '}
              status to pass verification.{' '}
              {verifyOptions.length > 0
                ? 'Select an eligible completed booking.'
                : lockedBooking(verifyTarget)
                  ? 'The booking this review was submitted for is not completed.'
                  : 'There are no completed bookings yet.'}
            </p>
            <div>
              <label className={labelClass}>Link Eligible Completed Booking</label>
              <Dropdown
                required
                value={verifyBookingInput}
                onChange={(e) => setVerifyBookingInput(e.target.value)}
                className={inputClass}
              >
                <option value="">-- Select Booking --</option>
                {verifyOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {bookingRef(ws.m, b.id)} · {b.customerName} · {b.itemName} ({formatShortDate(b.startDate)})
                  </option>
                ))}
              </Dropdown>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50"
              >
                Verify Booking Eligibility
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL 4: REPORT REVIEW */}
      <Modal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        title="Flag / Report Review"
        subtitle={
          reportTarget
            ? `${shortId(reportTarget.id)} · ${reportTarget.customerName}${reportTarget.targetName ? ` on ${reportTarget.targetName}` : ''}`
            : undefined
        }
      >
        <form onSubmit={handleReportSubmit} className="space-y-4">
          <div>
            <label className={labelClass}>Reported By</label>
            <Dropdown
              value={reportBy}
              onChange={(e) => setReportBy(e.target.value as 'Customer' | 'Provider')}
              className={inputClass}
            >
              <option value="Provider">Service Provider (Host / Operator / Guide)</option>
              <option value="Customer">Customer / Guest</option>
            </Dropdown>
          </div>
          <div>
            <label className={labelClass}>Report Reason</label>
            <textarea
              rows={3}
              required
              placeholder="Explain the policy violation, spam, or inaccurate booking claim..."
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportTarget(null)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700 cursor-pointer disabled:opacity-50"
            >
              Submit Report
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

type PromotionStatusTab = 'ALL' | PromotionStatus;
type PromotionCampaignFilter = 'ALL' | 'SEASONAL' | 'FEATURED' | 'FIRST_BOOKING';

function normalizePromotionStatus(status: Promotion['status']): PromotionStatus {
  if (status === 'Scheduled') return 'Draft';
  if (status === 'Disabled') return 'Suspended';
  return status;
}

const ELIGIBILITY_GROUPS = [...GROUPS, 'loyalty_silver', 'loyalty_gold'];
const ADAPTER_TIERS: Customer['tier'][] = ['Standard', 'VIP', 'Corporate'];
const SEASONS = ['Tết', 'Summer', 'Mid-Autumn', 'Christmas', 'New Year', 'Peak season', 'Low season'];
const PROMO_CODE = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

const groupLabel = (g: string) => (g === 'all' ? 'All Customers' : g === 'vip' ? 'VIP' : wsLabel(g));

type ValidatorService = 'Homestay' | 'Trip Package' | 'Combined';
const validatorServiceOf = (id: string): ValidatorService =>
  id.startsWith('package:') ? 'Combined' : id.startsWith('tour:') ? 'Trip Package' : 'Homestay';

export function PromotionCouponsView() {
  const {
    ws,
    state,
    saving,
    notify,
    addPromotion,
    updatePromotion,
    deletePromotion,
    checkCoupon,
  } = useAdminStore();
  const currency = state.settings.currency;
  const canWrite = ws.can('promotions');
  const { busy, submit } = useSubmit(saving);

  const rawPromos = useMemo(() => new Map<string, Rec>(ws.m.promos.map((p) => [p.id, p])), [ws.m]);
  const groupOf = (p: Promotion) => String(rawPromos.get(p.id)?.eligibility || 'all');

  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<PromotionStatusTab>('ALL');
  const [campaignFilter, setCampaignFilter] = useState<PromotionCampaignFilter>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<Promotion['discountType']>('Percentage');
  const [discountValue, setDiscountValue] = useState('10');
  const [minSpend, setMinSpend] = useState('');
  const [maxDiscount, setMaxDiscount] = useState('');
  const [maxUses, setMaxUses] = useState('100');
  const [serviceScope, setServiceScope] = useState<PromotionServiceScope>('All Services');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [eligibility, setEligibility] = useState('all');
  const [firstBookingOnly, setFirstBookingOnly] = useState(false);
  const [isSeasonal, setIsSeasonal] = useState(false);
  const [seasonLabel, setSeasonLabel] = useState('');
  const [startDate, setStartDate] = useState(() => dayFromNow(0));
  const [expiryDate, setExpiryDate] = useState('');
  const [featured, setFeatured] = useState(false);
  const [status, setStatus] = useState<PromotionStatus>('Active');

  // Checkout Coupon Validator modal state
  const [validatorOpen, setValidatorOpen] = useState(false);
  const [valCode, setValCode] = useState('');
  const [valEmail, setValEmail] = useState('');
  const [valServiceCategory, setValServiceCategory] = useState<ValidatorService>('Homestay');
  const [valServiceId, setValServiceId] = useState<string>(state.homestays[0]?.id ?? '');
  const [valGuests, setValGuests] = useState('1');
  const [valDate, setValDate] = useState(() => dayFromNow(0));
  const [valEndDate, setValEndDate] = useState(() => dayFromNow(1));
  const [checking, setChecking] = useState(false);
  const [valResult, setValResult] = useState<{ key: string; result: CouponValidationResult } | null>(null);

  const stats = useMemo(() => {
    const normalized = state.promotions.map((p) => ({
      ...p,
      normalizedStatus: normalizePromotionStatus(p.status),
    }));
    const activeCount = normalized.filter((p) => p.normalizedStatus === 'Active').length;
    const draftCount = normalized.filter((p) => p.normalizedStatus === 'Draft').length;
    const expiredCount = normalized.filter((p) => p.normalizedStatus === 'Expired').length;
    const suspendedCount = normalized.filter((p) => p.normalizedStatus === 'Suspended').length;
    const featuredCount = normalized.filter((p) => p.featured).length;
    const seasonalCount = normalized.filter((p) => p.isSeasonal).length;
    const totalRedemptions = normalized.reduce((sum, p) => sum + p.usedCount, 0);
    const totalCapacity = normalized.reduce((sum, p) => sum + p.maxUses, 0);
    return {
      total: normalized.length,
      activeCount,
      draftCount,
      expiredCount,
      suspendedCount,
      featuredCount,
      seasonalCount,
      totalRedemptions,
      totalCapacity,
    };
  }, [state.promotions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.promotions.filter((p) => {
      const st = normalizePromotionStatus(p.status);
      if (statusTab !== 'ALL' && st !== statusTab) return false;
      if (campaignFilter === 'SEASONAL' && !p.isSeasonal) return false;
      if (campaignFilter === 'FEATURED' && !p.featured) return false;
      if (campaignFilter === 'FIRST_BOOKING' && !p.firstBookingOnly) return false;
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q) ||
        (p.seasonLabel ?? '').toLowerCase().includes(q) ||
        p.serviceScope.toLowerCase().includes(q)
      );
    });
  }, [state.promotions, search, statusTab, campaignFilter]);

  const serviceLookup = useMemo(() => {
    const map = new Map<string, string>();
    state.homestays.forEach((h) => map.set(h.id, h.name));
    state.tripPackages.forEach((t) => map.set(t.id, t.title));
    return map;
  }, [state.homestays, state.tripPackages]);

  const servicesFor = (cat: ValidatorService) =>
    cat === 'Homestay'
      ? state.homestays.map((h) => ({ id: h.id, label: h.name }))
      : state.tripPackages
          .filter((t) => validatorServiceOf(t.id) === cat)
          .map((t) => ({ id: t.id, label: t.title }));
  const validatorServiceOptions = servicesFor(valServiceCategory);

  const valPromo = state.promotions.find((p) => p.code.toUpperCase() === valCode.trim().toUpperCase());
  const valNeedsEmail = Boolean(valPromo && (groupOf(valPromo) !== 'all' || valPromo.firstBookingOnly));
  const valKey = JSON.stringify([valCode, valEmail, valServiceId, valGuests, valDate, valEndDate]);
  const validationPreview = valResult?.key === valKey ? valResult.result : null;

  const handleCheckCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checking) return;
    const email = valEmail.trim();
    const guests = numOr(valGuests, 1);
    if (!valCode.trim()) return notify('Enter a coupon code.', 'error');
    if (!serviceLookup.has(valServiceId)) return notify('Select a service to check this coupon.', 'error');
    if (valNeedsEmail && !email) return notify("Enter the customer's email to check eligibility.", 'error');
    if (!valDate) return notify('Select a start date.', 'error');
    if (valEndDate && valEndDate < valDate) return notify('The end date cannot be earlier than the start date.', 'error');
    if (!Number.isInteger(guests) || guests < 1) return notify('Guests must be a whole number of at least 1.', 'error');
    setChecking(true);
    try {
      // A zero amount makes the result use the price the backend calculates for this service.
      const result = await checkCoupon({
        code: valCode.trim(),
        email,
        serviceId: valServiceId,
        bookingAmount: 0,
        checkoutDate: valDate,
        endDate: valEndDate || undefined,
        guests,
      });
      setValResult({ key: valKey, result });
    } finally {
      setChecking(false);
    }
  };

  const generateUniqueCode = () => {
    const prefix = isSeasonal && seasonLabel.trim()
      ? seasonLabel
          .trim()
          .normalize('NFD')
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 6)
      : firstBookingOnly
        ? 'WELCOME'
        : 'ANVIET';
    const existing = new Set(state.promotions.map((p) => p.code.toUpperCase()));
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let candidate = '';
    for (let attempt = 0; attempt < 20; attempt += 1) {
      let suffix = '';
      for (let i = 0; i < 4; i += 1) {
        suffix += chars[Math.floor(Math.random() * chars.length)];
      }
      candidate = `${prefix || 'ANVIET'}-${suffix}`;
      if (!existing.has(candidate)) break;
    }
    setCode(candidate);
  };

  const openCreateModal = () => {
    setEditingId(null);
    setCode('');
    setTitle('');
    setDescription('');
    setDiscountType('Percentage');
    setDiscountValue('10');
    setMinSpend('');
    setMaxDiscount('');
    setMaxUses('100');
    setServiceScope('All Services');
    setSelectedServiceIds([]);
    setEligibility('all');
    setFirstBookingOnly(false);
    setIsSeasonal(false);
    setSeasonLabel('');
    setStartDate(dayFromNow(0));
    setExpiryDate('');
    setFeatured(false);
    setStatus('Active');
    setFormOpen(true);
  };

  const openEditModal = (p: Promotion) => {
    const raw = rawPromos.get(p.id);
    setEditingId(p.id);
    setCode(p.code);
    setTitle(p.title);
    setDescription(p.description ?? '');
    setDiscountType(p.discountType);
    setDiscountValue(String(p.discountValue));
    setMinSpend(p.minBookingAmount ? String(p.minBookingAmount) : '');
    setMaxDiscount(p.maxDiscountAmount !== undefined ? String(p.maxDiscountAmount) : '');
    setMaxUses(String(p.maxUses));
    setServiceScope(p.serviceScope === 'Rooms' ? 'Homestays' : p.serviceScope ?? 'All Services');
    setSelectedServiceIds(p.selectedServiceIds ?? []);
    setEligibility(groupOf(p));
    setFirstBookingOnly(Boolean(p.firstBookingOnly));
    setIsSeasonal(Boolean(p.isSeasonal));
    setSeasonLabel(p.seasonLabel ?? '');
    setStartDate(p.startDate || '');
    setExpiryDate(p.expiryDate || '');
    setFeatured(Boolean(p.featured));
    // "Expired" is derived from the dates and usage, so edit the stored status.
    setStatus(raw ? PROMO.to(raw.baseStatus) : normalizePromotionStatus(p.status));
    setFormOpen(true);
  };

  const editingPromo = editingId ? state.promotions.find((p) => p.id === editingId) : undefined;
  const minUses = Math.max(1, editingPromo?.usedCount ?? 0);

  const toggleServiceId = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const fail = (text: string) => notify(text, 'error');
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode || !title.trim()) return fail('Coupon code and campaign name are required.');
    if (!editingId) {
      if (!PROMO_CODE.test(cleanCode)) return fail("Coupon code must be 3-32 letters, digits, '-' or '_'.");
      if (state.promotions.some((p) => p.code.toUpperCase() === cleanCode)) {
        return fail(`Coupon code "${cleanCode}" already exists.`);
      }
    }
    const pct = discountType === 'Percentage';
    const value = numOr(discountValue);
    if (pct && (value < 1 || value > 100)) return fail('Percentage discount must be between 1 and 100.');
    if (!pct && (!Number.isInteger(value) || value < 1 || value > 10000)) {
      return fail('Fixed discount must be a whole number of USD between 1 and 10,000.');
    }
    const minAmount = numOr(minSpend);
    const cap = pct ? numOr(maxDiscount) : 0;
    if (minAmount < 0 || cap < 0) return fail('Amounts cannot be negative.');
    const uses = numOr(maxUses);
    if (!Number.isInteger(uses) || uses < minUses || uses > 1000000) {
      return fail(`Usage limit must be a whole number between ${minUses} and 1,000,000.`);
    }
    if (startDate && expiryDate && expiryDate < startDate) {
      return fail('Campaign end date cannot be earlier than the start date.');
    }
    if (serviceScope === 'Selected Services' && selectedServiceIds.length === 0) {
      return fail('Select at least one Homestay or Trip Package.');
    }
    if (isSeasonal && !seasonLabel.trim()) return fail('Enter a season or holiday label.');

    const services = serviceScope === 'Selected Services' ? selectedServiceIds : [];
    const season = isSeasonal ? seasonLabel.trim() : '';
    const tier = ADAPTER_TIERS.find((t) => TIER.from(t) === eligibility);
    const payload: Partial<Promotion> = {
      title: title.trim(),
      description: description.trim() || undefined,
      discountType,
      discountValue: value,
      minBookingAmount: minAmount,
      maxDiscountAmount: cap > 0 ? cap : undefined,
      maxUses: uses,
      serviceScope,
      selectedServiceIds: services,
      customerEligibility: tier ? 'Selected Groups' : 'All Customers',
      eligibleTiers: tier ? [tier] : [],
      firstBookingOnly,
      isSeasonal,
      seasonLabel: season,
      startDate,
      expiryDate,
      featured,
      status,
    };

    const save = () => {
      if (eligibility === 'all' || tier) {
        return editingId ? updatePromotion(editingId, payload) : addPromotion({ ...payload, code: cleanCode });
      }
      // The adapter only knows three customer groups; save the others through the resource builder.
      const res = promosRes(ws);
      const row = editingId ? res.rows.find((r) => r.id === editingId) ?? null : null;
      const body: Doc = {
        ...(row ?? res.defaults),
        code: cleanCode,
        name: title.trim(),
        description: description.trim(),
        type: pct ? 'percent' : 'fixed',
        [pct ? 'percent' : 'amount']: value,
        minBooking: minAmount > 0 ? round2(minAmount) : '',
        maxDiscount: cap > 0 ? round2(cap) : '',
        maxRedemptions: uses,
        scope: SCOPE.from(serviceScope),
        services: services.map(keyOf),
        eligibility,
        firstBookingOnly,
        season,
        startDate,
        endDate: expiryDate,
        featured,
        status: PROMO.from(status),
      };
      return ws.run(async () => {
        if (editingId && !row) throw new Error('Record not found');
        await res.save!(body, row);
      }, editingId ? 'Promotion updated' : 'Promotion created');
    };
    if (await submit(save)) setFormOpen(false);
  };

  const handleCopyCode = async (promo: Promotion) => {
    try {
      await navigator.clipboard.writeText(promo.code);
    } catch {
      notify('Could not copy the coupon code.', 'error');
      return;
    }
    setCopiedId(promo.id);
    setTimeout(() => setCopiedId((curr) => (curr === promo.id ? null : curr)), 1800);
  };

  const pickValidatorService = (promo?: Promotion) => {
    const selected = promo?.serviceScope === 'Selected Services'
      ? promo.selectedServiceIds?.find((id) => serviceLookup.has(id))
      : undefined;
    const stay = state.homestays[0]?.id;
    const trip = state.tripPackages[0]?.id;
    const id = selected ?? (promo?.serviceScope === 'Trip Packages' ? trip ?? stay : stay ?? trip) ?? '';
    setValServiceCategory(id ? validatorServiceOf(id) : 'Homestay');
    setValServiceId(id);
  };

  const openValidator = () => {
    if (!serviceLookup.has(valServiceId)) pickValidatorService(valPromo);
    setValResult(null);
    setValidatorOpen(true);
  };

  const openValidatorForPromo = (promo: Promotion) => {
    setValCode(promo.code);
    pickValidatorService(promo);
    setValResult(null);
    setValidatorOpen(true);
  };

  const exportColumns = [
    { key: 'code', label: 'Coupon Code', accessor: (p: Promotion) => p.code },
    { key: 'title', label: 'Campaign Name', accessor: (p: Promotion) => p.title },
    { key: 'discountType', label: 'Type', accessor: (p: Promotion) => p.discountType },
    { key: 'discountValue', label: 'Discount Value', accessor: (p: Promotion) => p.discountValue },
    {
      key: 'maxDiscountAmount',
      label: 'Max Discount (USD)',
      accessor: (p: Promotion) => p.maxDiscountAmount ?? 'Unlimited',
    },
    {
      key: 'minBookingAmount',
      label: 'Min Booking (USD)',
      accessor: (p: Promotion) => p.minBookingAmount,
    },
    { key: 'serviceScope', label: 'Service Selection', accessor: (p: Promotion) => p.serviceScope },
    {
      key: 'customerEligibility',
      label: 'Customer Eligibility',
      accessor: (p: Promotion) => groupLabel(groupOf(p)),
    },
    {
      key: 'firstBookingOnly',
      label: 'First Booking Only',
      accessor: (p: Promotion) => (p.firstBookingOnly ? 'Yes' : 'No'),
    },
    {
      key: 'seasonal',
      label: 'Seasonal Campaign',
      accessor: (p: Promotion) => (p.isSeasonal ? p.seasonLabel || 'Seasonal' : 'No'),
    },
    {
      key: 'featured',
      label: 'Featured Homepage',
      accessor: (p: Promotion) => (p.featured ? 'Yes' : 'No'),
    },
    { key: 'usedCount', label: 'Used', accessor: (p: Promotion) => p.usedCount },
    { key: 'maxUses', label: 'Usage Limit', accessor: (p: Promotion) => p.maxUses },
    { key: 'startDate', label: 'Start Date', accessor: (p: Promotion) => p.startDate },
    { key: 'expiryDate', label: 'End Date', accessor: (p: Promotion) => p.expiryDate },
    {
      key: 'status',
      label: 'Status',
      accessor: (p: Promotion) => normalizePromotionStatus(p.status),
    },
  ];

  const handleExportCsv = () => exportToCsv('an-viet-promotions.csv', exportColumns, filtered);
  const handleExportExcel = () =>
    exportToExcel('an-viet-promotions.xlsx', exportColumns, filtered, 'Promotions');
  const handleExportPdf = () =>
    exportToPdf('an-viet-promotions.pdf', 'Promotions & Coupons Report', exportColumns, filtered);

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Promotion & Coupons"
        description="Manage discount campaigns, coupon limits, customer & service targeting, seasonal offers, homepage featured deals, and checkout validation."
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search coupon code, campaign, season, or service..."
        onExportCsv={handleExportCsv}
        onExportExcel={handleExportExcel}
        onExportPdf={handleExportPdf}
        primaryActionLabel="Create Promotion"
        primaryActionDisabled={!canWrite}
        onPrimaryAction={openCreateModal}
        extraFilters={
          <div className="flex flex-wrap items-center gap-2">
            <Dropdown
              value={campaignFilter}
              onChange={(e) => setCampaignFilter(e.target.value as PromotionCampaignFilter)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <option value="ALL">All Campaign Types</option>
              <option value="SEASONAL">Seasonal Promotions</option>
              <option value="FEATURED">Featured on Homepage</option>
              <option value="FIRST_BOOKING">First Booking Offers</option>
            </Dropdown>
            <button
              type="button"
              onClick={openValidator}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300 hover:bg-teal-100/80 dark:hover:bg-teal-900/40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <TicketCheck className="w-3.5 h-3.5" />
              Validate Checkout Coupon
            </button>
          </div>
        }
      />

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Campaigns</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.activeCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.total} total campaigns · {stats.draftCount} draft
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Featured on Homepage
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.featuredCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Active offers appear on the website homepage</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Seasonal Campaigns
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.seasonalCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Holiday &amp; peak-season schedules</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Redemptions
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {stats.totalRedemptions}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Across {stats.totalCapacity} total coupon limit
          </p>
        </div>
      </div>

      <FilterTabs
        value={statusTab}
        onChange={(v) => setStatusTab(v as PromotionStatusTab)}
        options={[
          { value: 'ALL', label: 'All Promotions', count: stats.total },
          { value: 'Active', label: 'Active', count: stats.activeCount },
          { value: 'Draft', label: 'Draft', count: stats.draftCount },
          { value: 'Expired', label: 'Expired', count: stats.expiredCount },
          { value: 'Suspended', label: 'Suspended', count: stats.suspendedCount },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="No promotions match your filters"
          description="Try clearing the search or campaign filter, or launch a new promotion campaign."
          actionLabel={canWrite ? 'Create Promotion' : undefined}
          onAction={canWrite ? openCreateModal : undefined}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Coupon Code</th>
                  <th className="py-3 px-4 whitespace-nowrap">Campaign Details</th>
                  <th className="py-3 px-4 whitespace-nowrap">Discount &amp; Cap</th>
                  <th className="py-3 px-4 whitespace-nowrap">Services &amp; Eligibility</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Min Spend</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Usage</th>
                  <th className="py-3 px-4 whitespace-nowrap">Promotion Period</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => {
                  const normalizedStatus = normalizePromotionStatus(p.status);
                  const usagePct = p.maxUses > 0 ? Math.min(100, Math.round((p.usedCount / p.maxUses) * 100)) : 0;
                  const group = groupOf(p);
                  const eligibilityLabel =
                    group === 'all' ? 'All customers' : GROUPS.includes(group) ? `${groupLabel(group)} customers` : groupLabel(group);
                  const isOn = (rawPromos.get(p.id)?.baseStatus ?? PROMO.from(normalizedStatus)) === 'active';
                  const selectedNames =
                    p.serviceScope === 'Selected Services' && p.selectedServiceIds?.length
                      ? p.selectedServiceIds
                          .slice(0, 2)
                          .map((sid) => serviceLookup.get(sid) ?? sid)
                          .join(', ') +
                        (p.selectedServiceIds.length > 2
                          ? ` +${p.selectedServiceIds.length - 2} more`
                          : '')
                      : '';

                  const metaParts: string[] = [];
                  if (p.isSeasonal) metaParts.push(p.seasonLabel ? `Seasonal: ${p.seasonLabel}` : 'Seasonal');
                  if (p.featured) metaParts.push('Homepage Featured');
                  if (p.firstBookingOnly) metaParts.push('First Booking Only');

                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors align-top"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                            {p.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(p)}
                            title="Copy coupon code"
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {copiedId === p.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 min-w-[220px]">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {p.title}
                        </div>
                        {p.description && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                            {p.description}
                          </div>
                        )}
                        {metaParts.length > 0 && (
                          <div className="text-[11px] font-medium text-teal-700 dark:text-teal-400 mt-1">
                            {metaParts.join(' · ')}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap tabular-nums">
                        <div className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {p.discountType === 'Percentage'
                            ? `${p.discountValue}% off`
                            : `${formatCurrency(p.discountValue, currency)} off`}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {p.maxDiscountAmount && p.maxDiscountAmount > 0
                            ? `Max ${formatCurrency(p.maxDiscountAmount, currency)}`
                            : p.discountType === 'Percentage' ? 'No max cap' : 'Fixed amount'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 min-w-[180px]">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                          {p.serviceScope}
                        </div>
                        {selectedNames && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{selectedNames}</div>
                        )}
                        <div className="text-[11px] text-slate-500 mt-0.5">{eligibilityLabel}</div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatCurrency(p.minBookingAmount, currency)}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="font-mono text-xs tabular-nums text-slate-800 dark:text-slate-200">
                          {p.usedCount} / {p.maxUses}
                        </div>
                        <div className="w-20 ml-auto mt-1.5 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-teal-600 dark:bg-teal-500 rounded-full"
                            style={{ width: `${usagePct}%` }}
                          />
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        <div>{p.startDate ? formatShortDate(p.startDate) : 'Any start'}</div>
                        <div className="text-slate-400">{p.expiryDate ? `to ${formatShortDate(p.expiryDate)}` : 'No end date'}</div>
                      </td>

                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        <StatusText status={normalizedStatus} />
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openValidatorForPromo(p)}
                            title="Test coupon validation at checkout"
                            className="p-1.5 rounded-md text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <TicketCheck className="w-4 h-4" />
                          </button>
                          {canWrite && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => updatePromotion(p.id, { featured: !p.featured })}
                                title={
                                  p.featured
                                    ? 'Remove from homepage featured'
                                    : 'Feature on website homepage'
                                }
                                className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                                  p.featured
                                    ? 'text-amber-500'
                                    : 'text-slate-400 hover:text-amber-500'
                                }`}
                              >
                                <Globe className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(p)}
                                title="Edit promotion"
                                className="p-1.5 rounded-md text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  updatePromotion(p.id, { status: isOn ? 'Suspended' : 'Active' })
                                }
                                className="px-2 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                {isOn ? 'Suspend' : 'Activate'}
                              </button>
                              <button
                                type="button"
                                onClick={() => deletePromotion(p.id)}
                                title="Delete promotion"
                                className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Promotion Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        maxWidthClass="max-w-3xl"
        title={editingId ? 'Edit Promotion Campaign' : 'Create Promotion Campaign'}
        subtitle="Configure discount rules, coupon generation, eligible services, customer group, and campaign period."
      >
        <form onSubmit={handleSave} className="space-y-5">
          {/* Code & Title */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Coupon Code</label>
              <div className="flex gap-2">
                <input
                  required
                  disabled={Boolean(editingId)}
                  maxLength={editingId ? undefined : 32}
                  title={editingId ? 'The coupon code cannot be changed after creation' : undefined}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g., SPRING20"
                  className={`${inputClass} font-mono uppercase disabled:opacity-60 disabled:cursor-not-allowed`}
                />
                {!editingId && (
                <button
                  type="button"
                  onClick={generateUniqueCode}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Generate
                </button>
                )}
              </div>
              {editingId && (
                <p className="mt-1 text-[11px] text-slate-500">The code cannot be changed after creation.</p>
              )}
            </div>
            <div>
              <label className={labelClass}>Campaign Name</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Spring Highland Offer"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Campaign Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summary shown to customers"
              className={inputClass}
            />
          </div>

          {/* Discount & Thresholds */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="col-span-2 sm:col-span-1">
              <label className={labelClass}>Promotion Type</label>
              <Dropdown
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as Promotion['discountType'])}
                className={inputClass}
              >
                <option value="Percentage">Percentage (%)</option>
                <option value="Fixed Amount">Fixed Amount (USD)</option>
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>
                {discountType === 'Percentage' ? 'Discount (%)' : 'Discount (USD)'}
              </label>
              <input
                type="number"
                required
                min={1}
                step="any"
                max={discountType === 'Percentage' ? 100 : 10000}
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Min Booking (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="0"
                value={minSpend}
                onChange={(e) => setMinSpend(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Max Discount (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                disabled={discountType !== 'Percentage'}
                value={discountType === 'Percentage' ? maxDiscount : ''}
                onChange={(e) => setMaxDiscount(e.target.value)}
                placeholder={discountType === 'Percentage' ? 'No cap' : 'N/A'}
                className={`${inputClass} disabled:opacity-60`}
              />
            </div>
            <div>
              <label className={labelClass}>Usage Limit</label>
              <input
                type="number"
                required
                min={minUses}
                max={1000000}
                step={1}
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* Promotion Period & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>End / Expiry Date</label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Promotion Status</label>
              <Dropdown
                value={status}
                onChange={(e) => setStatus(e.target.value as PromotionStatus)}
                className={inputClass}
              >
                <option value="Draft">Draft</option>
                <option value="Active">Active</option>
                <option value="Suspended">Suspended</option>
                {status === 'Expired' && <option value="Expired">Expired</option>}
              </Dropdown>
            </div>
          </div>

          {/* Service Selection */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Service Selection</label>
                <Dropdown
                  value={serviceScope}
                  onChange={(e) => setServiceScope(e.target.value as PromotionServiceScope)}
                  className={inputClass}
                >
                  <option value="All Services">All Services (Homestays &amp; Trips)</option>
                  <option value="Homestays">Homestays &amp; Rooms Only</option>
                  <option value="Trip Packages">Trip Packages Only</option>
                  <option value="Selected Services">Selected Services (Pick Specific Items)</option>
                </Dropdown>
              </div>
              <div>
                <label className={labelClass}>Customer Eligibility</label>
                <Dropdown
                  value={eligibility}
                  onChange={(e) => setEligibility(e.target.value)}
                  className={inputClass}
                >
                  {withCurrent(['all', ...ELIGIBILITY_GROUPS], eligibility).map((g) => (
                    <option key={g} value={g}>
                      {GROUPS.includes(g) ? `${groupLabel(g)} Customers` : groupLabel(g)}
                    </option>
                  ))}
                </Dropdown>
              </div>
            </div>

            {serviceScope === 'Selected Services' && (
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                  Select Eligible Homestays or Trip Packages ({selectedServiceIds.length}{' '}
                  selected)
                </p>
                <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  {state.homestays.map((h) => (
                    <label
                      key={h.id}
                      className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedServiceIds.includes(h.id)}
                        onChange={() => toggleServiceId(h.id)}
                        className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span className="truncate">Homestay · {h.name}</span>
                    </label>
                  ))}
                  {state.tripPackages.map((t) => (
                    <label
                      key={t.id}
                      className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedServiceIds.includes(t.id)}
                        onChange={() => toggleServiceId(t.id)}
                        className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span className="truncate">Trip · {t.title}</span>
                    </label>
                  ))}
                  {selectedServiceIds.filter((id) => !serviceLookup.has(id)).map((id) => (
                    <label
                      key={id}
                      className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked
                        onChange={() => toggleServiceId(id)}
                        className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                      <span className="truncate">Unavailable · {id}</span>
                    </label>
                  ))}
                  {serviceLookup.size === 0 && selectedServiceIds.length === 0 && (
                    <p className="text-xs text-slate-500">No homestays or trip packages available.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Special Campaign Rules */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={firstBookingOnly}
                onChange={(e) => setFirstBookingOnly(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <div>
                <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
                  First Booking Discount
                </span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Restrict to customers with no confirmed or completed bookings
                </span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={isSeasonal}
                onChange={(e) => setIsSeasonal(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <div>
                <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Seasonal Promotion
                </span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Mark as holiday or peak-season campaign
                </span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <div>
                <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Featured Campaign
                </span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Promote on the website homepage banner
                </span>
              </div>
            </label>
          </div>

          {isSeasonal && (
            <div>
              <label className={labelClass}>Season / Holiday Label</label>
              <ComboInput
                required
                list="promo-seasons"
                value={seasonLabel}
                onChange={(e) => setSeasonLabel(e.target.value)}
                placeholder="e.g., Lunar New Year (Tet), Winter Peak, Summer Holiday"
                className={inputClass}
              />
              <datalist id="promo-seasons">
                {SEASONS.map((s) => <option key={s} value={s} />)}
              </datalist>
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50"
            >
              {editingId ? 'Save Changes' : status === 'Active' ? 'Launch Promotion' : 'Create Promotion'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Checkout Coupon Validator Modal */}
      <Modal
        open={validatorOpen}
        onClose={() => setValidatorOpen(false)}
        maxWidthClass="max-w-2xl"
        title="Checkout Coupon Validator"
        subtitle="Check coupon eligibility against the calculated price of a service."
      >
        <form onSubmit={handleCheckCoupon} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Coupon Code</label>
              <input
                required
                value={valCode}
                onChange={(e) => setValCode(e.target.value.toUpperCase())}
                placeholder="Enter or pick a code..."
                className={`${inputClass} font-mono uppercase`}
              />
            </div>
            <div>
              <label className={labelClass}>Quick Pick Existing Coupon</label>
              <Dropdown
                value={valPromo?.code ?? ''}
                onChange={(e) => {
                  const picked = state.promotions.find((p) => p.code === e.target.value);
                  if (!picked) return;
                  setValCode(picked.code);
                  if (picked.serviceScope !== 'All Services') pickValidatorService(picked);
                }}
                className={inputClass}
              >
                <option value="">Select campaign...</option>
                {state.promotions.map((p) => (
                  <option key={p.id} value={p.code}>
                    {p.code} · {p.title} ({normalizePromotionStatus(p.status)})
                  </option>
                ))}
              </Dropdown>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>
                Customer Email{valNeedsEmail ? '' : ' (Optional)'}
              </label>
              <ComboInput
                type="email"
                required={valNeedsEmail}
                list="coupon-check-customers"
                value={valEmail}
                onChange={(e) => setValEmail(e.target.value)}
                placeholder="customer@example.com"
                className={inputClass}
              />
              <datalist id="coupon-check-customers">
                {state.customers.filter((c) => c.email).map((c) => (
                  <option key={c.id} value={c.email}>
                    {c.fullName} · {groupLabel(String(ws.m.ext('customers', c.id).group || 'standard'))} ({c.totalBookings} bookings)
                  </option>
                ))}
              </datalist>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                {valNeedsEmail
                  ? 'Required to check customer group or first-booking eligibility.'
                  : 'Add an email to check customer-specific eligibility.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Start Date</label>
                <input
                  type="date"
                  required
                  value={valDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setValDate(next);
                    if (next && (!valEndDate || valEndDate <= next)) setValEndDate(addDays(next, 1));
                  }}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>End Date</label>
                <input
                  type="date"
                  min={valDate || undefined}
                  value={valEndDate}
                  onChange={(e) => setValEndDate(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_1.5fr_6rem] gap-4">
            <div>
              <label className={labelClass}>Service Type</label>
              <Dropdown
                value={valServiceCategory}
                onChange={(e) => {
                  const nextCat = e.target.value as ValidatorService;
                  setValServiceCategory(nextCat);
                  setValServiceId(servicesFor(nextCat)[0]?.id ?? '');
                }}
                className={inputClass}
              >
                <option value="Homestay">Homestay</option>
                <option value="Trip Package">Trip Package</option>
                <option value="Combined">Combined (Homestay + Trip)</option>
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Target Service Item</label>
              <Dropdown
                required
                value={valServiceId}
                onChange={(e) => setValServiceId(e.target.value)}
                className={inputClass}
              >
                <option value="">
                  {validatorServiceOptions.length ? 'Select a service...' : 'No services available'}
                </option>
                {validatorServiceOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Guests</label>
              <input
                type="number"
                min={1}
                max={500}
                step={1}
                required
                value={valGuests}
                onChange={(e) => setValGuests(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {validationPreview && (
          <div
            className={`p-4 rounded-xl border ${
              validationPreview.valid
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/20'
                : 'border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/20'
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {validationPreview.valid ? (
                    <Sparkles className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400" />
                  )}
                  <span
                    className={
                      validationPreview.valid
                        ? 'text-emerald-800 dark:text-emerald-300'
                        : 'text-rose-800 dark:text-rose-300'
                    }
                  >
                    {validationPreview.valid
                      ? `Coupon Eligible: ${validationPreview.promotion?.title ?? valCode}`
                      : 'Coupon Not Eligible'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {validationPreview.valid
                    ? !validationPreview.promotion ? 'This coupon can be applied.' : `${validationPreview.promotion.discountType === 'Percentage' ? `${validationPreview.promotion?.discountValue}% discount` : `${formatCurrency(validationPreview.promotion?.discountValue ?? 0, currency)} fixed discount`}${validationPreview.promotion?.maxDiscountAmount ? ` (capped at ${formatCurrency(validationPreview.promotion.maxDiscountAmount, currency)})` : ''} applied to a booking value of ${formatCurrency(round2(validationPreview.finalAmount + validationPreview.discountAmount), currency)}.`
                    : validationPreview.reason}
                </p>
              </div>
              {validationPreview.valid && (
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-xs text-slate-500">
                  Discount:{' '}
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    -{formatCurrency(validationPreview.discountAmount, currency)}
                  </span>
                </div>
                <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                  Final: {formatCurrency(validationPreview.finalAmount, currency)}
                </div>
              </div>
              )}
            </div>
          </div>
          )}

          <div className="pt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setValidatorOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={checking}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              {checking ? 'Checking...' : 'Check Coupon'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

const SUPPORT_CATEGORIES: SupportTicketCategory[] = [
  'Customer Inquiry',
  'Booking Issues',
  'Payment Issues',
  'Homestay Complaints',
  'Trip Complaints',
  'Cancellation Assistance',
];

// The backend also has an "account" category that the adapter does not map.
const ACCOUNT_CATEGORY = 'Account' as SupportTicketCategory;
const TICKET_CATEGORIES = [...SUPPORT_CATEGORIES, ACCOUNT_CATEGORY];
const topicCategories = (rows: { category: SupportFaqItem['category'] }[], current?: string) =>
  Array.from(new Set<string>(['General', ...SUPPORT_CATEGORIES, ...rows.map((r) => r.category), current ?? ''])).filter(Boolean);

const ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4'];

function normalizeSupportCategory(cat: SupportTicket['category']): SupportTicketCategory {
  if (cat === 'Booking Change') return 'Booking Issues';
  if (cat === 'Refund Request') return 'Payment Issues';
  if (cat === 'Homestay Issue') return 'Homestay Complaints';
  if (cat === 'Guide Feedback') return 'Trip Complaints';
  return cat;
}

function normalizeSupportPriority(p: SupportTicket['priority']): SupportTicketPriority {
  return p === 'Normal' ? 'Medium' : p;
}

function normalizeSupportStatus(s: SupportTicket['status']): SupportTicketStatus {
  return s === 'Closed' ? 'Resolved' : s;
}

type SupportWorkspaceTab = 'tickets' | 'templates' | 'faqs';
type TicketDetailTab = 'communication' | 'internal' | 'attachments';

export function CustomerSupportView() {
  const {
    ws,
    state,
    adminName,
    saving,
    notify,
    upload,
    openFile,
    addSupportTicket,
    updateSupportTicket,
    replySupportTicket,
    addTicketInternalNote,
    addTicketAttachment,
    removeTicketAttachment,
    escalateSupportTicket,
    resolveTicketEscalation,
    addResponseTemplate,
    updateResponseTemplate,
    deleteResponseTemplate,
    addSupportFaq,
    updateSupportFaq,
    deleteSupportFaq,
  } = useAdminStore();
  const canWrite = ws.can('support');
  const { busy, submit } = useSubmit(saving);

  const rawTickets = useMemo(() => new Map<string, Rec>(ws.m.tickets.map((t) => [t.id, t])), [ws.m]);
  const categoryOf = (t: SupportTicket) =>
    rawTickets.get(t.id)?.category === 'account' ? ACCOUNT_CATEGORY : normalizeSupportCategory(t.category);

  // Assignments are stored by email, matching existing records, and shown by name.
  const staff = useMemo(() => {
    // Only staff who can work on tickets are offered.
    const admins = state.adminUsers.filter(
      (u) => u.status === 'Active' && (u.email || u.fullName) && ws.m.s.roles?.[ROLE.from(u.role)]?.support === 'edit',
    );
    if (!admins.length) return [{ value: adminName, name: adminName, role: '' }];
    return admins.map((u) => ({ value: u.email || u.fullName, name: u.fullName || u.email, role: u.role as string }));
  }, [state.adminUsers, adminName, ws.m.s.roles]);
  const staffName = (v?: string) =>
    v ? staff.find((x) => x.value === v)?.name ?? (state.adminUsers.find((u) => u.email === v)?.fullName || v) : '';
  const staffOptions = (current: string) => (
    <>
      <option value="">Unassigned</option>
      {current && !staff.some((x) => x.value === current) && <option value={current}>{current}</option>}
      {staff.map((x) => (
        <option key={x.value} value={x.value}>
          {x.name}
        </option>
      ))}
    </>
  );
  const managers = useMemo(() => {
    const order = ['Super Admin', 'Operations Manager', 'Finance Officer', 'Support Lead'];
    const ranked = order.flatMap((role) => staff.filter((x) => x.role === role));
    return ranked.length ? ranked : staff;
  }, [staff]);

  const [workspaceTab, setWorkspaceTab] = useState<SupportWorkspaceTab>('tickets');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SupportTicketStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | SupportTicketCategory>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | SupportTicketPriority>('ALL');
  const [escalatedOnly, setEscalatedOnly] = useState(false);

  // Create / Edit Ticket Modal
  const [ticketFormOpen, setTicketFormOpen] = useState(false);
  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [formCustomerId, setFormCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [bookingId, setBookingId] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicketCategory>('Customer Inquiry');
  const [priority, setPriority] = useState<SupportTicketPriority>('Medium');
  const [assignedAgent, setAssignedAgent] = useState('');
  const [ticketStatus, setTicketStatus] = useState<SupportTicketStatus>('Open');
  const [message, setMessage] = useState('');

  // Ticket Detail / Communication / Notes / Attachments / Escalation Modal
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<TicketDetailTab>('communication');
  const [replyBody, setReplyBody] = useState('');
  const [selectedTemplateTitle, setSelectedTemplateTitle] = useState('');
  const [postReplyStatus, setPostReplyStatus] = useState<'KEEP' | SupportTicketStatus>('KEEP');
  const [internalNoteText, setInternalNoteText] = useState('');
  const [escalateManager, setEscalateManager] = useState('');
  const [escalateReason, setEscalateReason] = useState('');
  const [attachName, setAttachName] = useState('');
  const [attachType, setAttachType] = useState<'Image' | 'Document'>('Document');
  const [attachUrl, setAttachUrl] = useState('');

  // Response Template Modal
  const [templateSearch, setTemplateSearch] = useState('');
  const [templateFormOpen, setTemplateFormOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tplTitle, setTplTitle] = useState('');
  const [tplCategory, setTplCategory] = useState<SupportResponseTemplate['category']>('General');
  const [tplSubject, setTplSubject] = useState('');
  const [tplBody, setTplBody] = useState('');

  // FAQ Management Modal
  const [faqSearch, setFaqSearch] = useState('');
  const [faqCategoryFilter, setFaqCategoryFilter] = useState<'ALL' | SupportFaqItem['category']>('ALL');
  const [faqFormOpen, setFaqFormOpen] = useState(false);
  const [editingFaqId, setEditingFaqId] = useState<string | null>(null);
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');
  const [faqCategory, setFaqCategory] = useState<SupportFaqItem['category']>('General');
  const [faqStatus, setFaqStatus] = useState<SupportFaqItem['status']>('Published');

  const ticketStats = useMemo(() => {
    const normalized = state.supportTickets.map((t) => ({
      ...t,
      cat: categoryOf(t),
      prio: normalizeSupportPriority(t.priority),
      st: normalizeSupportStatus(t.status),
    }));
    const openCount = normalized.filter((t) => t.st === 'Open').length;
    const inProgressCount = normalized.filter((t) => t.st === 'In Progress').length;
    const pendingCount = normalized.filter((t) => t.st === 'Pending').length;
    const resolvedCount = normalized.filter((t) => t.st === 'Resolved').length;
    const escalatedCount = normalized.filter((t) => t.escalated).length;
    const urgentCount = normalized.filter((t) => t.prio === 'Urgent' && t.st !== 'Resolved').length;
    const categoryCounts = TICKET_CATEGORIES.map((cat) => ({
      category: cat,
      count: normalized.filter((t) => t.cat === cat).length,
    })).filter((c) => c.category !== ACCOUNT_CATEGORY || c.count > 0);
    return {
      total: normalized.length,
      openCount,
      inProgressCount,
      pendingCount,
      resolvedCount,
      escalatedCount,
      urgentCount,
      categoryCounts,
    };
  }, [state.supportTickets, rawTickets]);

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.supportTickets.filter((t) => {
      const cat = categoryOf(t);
      const prio = normalizeSupportPriority(t.priority);
      const st = normalizeSupportStatus(t.status);
      if (statusFilter !== 'ALL' && st !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && cat !== categoryFilter) return false;
      if (priorityFilter !== 'ALL' && prio !== priorityFilter) return false;
      if (escalatedOnly && !t.escalated) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        shortId(t.id).toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        t.customerEmail.toLowerCase().includes(q) ||
        (t.bookingId ?? '').toLowerCase().includes(q) ||
        (t.bookingId ? bookingRef(ws.m, t.bookingId) : '').toLowerCase().includes(q) ||
        (t.subject ?? '').toLowerCase().includes(q) ||
        t.assignedAgent.toLowerCase().includes(q) ||
        staffName(t.assignedAgent).toLowerCase().includes(q) ||
        t.lastMessage.toLowerCase().includes(q)
      );
    });
  }, [state.supportTickets, search, statusFilter, categoryFilter, priorityFilter, escalatedOnly]);

  const activeTicket = useMemo(
    () => state.supportTickets.find((t) => t.id === activeTicketId) ?? null,
    [state.supportTickets, activeTicketId],
  );

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return state.supportResponseTemplates.filter((tpl) => {
      if (!q) return true;
      return (
        tpl.title.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q) ||
        tpl.subject.toLowerCase().includes(q) ||
        tpl.body.toLowerCase().includes(q)
      );
    });
  }, [state.supportResponseTemplates, templateSearch]);

  const filteredFaqs = useMemo(() => {
    const q = faqSearch.trim().toLowerCase();
    return state.supportFaqs.filter((f) => {
      if (faqCategoryFilter !== 'ALL' && f.category !== faqCategoryFilter) return false;
      if (!q) return true;
      return (
        f.question.toLowerCase().includes(q) ||
        f.answer.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      );
    });
  }, [state.supportFaqs, faqSearch, faqCategoryFilter]);

  const ticketExportColumns = [
    { key: 'id', label: 'Ticket ID', accessor: (t: SupportTicket) => t.id },
    { key: 'customerName', label: 'Customer', accessor: (t: SupportTicket) => t.customerName },
    { key: 'customerEmail', label: 'Email', accessor: (t: SupportTicket) => t.customerEmail },
    { key: 'bookingId', label: 'Booking Ref', accessor: (t: SupportTicket) => t.bookingId ?? '—' },
    { key: 'subject', label: 'Subject', accessor: (t: SupportTicket) => t.subject },
    {
      key: 'category',
      label: 'Category',
      accessor: (t: SupportTicket) => categoryOf(t),
    },
    {
      key: 'priority',
      label: 'Priority',
      accessor: (t: SupportTicket) => normalizeSupportPriority(t.priority),
    },
    { key: 'assignedAgent', label: 'Assigned Staff', accessor: (t: SupportTicket) => staffName(t.assignedAgent) || 'Unassigned' },
    {
      key: 'escalated',
      label: 'Escalated',
      accessor: (t: SupportTicket) => (t.escalated ? `Yes (${staffName(t.escalatedTo) || 'Manager'})` : 'No'),
    },
    {
      key: 'status',
      label: 'Status',
      accessor: (t: SupportTicket) => normalizeSupportStatus(t.status),
    },
    { key: 'createdAt', label: 'Created Date', accessor: (t: SupportTicket) => t.createdAt },
  ];

  const handleExportCsv = () =>
    exportToCsv('an-viet-support-tickets.csv', ticketExportColumns, filteredTickets);
  const handleExportExcel = () =>
    exportToExcel('an-viet-support-tickets.xlsx', ticketExportColumns, filteredTickets, 'Support');
  const handleExportPdf = () =>
    exportToPdf(
      'an-viet-support-tickets.pdf',
      'Customer Support Queue Report',
      ticketExportColumns,
      filteredTickets,
    );

  const openCreateTicket = () => {
    setEditingTicketId(null);
    setFormCustomerId('');
    setCustomerName('');
    setCustomerEmail('');
    setBookingId('');
    setSubject('');
    setCategory('Customer Inquiry');
    setPriority('Medium');
    setAssignedAgent(staff.find((x) => x.value === ws.m.s.me.email)?.value ?? (staff[0]?.role ? '' : adminName));
    setTicketStatus('Open');
    setMessage('');
    setTicketFormOpen(true);
  };

  const openEditTicket = (t: SupportTicket) => {
    const raw = rawTickets.get(t.id);
    setEditingTicketId(t.id);
    setFormCustomerId(t.customerId ?? '');
    setCustomerName(raw ? String(raw.guestName ?? '') : t.customerName);
    setCustomerEmail(t.customerEmail);
    setBookingId(t.bookingId ?? '');
    setSubject(t.subject);
    setCategory(categoryOf(t));
    setPriority(normalizeSupportPriority(t.priority));
    setAssignedAgent(t.assignedAgent);
    setTicketStatus(normalizeSupportStatus(t.status));
    setMessage(String(raw?.body ?? t.messages?.[0]?.body ?? t.lastMessage));
    setTicketFormOpen(true);
  };

  const openTicketWorkspace = (t: SupportTicket, tab: TicketDetailTab = 'communication') => {
    setActiveTicketId(t.id);
    setDetailTab(tab);
    setReplyBody('');
    setSelectedTemplateTitle('');
    setPostReplyStatus('KEEP');
    setInternalNoteText('');
    setEscalateManager((t.escalated && t.escalatedTo) || managers[0]?.value || adminName);
    setEscalateReason(t.escalated ? t.escalationReason ?? '' : '');
    setAttachName('');
    setAttachUrl('');
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const fail = (text: string) => notify(text, 'error');
    const email = customerEmail.trim();
    const body = message.trim();
    if (!editingTicketId && !customerName.trim()) return fail('Enter the customer name.');
    if (!editingTicketId && !email) return fail('Enter the customer email.');
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('Enter a valid customer email.');
    if (!subject.trim()) return fail('Enter a subject.');
    if (!body) return fail('Enter the customer message.');

    const raw = editingTicketId ? rawTickets.get(editingTicketId) : undefined;
    const save = () => {
      if (!editingTicketId && category !== ACCOUNT_CATEGORY) {
        return addSupportTicket({
          customerId: formCustomerId || undefined,
          customerName: customerName.trim(),
          customerEmail: email,
          bookingId: bookingId || undefined,
          subject: subject.trim(),
          category,
          priority,
          assignedAgent,
          status: ticketStatus,
          lastMessage: body,
        });
      }
      // updateSupportTicket only saves status, priority, category, and assignee.
      return ws.run(async () => {
        if (editingTicketId && !raw) throw new Error('Ticket not found');
        await ticketsRes(ws).save!({
          ...raw,
          subject: subject.trim(),
          guestName: customerName.trim(),
          guestEmail: email,
          bookingId,
          category: category === ACCOUNT_CATEGORY ? 'account' : T_CAT.from(category),
          priority: T_PRI.from(priority),
          status: raw && T_STATUS.to(raw.status) === ticketStatus ? raw.status : T_STATUS.from(ticketStatus),
          body,
          assignee: assignedAgent,
        }, raw ?? null);
      }, editingTicketId ? 'Ticket updated' : 'Ticket created');
    };
    if (await submit(save)) setTicketFormOpen(false);
  };

  const applyTemplateToReply = (templateId: string) => {
    if (!templateId || !activeTicket) return;
    const tpl = state.supportResponseTemplates.find((x) => x.id === templateId);
    if (!tpl) return;
    const ref = activeTicket.bookingId ? String(ws.m.bookingById.get(activeTicket.bookingId)?.ref ?? activeTicket.bookingId) : 'your reservation';
    const interpolated = tpl.body
      .replaceAll('{customerName}', () => activeTicket.customerName)
      .replaceAll('{{name}}', () => activeTicket.customerName)
      .replaceAll('{ticketId}', () => activeTicket.id)
      .replaceAll('{bookingId}', () => ref);
    setReplyBody(interpolated);
    setSelectedTemplateTitle(tpl.title);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket) return;
    const body = replyBody.trim();
    if (!body) return notify('Enter a reply.', 'error');
    if (body.length > 1900) return notify('Replies can be up to 1,900 characters.', 'error');
    const next = postReplyStatus !== 'KEEP' ? postReplyStatus : activeTicket.status === 'Open' ? 'In Progress' : undefined;
    const ok = await submit(() => replySupportTicket(activeTicket.id, body, selectedTemplateTitle || undefined, next));
    if (!ok) return;
    setReplyBody('');
    setSelectedTemplateTitle('');
    setPostReplyStatus('KEEP');
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket) return;
    if (!internalNoteText.trim()) return notify('Enter a note.', 'error');
    if (await submit(() => addTicketInternalNote(activeTicket.id, internalNoteText.trim()))) setInternalNoteText('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!activeTicket || !file) return;
    if (!ATTACHMENT_TYPES.includes(file.type)) return notify('Upload a JPG, PNG, WebP, PDF, or MP4 file.', 'error');
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    await submit(async () => {
      const url = await upload(file, false);
      if (!url) return false;
      return addTicketAttachment(activeTicket.id, {
        name: file.name,
        fileType: file.type.startsWith('image/') ? 'Image' : 'Document',
        sizeLabel: sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`,
        url,
      });
    });
  };

  const handleManualAttach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket) return;
    const url = attachUrl.trim();
    if (!attachName.trim()) return notify('Enter a name for the attachment.', 'error');
    if (!/^(https?:\/\/|\/)/.test(url)) return notify('Enter a full link starting with https://', 'error');
    const ok = await submit(() =>
      addTicketAttachment(activeTicket.id, { name: attachName.trim(), fileType: attachType, sizeLabel: 'Linked file', url }),
    );
    if (!ok) return;
    setAttachName('');
    setAttachUrl('');
  };

  const handleRemoveAttachment = async (ticketId: string, attId: string) => {
    if (await ws.confirm('Remove this attachment?', 'Remove')) await removeTicketAttachment(ticketId, attId);
  };

  const handleEscalate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket) return;
    if (!escalateManager) return notify('Choose who to escalate to.', 'error');
    if (!escalateReason.trim()) return notify('Enter a reason for the escalation.', 'error');
    await submit(() => escalateSupportTicket(activeTicket.id, escalateManager, escalateReason.trim()));
  };

  const openCreateTemplate = () => {
    setEditingTemplateId(null);
    setTplTitle('');
    setTplCategory('General');
    setTplSubject('');
    setTplBody('');
    setTemplateFormOpen(true);
  };

  const openEditTemplate = (tpl: SupportResponseTemplate) => {
    setEditingTemplateId(tpl.id);
    setTplTitle(tpl.title);
    setTplCategory(tpl.category);
    setTplSubject(tpl.subject);
    setTplBody(tpl.body);
    setTemplateFormOpen(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplTitle.trim() || !tplBody.trim()) return notify('Enter a template name and body.', 'error');
    const payload = {
      title: tplTitle.trim(),
      category: tplCategory,
      subject: tplSubject.trim(),
      body: tplBody.trim(),
    };
    const ok = await submit(() =>
      editingTemplateId ? updateResponseTemplate(editingTemplateId, payload) : addResponseTemplate(payload),
    );
    if (ok) setTemplateFormOpen(false);
  };

  const openCreateFaq = () => {
    setEditingFaqId(null);
    setFaqQuestion('');
    setFaqAnswer('');
    setFaqCategory('General');
    setFaqStatus('Published');
    setFaqFormOpen(true);
  };

  const openEditFaq = (f: SupportFaqItem) => {
    setEditingFaqId(f.id);
    setFaqQuestion(f.question);
    setFaqAnswer(f.answer);
    setFaqCategory(f.category);
    setFaqStatus(f.status);
    setFaqFormOpen(true);
  };

  const handleSaveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!faqQuestion.trim() || !faqAnswer.trim()) return notify('Enter a question and an answer.', 'error');
    const payload = {
      question: faqQuestion.trim(),
      answer: faqAnswer.trim(),
      category: faqCategory,
      status: faqStatus,
    };
    const ok = await submit(() => (editingFaqId ? updateSupportFaq(editingFaqId, payload) : addSupportFaq(payload)));
    if (ok) setFaqFormOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Workspace Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWorkspaceTab('tickets')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              workspaceTab === 'tickets'
                ? 'bg-teal-700 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            Support Dashboard &amp; Tickets ({ticketStats.total})
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceTab('templates')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              workspaceTab === 'templates'
                ? 'bg-teal-700 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Response Templates ({state.supportResponseTemplates.length})
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceTab('faqs')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              workspaceTab === 'faqs'
                ? 'bg-teal-700 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            FAQ Management ({state.supportFaqs.length})
          </button>
        </div>
      </div>

      {workspaceTab === 'tickets' && (
        <>
          <ModuleHeader
            title="Customer Support Dashboard"
            description="Manage customer inquiries, booking & payment issues, homestay/trip complaints, cancellations, internal notes, attachments, and manager escalations."
            searchQuery={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search ticket ID, customer, booking #, subject, or staff..."
            onExportCsv={handleExportCsv}
            onExportExcel={handleExportExcel}
            onExportPdf={handleExportPdf}
            primaryActionLabel="Create Support Ticket"
            primaryActionDisabled={!canWrite}
            onPrimaryAction={openCreateTicket}
            extraFilters={
              <div className="flex flex-wrap items-center gap-2">
                <Dropdown
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as 'ALL' | SupportTicketCategory)
                  }
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <option value="ALL">All Categories</option>
                  {TICKET_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Dropdown>
                <Dropdown
                  value={priorityFilter}
                  onChange={(e) =>
                    setPriorityFilter(e.target.value as 'ALL' | SupportTicketPriority)
                  }
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <option value="ALL">All Priorities</option>
                  <option value="Urgent">Urgent</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </Dropdown>
                <button
                  type="button"
                  onClick={() => setEscalatedOnly((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-pointer ${
                    escalatedOnly
                      ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Escalated ({ticketStats.escalatedCount})
                </button>
              </div>
            }
          />

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active Support Queue
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {ticketStats.openCount + ticketStats.inProgressCount}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {ticketStats.openCount} Open · {ticketStats.inProgressCount} In Progress
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Pending &amp; Urgent Cases
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {ticketStats.pendingCount}
              </p>
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 tabular-nums">
                {ticketStats.urgentCount} Urgent active tickets
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Escalated to Managers
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {ticketStats.escalatedCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">Unresolved cases under manager review</p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Resolved Tickets
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {ticketStats.resolvedCount}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Out of {ticketStats.total} total requests
              </p>
            </div>
          </div>

          {/* Category Quick Breakdown */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
            <span className="font-semibold text-slate-500 dark:text-slate-400">By Topic:</span>
            {ticketStats.categoryCounts.map((item) => (
              <button
                key={item.category}
                type="button"
                onClick={() =>
                  setCategoryFilter((curr) => (curr === item.category ? 'ALL' : item.category))
                }
                className={`cursor-pointer whitespace-nowrap transition-colors ${
                  categoryFilter === item.category
                    ? 'font-semibold text-teal-700 dark:text-teal-400 underline underline-offset-4'
                    : 'text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400'
                }`}
              >
                {item.category} ({item.count})
              </button>
            ))}
          </div>

          <FilterTabs
            value={statusFilter}
            onChange={(v) => setStatusFilter(v as 'ALL' | SupportTicketStatus)}
            options={[
              { value: 'ALL', label: 'All Tickets', count: ticketStats.total },
              { value: 'Open', label: 'Open', count: ticketStats.openCount },
              { value: 'In Progress', label: 'In Progress', count: ticketStats.inProgressCount },
              { value: 'Pending', label: 'Pending', count: ticketStats.pendingCount },
              { value: 'Resolved', label: 'Resolved', count: ticketStats.resolvedCount },
            ]}
          />

          {filteredTickets.length === 0 ? (
            <EmptyState
              title="No support tickets match these filters"
              description="Try clearing the category, priority, or status filters, or log a new customer support ticket."
              actionLabel={canWrite ? 'Create Support Ticket' : undefined}
              onAction={canWrite ? openCreateTicket : undefined}
            />
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-4 whitespace-nowrap">Ticket</th>
                      <th className="py-3 px-4 whitespace-nowrap">Customer</th>
                      <th className="py-3 px-4 whitespace-nowrap">Subject &amp; Activity</th>
                      <th className="py-3 px-4 whitespace-nowrap">Category</th>
                      <th className="py-3 px-4 whitespace-nowrap">Priority</th>
                      <th className="py-3 px-4 whitespace-nowrap">Assigned Staff</th>
                      <th className="py-3 px-4 whitespace-nowrap">Status</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredTickets.map((t) => {
                      const normCat = categoryOf(t);
                      const normPrio = normalizeSupportPriority(t.priority);
                      const normStatus = normalizeSupportStatus(t.status);
                      const msgCount = t.messages?.length ?? 1;
                      const noteCount = t.internalNotes?.length ?? 0;
                      const fileCount = t.attachments?.length ?? 0;
                      return (
                        <tr
                          key={t.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors align-top"
                        >
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100" title={t.id}>
                              {shortId(t.id)}
                            </div>
                            <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                              {formatShortDate(t.createdAt)}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {t.customerName}
                            </div>
                            <div className="text-xs text-slate-400">{t.customerEmail}</div>
                            {t.bookingId && (
                              <div className="text-[11px] font-mono text-teal-700 dark:text-teal-400 mt-0.5">
                                {bookingRef(ws.m, t.bookingId)}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 min-w-[240px] max-w-sm">
                            <button
                              type="button"
                              onClick={() => openTicketWorkspace(t, 'communication')}
                              className="text-left font-medium text-slate-900 dark:text-slate-100 hover:text-teal-700 dark:hover:text-teal-400 cursor-pointer"
                            >
                              {t.subject}
                            </button>
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                              {t.lastMessage}
                            </p>
                            <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                              {msgCount} messages · {noteCount} internal notes · {fileCount} files
                              {t.escalated && (
                                <span className="ml-1.5 font-semibold text-rose-600 dark:text-rose-400">
                                  · Escalated to {staffName(t.escalatedTo) || 'Manager'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {normCat}
                          </td>
                          <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                            <StatusText status={normPrio} />
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <Dropdown
                              aria-label={`Assign staff for ${t.id}`}
                              disabled={!canWrite}
                              value={t.assignedAgent}
                              onChange={(e) =>
                                updateSupportTicket(t.id, { assignedAgent: e.target.value })
                              }
                              className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
                            >
                              {staffOptions(t.assignedAgent)}
                            </Dropdown>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <Dropdown
                              aria-label={`Update status for ${t.id}`}
                              disabled={!canWrite}
                              value={normStatus}
                              onChange={(e) =>
                                updateSupportTicket(t.id, {
                                  status: e.target.value as SupportTicketStatus,
                                })
                              }
                              className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
                            >
                              <option value="Open">Open</option>
                              <option value="In Progress">In Progress</option>
                              <option value="Pending">Pending</option>
                              <option value="Resolved">Resolved</option>
                            </Dropdown>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openTicketWorkspace(t, 'communication')}
                                className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Manage
                              </button>
                              {canWrite && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditTicket(t)}
                                    title="Edit ticket metadata"
                                    className="p-1.5 rounded-md text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openTicketWorkspace(t, 'internal')}
                                    title="Escalation & internal notes"
                                    className={`p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                                      t.escalated
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-slate-500 hover:text-rose-600'
                                    }`}
                                  >
                                    <ShieldAlert className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Response Templates Tab */}
      {workspaceTab === 'templates' && (
        <div className="space-y-4">
          <ModuleHeader
            title="Response Templates"
            description="Create and manage predefined customer service replies for fast, consistent ticket responses."
            searchQuery={templateSearch}
            onSearchChange={setTemplateSearch}
            searchPlaceholder="Search response templates..."
            primaryActionLabel="New Response Template"
            primaryActionDisabled={!canWrite}
            onPrimaryAction={openCreateTemplate}
          />
          {filteredTemplates.length === 0 && (
            <EmptyState
              title="No response templates found"
              description="Create a reusable reply to answer common customer questions faster."
              actionLabel={canWrite ? 'New Response Template' : undefined}
              onAction={canWrite ? openCreateTemplate : undefined}
            />
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                        {tpl.category} · {shortId(tpl.id)}
                      </p>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                        {tpl.title}
                      </h3>
                    </div>
                    {canWrite && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditTemplate(tpl)}
                          title="Edit template"
                          className="p-1.5 rounded-md text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteResponseTemplate(tpl.id)}
                          title="Delete template"
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                  {tpl.subject && (
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-2">
                      Subject: {tpl.subject}
                    </p>
                  )}
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    {tpl.body}
                  </p>
                </div>
                <div className="text-[11px] text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span>Supports {'{customerName}'}, {'{ticketId}'}, {'{bookingId}'}</span>
                  <span className="tabular-nums">Updated {formatShortDate(tpl.updatedAt)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FAQ Management Tab */}
      {workspaceTab === 'faqs' && (
        <div className="space-y-4">
          <ModuleHeader
            title="FAQ Management"
            description="Create, edit, and publish frequently asked questions for customers and support agents."
            searchQuery={faqSearch}
            onSearchChange={setFaqSearch}
            searchPlaceholder="Search FAQ questions or answers..."
            primaryActionLabel="Add FAQ"
            primaryActionDisabled={!canWrite}
            onPrimaryAction={openCreateFaq}
            extraFilters={
              <Dropdown
                value={faqCategoryFilter}
                onChange={(e) =>
                  setFaqCategoryFilter(e.target.value as 'ALL' | SupportFaqItem['category'])
                }
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="ALL">All FAQ Categories</option>
                {topicCategories(state.supportFaqs).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Dropdown>
            }
          />
          <div className="space-y-3">
            {filteredFaqs.length === 0 && (
              <EmptyState
                title="No FAQs found"
                description="Published FAQs are used by the website chat assistant."
                actionLabel={canWrite ? 'Add FAQ' : undefined}
                onAction={canWrite ? openCreateFaq : undefined}
              />
            )}
            {filteredFaqs.map((f) => (
              <div
                key={f.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 flex-1 min-w-[260px]">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-slate-500" title={f.id}>{shortId(f.id)}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-medium text-teal-700 dark:text-teal-400">
                        {f.category}
                      </span>
                      <span className="text-slate-300">·</span>
                      <StatusText status={f.status} />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {f.question}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                      {f.answer}
                    </p>
                    <p className="text-[11px] text-slate-400 pt-1">
                      Updated {formatShortDate(f.updatedAt)}{f.updatedBy ? ` by ${staffName(f.updatedBy)}` : ''}
                    </p>
                  </div>
                  {canWrite && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updateSupportFaq(f.id, {
                            status: f.status === 'Published' ? 'Draft' : 'Published',
                          })
                        }
                        className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {f.status === 'Published' ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditFaq(f)}
                        title="Edit FAQ"
                        className="p-1.5 rounded-md text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSupportFaq(f.id)}
                        title="Delete FAQ"
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create / Edit Ticket Modal */}
      <Modal
        open={ticketFormOpen}
        onClose={() => setTicketFormOpen(false)}
        maxWidthClass="max-w-2xl"
        title={editingTicketId ? `Edit Ticket ${shortId(editingTicketId)}` : 'Create Customer Support Ticket'}
        subtitle="Log inquiries, booking or payment issues, complaints, or cancellation assistance and assign support staff."
      >
        <form onSubmit={handleSaveTicket} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Link Existing Customer (Optional)</label>
              <Dropdown
                value={formCustomerId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setFormCustomerId(cid);
                  const found = state.customers.find((c) => c.id === cid);
                  if (found) {
                    setCustomerName(found.fullName);
                    setCustomerEmail(found.email);
                  }
                }}
                className={inputClass}
              >
                <option value="">Custom / Walk-in Guest</option>
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}{c.email ? ` (${c.email})` : ''}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Related Booking (Optional)</label>
              <Dropdown
                value={bookingId}
                onChange={(e) => {
                  setBookingId(e.target.value);
                  const b = state.bookings.find((x) => x.id === e.target.value);
                  if (b) {
                    if (!customerName.trim()) setCustomerName(b.customerName);
                    if (!customerEmail.trim()) {
                      setCustomerEmail(b.guestInfo?.leadGuestEmail ?? '');
                      setFormCustomerId(b.customerId || '');
                    }
                  }
                }}
                className={inputClass}
              >
                <option value="">No specific booking</option>
                {bookingId && !state.bookings.some((b) => b.id === bookingId) && (
                  <option value={bookingId}>{bookingId}</option>
                )}
                {state.bookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {bookingRef(ws.m, b.id)} · {b.customerName} ({b.itemName})
                  </option>
                ))}
              </Dropdown>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Customer Name</label>
              <input
                required={!editingTicketId}
                maxLength={120}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Customer Email</label>
              <input
                type="email"
                required={!editingTicketId}
                maxLength={200}
                value={customerEmail}
                onChange={(e) => {
                  setCustomerEmail(e.target.value);
                  const match = state.customers.find((c) => c.email && c.email.toLowerCase() === e.target.value.trim().toLowerCase());
                  setFormCustomerId(match?.id ?? '');
                }}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Subject</label>
            <input
              required
              maxLength={200}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Concise summary of customer request or complaint"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="col-span-2 sm:col-span-1">
              <label className={labelClass}>Category</label>
              <Dropdown
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                className={inputClass}
              >
                {TICKET_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Priority</label>
              <Dropdown
                value={priority}
                onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                className={inputClass}
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Assign Staff</label>
              <Dropdown
                value={assignedAgent}
                onChange={(e) => setAssignedAgent(e.target.value)}
                className={inputClass}
              >
                {staffOptions(assignedAgent)}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Status</label>
              <Dropdown
                value={ticketStatus}
                onChange={(e) => setTicketStatus(e.target.value as SupportTicketStatus)}
                className={inputClass}
              >
                <option value="Open">Open</option>
                <option value="In Progress">In Progress</option>
                <option value="Pending">Pending</option>
                <option value="Resolved">Resolved</option>
              </Dropdown>
            </div>
          </div>

          <div>
            <label className={labelClass}>Customer Message / Details</label>
            <textarea
              rows={3}
              required
              maxLength={4000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe the inquiry, issue, complaint, or cancellation request..."
              className={inputClass}
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTicketFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50"
            >
              {editingTicketId ? 'Save Ticket' : 'Create Ticket'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Ticket Workspace Modal (Communication, Internal Notes, Escalation & Attachments) */}
      <Modal
        open={Boolean(activeTicket)}
        onClose={() => setActiveTicketId(null)}
        maxWidthClass="max-w-4xl"
        title={activeTicket ? `${shortId(activeTicket.id)} · ${activeTicket.subject}` : ''}
        subtitle={
          activeTicket
            ? `${activeTicket.customerName}${activeTicket.customerEmail ? ` (${activeTicket.customerEmail})` : ''}${activeTicket.bookingId ? ` · Booking ${bookingRef(ws.m, activeTicket.bookingId)}` : ''} · ${categoryOf(activeTicket)}`
            : ''
        }
      >
        {activeTicket && (
          <div className="space-y-5">
            {/* Top Controls Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <div>
                <label className={labelClass}>Assigned Staff</label>
                <Dropdown
                  disabled={!canWrite}
                  value={activeTicket.assignedAgent}
                  onChange={(e) =>
                    updateSupportTicket(activeTicket.id, { assignedAgent: e.target.value })
                  }
                  className={inputClass}
                >
                  {staffOptions(activeTicket.assignedAgent)}
                </Dropdown>
              </div>
              <div>
                <label className={labelClass}>Ticket Priority</label>
                <Dropdown
                  disabled={!canWrite}
                  value={normalizeSupportPriority(activeTicket.priority)}
                  onChange={(e) =>
                    updateSupportTicket(activeTicket.id, {
                      priority: e.target.value as SupportTicketPriority,
                    })
                  }
                  className={inputClass}
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </Dropdown>
              </div>
              <div>
                <label className={labelClass}>Ticket Status</label>
                <Dropdown
                  disabled={!canWrite}
                  value={normalizeSupportStatus(activeTicket.status)}
                  onChange={(e) =>
                    updateSupportTicket(activeTicket.id, {
                      status: e.target.value as SupportTicketStatus,
                    })
                  }
                  className={inputClass}
                >
                  <option value="Open">Open</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Pending">Pending</option>
                  <option value="Resolved">Resolved</option>
                </Dropdown>
              </div>
            </div>

            {activeTicket.escalated && (
              <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/20 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <div className="font-semibold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" />
                    Escalated to {staffName(activeTicket.escalatedTo) || 'Manager'}
                  </div>
                  {activeTicket.escalationReason && (
                    <p className="text-rose-700 dark:text-rose-300 mt-0.5">
                      {activeTicket.escalationReason}
                    </p>
                  )}
                </div>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => resolveTicketEscalation(activeTicket.id)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 dark:border-rose-700 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 cursor-pointer"
                  >
                    Clear Escalation
                  </button>
                )}
              </div>
            )}

            {/* Inner Workspace Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <button
                type="button"
                onClick={() => setDetailTab('communication')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                  detailTab === 'communication'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Customer Communication ({activeTicket.messages?.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('internal')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                  detailTab === 'internal'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                Internal Notes &amp; Escalation ({activeTicket.internalNotes?.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('attachments')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                  detailTab === 'attachments'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Paperclip className="w-3.5 h-3.5" />
                Attachments &amp; Evidence ({activeTicket.attachments?.length ?? 0})
              </button>
            </div>

            {/* Tab 1: Customer Communication & Response Templates */}
            {detailTab === 'communication' && (
              <div className="space-y-4">
                <div className="max-h-64 overflow-y-auto space-y-3 pr-1">
                  {(activeTicket.messages ?? []).map((msg) => {
                    const isCustomer = msg.sender === 'Customer';
                    return (
                      <div
                        key={msg.id}
                        className={`p-3.5 rounded-xl border text-xs ${
                          isCustomer
                            ? 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                            : 'bg-teal-50/50 dark:bg-teal-950/20 border-teal-200 dark:border-teal-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {msg.senderName} ({msg.sender})
                          </span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {formatDateTime(msg.sentAt)}
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                          {msg.body}
                        </p>
                        {msg.templateUsed && (
                          <p className="mt-1.5 text-[11px] text-teal-700 dark:text-teal-400">
                            Template used: {msg.templateUsed}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {canWrite && !activeTicket.customerEmail && (
                  <p className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    This ticket has no customer email.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTicketId(null);
                        openEditTicket(activeTicket);
                      }}
                      className="font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      Add an email
                    </button>{' '}
                    to reply.
                  </p>
                )}

                {canWrite && activeTicket.customerEmail && (
                  <form
                    onSubmit={handleSendReply}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>Insert Response Template</label>
                        <Dropdown
                          value=""
                          onChange={(e) => applyTemplateToReply(e.target.value)}
                          className={inputClass}
                        >
                          <option value="">Choose predefined template...</option>
                          {state.supportResponseTemplates.map((tpl) => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.title} ({tpl.category})
                            </option>
                          ))}
                        </Dropdown>
                      </div>
                      <div>
                        <label className={labelClass}>Status After Reply</label>
                        <Dropdown
                          value={postReplyStatus}
                          onChange={(e) =>
                            setPostReplyStatus(e.target.value as 'KEEP' | SupportTicketStatus)
                          }
                          className={inputClass}
                        >
                          <option value="KEEP">Auto (Open → In Progress)</option>
                          <option value="In Progress">Set In Progress</option>
                          <option value="Pending">Set Pending (Awaiting Customer)</option>
                          <option value="Resolved">Mark Resolved</option>
                        </Dropdown>
                      </div>
                    </div>
                    <div>
                      <label className={labelClass}>Reply to Customer</label>
                      <textarea
                        rows={3}
                        required
                        maxLength={1900}
                        value={replyBody}
                        onChange={(e) => setReplyBody(e.target.value)}
                        placeholder={`Write a message to ${activeTicket.customerName}...`}
                        className={inputClass}
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send Customer Reply
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Tab 2: Internal Notes & Manager Escalation */}
            {detailTab === 'internal' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                    Private Staff Internal Notes (Hidden from Customer)
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-2.5">
                    {(activeTicket.internalNotes ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500 p-3 rounded-lg border border-dashed border-slate-200 dark:border-slate-700">
                        No internal notes yet. Add private coordination remarks for staff below.
                      </p>
                    ) : (
                      (activeTicket.internalNotes ?? []).map((n) => (
                        <div
                          key={n.id}
                          className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 text-xs"
                        >
                          <div className="flex items-center justify-between text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                            <span>
                              {[staffName(n.author), n.role].filter(Boolean).join(' · ')}
                            </span>
                            <span className="tabular-nums font-normal">
                              {formatDateTime(n.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-700 dark:text-slate-200">{n.note}</p>
                        </div>
                      ))
                    )}
                  </div>
                  {canWrite && (
                    <form onSubmit={handleAddNote} className="space-y-2">
                      <textarea
                        rows={2}
                        required
                        value={internalNoteText}
                        onChange={(e) => setInternalNoteText(e.target.value)}
                        placeholder="Add private staff comment (e.g., host check, payment ref, guide log)..."
                        className={inputClass}
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-700 text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                      >
                        Add Internal Note
                      </button>
                    </form>
                  )}
                </div>

                {/* Manager Escalation Panel */}
                <div className="space-y-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-600" />
                    Manager Escalation
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Escalate unresolved cases, policy exceptions, or fee waivers to another admin. The ticket is reassigned to them and marked Urgent.
                  </p>
                  {canWrite && (
                    <form onSubmit={handleEscalate} className="space-y-3">
                      <div>
                        <label className={labelClass}>Escalate To Manager</label>
                        <Dropdown
                          value={escalateManager}
                          onChange={(e) => setEscalateManager(e.target.value)}
                          className={inputClass}
                        >
                          {escalateManager && !managers.some((mgr) => mgr.value === escalateManager) && (
                          <option value={escalateManager}>{staffName(escalateManager)}</option>
                        )}
                        {managers.map((mgr) => (
                          <option key={mgr.value} value={mgr.value}>
                            {mgr.role ? `${mgr.name} (${mgr.role})` : mgr.name}
                          </option>
                        ))}
                        </Dropdown>
                      </div>
                      <div>
                        <label className={labelClass}>Escalation Reason</label>
                        <textarea
                          rows={3}
                          required
                          value={escalateReason}
                          onChange={(e) => setEscalateReason(e.target.value)}
                          placeholder="Explain why manager sign-off or intervention is required..."
                          className={inputClass}
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        {activeTicket.escalated ? 'Update Escalation' : 'Escalate Case to Manager'}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}

            {/* Tab 3: Attachments & Evidence */}
            {detailTab === 'attachments' && (
              <div className="space-y-4">
                {(activeTicket.attachments ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500 p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
                    No screenshots or documents attached yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(activeTicket.attachments ?? []).map((att) => (
                      <div
                        key={att.id}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 shrink-0">
                            {att.fileType === 'Image' ? <ImageIcon className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {att.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {[att.fileType, att.sizeLabel, staffName(att.uploadedBy), att.uploadedAt ? formatShortDate(att.uploadedAt) : ''].filter(Boolean).join(' · ')}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openFile(att.url)}
                            title="Open attachment"
                            className="p-1.5 rounded-md text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => handleRemoveAttachment(activeTicket.id, att.id)}
                              title="Remove attachment"
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {canWrite && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                      <label className={labelClass}>Upload File from Device</label>
                      <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        {busy ? 'Working...' : 'Choose Screenshot or Document'}
                        <input
                          type="file"
                          accept={ATTACHMENT_TYPES.join(',')}
                          disabled={busy}
                          onChange={handleFileUpload}
                          className="hidden"
                        />
                      </label>
                      <p className="text-[11px] text-slate-500">
                        Stored privately. Supports JPG, PNG, WebP, PDF, and MP4 files.
                      </p>
                    </div>

                    <form
                      onSubmit={handleManualAttach}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
                    >
                      <label className={labelClass}>Or Attach a Link to a Document</label>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          required
                          value={attachName}
                          onChange={(e) => setAttachName(e.target.value)}
                          placeholder="e.g., receipt.pdf"
                          className={`${inputClass} col-span-2`}
                        />
                        <Dropdown
                          value={attachType}
                          onChange={(e) => setAttachType(e.target.value as 'Image' | 'Document')}
                          className={inputClass}
                        >
                          <option value="Image">Image</option>
                          <option value="Document">Document</option>
                        </Dropdown>
                      </div>
                      <div className="flex gap-2">
                        <input
                          required
                          value={attachUrl}
                          onChange={(e) => setAttachUrl(e.target.value)}
                          placeholder="https://..."
                          className={inputClass}
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-3 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          Attach
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Response Template Create / Edit Modal */}
      <Modal
        open={templateFormOpen}
        onClose={() => setTemplateFormOpen(false)}
        title={editingTemplateId ? 'Edit Response Template' : 'Create Response Template'}
        subtitle="Define reusable customer service messages with optional {customerName}, {ticketId}, and {bookingId} placeholders."
      >
        <form onSubmit={handleSaveTemplate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Template Name</label>
              <input
                required
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
                placeholder="e.g., Airport Pickup Confirmation"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Topic Category</label>
              <Dropdown
                value={tplCategory}
                onChange={(e) =>
                  setTplCategory(e.target.value as SupportResponseTemplate['category'])
                }
                className={inputClass}
              >
                {topicCategories(state.supportResponseTemplates, tplCategory).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Dropdown>
            </div>
          </div>
          <div>
            <label className={labelClass}>Email / Message Subject (Optional)</label>
            <input
              value={tplSubject}
              onChange={(e) => setTplSubject(e.target.value)}
              placeholder="e.g., Your Booking Update"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Template Body</label>
            <textarea
              required
              rows={4}
              value={tplBody}
              onChange={(e) => setTplBody(e.target.value)}
              placeholder="Dear {customerName}, ..."
              className={inputClass}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTemplateFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50"
            >
              {editingTemplateId ? 'Save Template' : 'Create Template'}
            </button>
          </div>
        </form>
      </Modal>

      {/* FAQ Create / Edit Modal */}
      <Modal
        open={faqFormOpen}
        onClose={() => setFaqFormOpen(false)}
        title={editingFaqId ? 'Edit FAQ Entry' : 'Add New FAQ'}
        subtitle="Maintain up-to-date answers for customer self-service and support team reference."
      >
        <form onSubmit={handleSaveFaq} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Category</label>
              <Dropdown
                value={faqCategory}
                onChange={(e) => setFaqCategory(e.target.value as SupportFaqItem['category'])}
                className={inputClass}
              >
                {topicCategories(state.supportFaqs, faqCategory).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Publish Status</label>
              <Dropdown
                value={faqStatus}
                onChange={(e) => setFaqStatus(e.target.value as SupportFaqItem['status'])}
                className={inputClass}
              >
                <option value="Published">Published</option>
                <option value="Draft">Draft</option>
              </Dropdown>
            </div>
          </div>
          <div>
            <label className={labelClass}>Question</label>
            <input
              required
              value={faqQuestion}
              onChange={(e) => setFaqQuestion(e.target.value)}
              placeholder="e.g., How do I modify my check-in date?"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Answer</label>
            <textarea
              required
              rows={4}
              value={faqAnswer}
              onChange={(e) => setFaqAnswer(e.target.value)}
              placeholder="Provide a clear, accurate policy or troubleshooting answer..."
              className={inputClass}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFaqFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50"
            >
              {editingFaqId ? 'Save FAQ' : faqStatus === 'Published' ? 'Publish FAQ' : 'Save Draft'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
