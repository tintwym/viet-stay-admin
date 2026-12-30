import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Banknote,
  Building2,
  Check,
  CreditCard,
  Edit3,
  Eye,
  FileCheck,
  FileText,
  History,
  Mail,
  Percent,
  Plus,
  Receipt,
  RotateCcw,
  Scale,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { Ws } from '@/components/ws/context';
import { invoiceFigures, invoiceStale, methodOpts, paidByStripe, STRIPE_REFUND_NOTE } from '@/components/ws/shared';
import { DEFAULT_METHOD, MANUAL_PAYMENTS } from '@/lib/payment-methods';
import { addDays, api, diffDays, label as rawLabel, list, num, round2, sum } from '@/lib/ws/core';
import { useAdminStore } from '../../context/AdminStoreContext';
import { BOOKING, itemIdOf, keyOf, METHOD } from '../../data/map';
import type {
  Booking,
  BookingNotificationEntry,
  BookingParticipant,
  CouponValidationResult,
  BookingRefundRequest,
  FinancialAdjustment,
  OperationalExpense,
  PaymentGatewayConfig,
  PaymentTransaction,
} from '../../types/admin';
import {
  dayFromNow,
  exportBookingConfirmationPdf,
  exportBookingInvoicePdf,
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

type BookingDetailTab =
  | 'overview'
  | 'guests'
  | 'assignment'
  | 'cancellation'
  | 'invoice'
  | 'history';

type Method = PaymentTransaction['method'];
type Cur = 'USD' | 'VND' | 'MMK';

const PAYMENT_METHODS: Method[] = !MANUAL_PAYMENTS ? ['Stripe'] : [
  'Bank Transfer',
  'Credit Card',
  'Debit Card',
  'MMQR',
  'E-wallet',
  'Cash',
  'Other',
];

const MAX_GUESTS = 20;
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '') && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const shiftDay = (d: string, n: number) => (isDay(d) ? addDays(d, n) : d);
const joinDots = (...parts: (string | number | false | null | undefined)[]) =>
  parts.filter((p) => p !== '' && p !== false && p !== null && p !== undefined).join(' · ');

/** Record ids start with a shared prefix and timestamp, so the tail is the distinctive part. */

function bookingRef(ws: Ws, id?: string) {
  if (!id) return '—';
  const ref = ws.m.bookingById.get(id)?.ref;
  return ref && ref !== id ? String(ref) : shortId(id);
}

function issuedInvoice(ws: Ws, id: string) {
  return ws.m.invoices.find((i) => i.bookingId === id && i.status !== 'void');
}

function invoiceNo(ws: Ws, id: string) {
  return String(issuedInvoice(ws, id)?.number ?? '');
}

function invoiceTotals(ws: Ws, b: Booking) {
  const inv = issuedInvoice(ws, b.id);
  const raw = ws.m.bookingById.get(b.id) ?? { id: b.id, total: b.totalAmount };
  const t = invoiceFigures(ws.m, raw, inv);
  const stale = invoiceStale(inv, raw);
  return {
    rate: t.rate,
    tax: round2(t.tax),
    subtotal: round2(t.total - t.tax),
    total: round2(t.total),
    issued: !!inv,
    note: stale
      ? ws.can('bookings') || ws.can('finance')
        ? 'Outdated: downloading replaces it with a new invoice'
        : 'Outdated: showing the current total'
      : t.custom
        ? 'Custom invoice amount'
        : '',
  };
}

function StripeRefundNote({ bookingId }: { bookingId?: string }) {
  const { ws } = useAdminStore();
  if (!bookingId || !paidByStripe(ws.m.bookingById.get(bookingId))) return null;
  return <p className="text-xs text-amber-700 dark:text-amber-400">{STRIPE_REFUND_NOTE}</p>;
}

function enabledMethods(ws: Ws): Method[] {
  const on = new Set(methodOpts(ws.m).map((k) => METHOD.to(k)));
  const out = PAYMENT_METHODS.filter((x) => on.has(x));
  return out.length ? out : PAYMENT_METHODS;
}

function MethodOptions({ current }: { current?: Method }) {
  const { ws } = useAdminStore();
  const opts = enabledMethods(ws);
  const shown = current && !opts.includes(current) ? [...opts, current] : opts;
  return (
    <>
      {shown.map((x) => (
        <option key={x} value={x}>
          {x}
        </option>
      ))}
    </>
  );
}

function MissingOption({ value, rows }: { value: string; rows: { id: string }[] }) {
  if (!value || rows.some((r) => r.id === value)) return null;
  return <option value={value}>{shortId(value)} (unavailable)</option>;
}

function EmptyRow({ cols, text }: { cols: number; text: string }) {
  return (
    <tr>
      <td colSpan={cols} className="py-8 px-4 text-center text-xs text-slate-500">
        {text}
      </td>
    </tr>
  );
}

/** The refund-request endpoint needs booking access; finance-only staff record refunds directly. */
function useRefundRequest() {
  const { ws, submitBookingRefundRequest } = useAdminStore();
  const allowed = ws.can('bookings') || ws.can('finance');
  const submit = (id: string, p: { amount: number; reason: string; method: Method }) =>
    ws.can('bookings')
      ? submitBookingRefundRequest(id, p)
      : ws.run(
          () =>
            api.create('refunds', {
              bookingId: id,
              amount: p.amount,
              reason: p.reason,
              method: METHOD.from(p.method),
              status: 'pending',
            }),
          'Refund requested',
        );
  return { allowed, submit };
}

function RefundActions({ bookingId, request }: { bookingId: string; request: BookingRefundRequest }) {
  const { ws, saving, updateBookingRefundStatus } = useAdminStore();
  if (request.status !== 'Pending' && request.status !== 'Approved') return null;
  const disabled = !ws.can('finance') || saving;
  // Legacy credit refunds have no approval step.
  const raw = ws.m.refunds.find((r) => r.id === request.id);
  const isCredit = raw?.source === 'credit';
  // A credit refund paid by card already went through Stripe.
  const stripeNote = !(isCredit && raw?.method === 'card') && paidByStripe(ws.m.bookingById.get(bookingId));
  const canApprove = request.status === 'Pending' && !isCredit;
  const set = async (s: BookingRefundRequest['status']) => {
    if (
      s === 'Processed' &&
      !(await ws.confirm(
        `Confirm that ${ws.money(request.amount)} has been refunded to the customer?${stripeNote ? ` ${STRIPE_REFUND_NOTE}` : ''}`,
        'Mark processed',
      ))
    )
      return;
    await updateBookingRefundStatus(bookingId, request.id, s);
  };
  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      {canApprove ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => set('Approved')}
          className="px-2.5 py-1 text-xs font-medium rounded-md bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
        >
          Approve
        </button>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => set('Processed')}
          className="px-2.5 py-1 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
        >
          Mark Processed
        </button>
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() => set('Rejected')}
        className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 cursor-pointer"
      >
        Reject
      </button>
    </div>
  );
}

function RefundForm({
  bookings,
  fixed,
  currency,
  onDone,
}: {
  bookings: Booking[];
  fixed?: boolean;
  currency: Cur;
  onDone?: (left: number) => void;
}) {
  const { ws, saving, notify } = useAdminStore();
  const { submit } = useRefundRequest();
  const methods = enabledMethods(ws);
  const methodFor = (b?: Booking): Method => {
    const raw = b ? ws.m.bookingById.get(b.id)?.method : '';
    return raw && MANUAL_PAYMENTS ? METHOD.to(raw) : methods[0];
  };
  const first = fixed ? bookings[0] : undefined;
  const [bookingId, setBookingId] = useState(first?.id ?? '');
  const [amount, setAmount] = useState(first ? String(first.refundable ?? 0) : '');
  const [method, setMethod] = useState<Method>(() => methodFor(first));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const target = fixed ? first : bookings.find((b) => b.id === bookingId);
  const cap = target?.refundable ?? 0;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const amt = round2(numOr(amount));
    if (!target) return notify('Choose a booking', 'error');
    if (amt <= 0) return notify('Enter a refund amount greater than zero', 'error');
    if (amt > cap) return notify(`The refund cannot exceed $${cap}`, 'error');
    if (!reason.trim()) return notify('Enter a refund reason', 'error');
    setBusy(true);
    const ok = await submit(target.id, { amount: amt, reason: reason.trim(), method });
    setBusy(false);
    if (!ok) return;
    const left = Math.max(0, round2(cap - amt));
    setReason('');
    setAmount(String(left));
    onDone?.(left);
  };

  return (
    <form
      onSubmit={onSubmit}
      className={
        fixed
          ? 'p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-3'
          : 'space-y-3'
      }
    >
      <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
        Submit New Refund Request
        {target ? ` · Up to ${formatCurrency(cap, currency)} refundable` : ''}
      </span>
      {!fixed && (
        <select
          value={bookingId}
          required
          aria-label="Booking"
          onChange={(e) => {
            const b = bookings.find((x) => x.id === e.target.value);
            setBookingId(e.target.value);
            setAmount(b ? String(b.refundable ?? 0) : '');
            setMethod(methodFor(b));
          }}
          className={inputClass}
        >
          <option value="">Choose a booking</option>
          {bookings.map((b) => (
            <option key={b.id} value={b.id}>
              {joinDots(bookingRef(ws, b.id), b.customerName, b.itemName)}
            </option>
          ))}
        </select>
      )}
      <div className={`grid grid-cols-1 ${fixed ? 'sm:grid-cols-4' : 'sm:grid-cols-2'} gap-2.5`}>
        <input
          type="number"
          min={0.01}
          max={cap || undefined}
          step="any"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount (USD)"
          aria-label="Refund amount (USD)"
          title="Refund amount (USD)"
          required
          className={inputClass}
        />
        <select
          value={method}
          aria-label="Refund method"
          onChange={(e) => setMethod(e.target.value as Method)}
          className={inputClass}
        >
          <MethodOptions current={method} />
        </select>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Refund reason (required)"
          required
          className={`${inputClass} sm:col-span-2`}
        />
      </div>
      {!fixed && <StripeRefundNote bookingId={target?.id} />}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500">Amount in USD</span>
        <button
          type="submit"
          disabled={busy || saving}
          className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
        >
          Submit Refund Request
        </button>
      </div>
    </form>
  );
}

const serviceTypeOf = (itemId: string): Booking['serviceType'] =>
  itemId.startsWith('package:') ? 'Combined' : itemId.startsWith('tour:') ? 'Trip Package' : 'Homestay';
export function BookingManagementView() {
  const {
    ws,
    state,
    saving,
    notify,
    hasPermission,
    addBooking,
    quoteBooking,
    updateBooking,
    updateBookingStatus,
    cancelBookingWithDetails,
    declineCancellation,
    sendBookingNotification,
    checkCoupon,
  } = useAdminStore();
  const { m } = ws;
  const currency = state.settings.currency;
  const canWrite = hasPermission('write');
  const refundRequest = useRefundRequest();
  const methods = enabledMethods(ws);
  const ref = (id?: string | null) => bookingRef(ws, id ?? '');
  const nav = ws.nav.module === 'bookings' && !ws.nav.tab ? ws.nav : null;

  const [search, setSearch] = useState(nav?.q ?? '');
  const [statusFilter, setStatusFilter] = useState<'ALL' | Booking['status']>(
    nav?.filter && ['pending', 'confirmed', 'completed', 'cancelled'].includes(nav.filter)
      ? BOOKING.to(nav.filter)
      : 'ALL',
  );
  const [serviceFilter, setServiceFilter] = useState<'ALL' | Booking['serviceType']>('ALL');

  // Create / Edit / Modify modal state
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [editingBookingId, setEditingBookingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [customerId, setCustomerId] = useState('');
  const [serviceType, setServiceType] = useState<Booking['serviceType']>('Trip Package');
  const [itemId, setItemId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [scheduleId, setScheduleId] = useState('');
  const [guideId, setGuideId] = useState('');
  const [transportId, setTransportId] = useState('');
  const [startDate, setStartDate] = useState(() => dayFromNow(1));
  const [endDate, setEndDate] = useState(() => dayFromNow(3));
  const [guests, setGuests] = useState('2');
  // null means the total follows the calculated price.
  const [totalOverride, setTotalOverride] = useState<string | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<Booking['paymentStatus']>('Pending');
  const [newStatus, setNewStatus] = useState<Booking['status']>('Pending');
  const [leadGuestName, setLeadGuestName] = useState('');
  const [leadGuestEmail, setLeadGuestEmail] = useState('');
  const [leadGuestPhone, setLeadGuestPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [couponCheck, setCouponCheck] = useState<{ key: string; result: CouponValidationResult } | null>(null);
  const [modificationReason, setModificationReason] = useState('');

  // Detail & Operations modal
  const [detailBookingId, setDetailBookingId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<BookingDetailTab>('overview');

  // Reject / Cancel dedicated modal
  const [rejectTarget, setRejectTarget] = useState<Booking | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Guest participant form state
  const [pName, setPName] = useState('');
  const [pAgeGroup, setPAgeGroup] = useState<'Adult' | 'Child'>('Adult');
  const [pIdNumber, setPIdNumber] = useState('');
  const [pRequest, setPRequest] = useState('');

  // Guest contact edit state inside detail tab
  const [editingGuestContact, setEditingGuestContact] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactNationality, setContactNationality] = useState('');

  // Assignment form state inside detail tab
  const [assignRoomId, setAssignRoomId] = useState('');
  const [assignScheduleId, setAssignScheduleId] = useState('');
  const [assignGuideId, setAssignGuideId] = useState('');
  const [assignTransportId, setAssignTransportId] = useState('');

  // Cancellation & Refund form state inside detail tab
  const [cancelRequestedBy, setCancelRequestedBy] = useState<'Customer' | 'Admin'>('Customer');
  const [cancelReason, setCancelReason] = useState('');
  const [cancelFee, setCancelFee] = useState('0');
  const [cancelRefundAmt, setCancelRefundAmt] = useState('0');
  const [cancelRefundMethod, setCancelRefundMethod] =
    useState<PaymentTransaction['method']>(METHOD.to(DEFAULT_METHOD));



  // Notification composer state inside detail tab
  const [noticeType, setNoticeType] = useState<BookingNotificationEntry['type']>('Confirmation');
  const [noticeChannel, setNoticeChannel] = useState<BookingNotificationEntry['channel']>('Email');
  const [noticeSubject, setNoticeSubject] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');

  const detailBooking = useMemo(
    () => state.bookings.find((b) => b.id === detailBookingId) ?? null,
    [state.bookings, detailBookingId],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.bookings.filter((b) => {
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      if (serviceFilter !== 'ALL' && b.serviceType !== serviceFilter) return false;
      if (!q) return true;
      return (
        b.id.toLowerCase().includes(q) ||
        String(m.bookingById.get(b.id)?.ref ?? '').toLowerCase().includes(q) ||
        shortId(b.id).toLowerCase().includes(q) ||
        invoiceNo(ws, b.id).toLowerCase().includes(q) ||
        (b.customerName ?? '').toLowerCase().includes(q) ||
        (b.guestInfo?.leadGuestName ?? '').toLowerCase().includes(q) ||
        (b.guestInfo?.leadGuestEmail ?? '').toLowerCase().includes(q) ||
        (b.guestInfo?.leadGuestPhone ?? '').toLowerCase().includes(q) ||
        (b.itemName ?? '').toLowerCase().includes(q) ||
        (b.assignments?.guideName ?? '').toLowerCase().includes(q) ||
        (b.assignments?.transportName ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.bookings, search, statusFilter, serviceFilter, m]);

  const exportColumns = useMemo(
    () => [
      { key: 'id', label: 'Booking ID', accessor: (b: Booking) => b.id },
      { key: 'ref', label: 'Reference', accessor: (b: Booking) => String(m.bookingById.get(b.id)?.ref ?? '') },
      { key: 'invoiceNumber', label: 'Invoice #', accessor: (b: Booking) => invoiceNo(ws, b.id) },
      { key: 'customerName', label: 'Customer', accessor: (b: Booking) => b.customerName },
      { key: 'serviceType', label: 'Service Type', accessor: (b: Booking) => b.serviceType },
      { key: 'itemName', label: 'Property / Package', accessor: (b: Booking) => b.itemName },
      {
        key: 'assignedGuide',
        label: 'Assigned Guide',
        accessor: (b: Booking) => b.assignments?.guideName ?? 'Unassigned',
      },
      {
        key: 'assignedVehicle',
        label: 'Assigned Vehicle',
        accessor: (b: Booking) => b.assignments?.transportName ?? 'Unassigned',
      },
      { key: 'startDate', label: 'Start Date', accessor: (b: Booking) => b.startDate },
      { key: 'endDate', label: 'End Date', accessor: (b: Booking) => b.endDate },
      { key: 'guests', label: 'Guests', accessor: (b: Booking) => b.guests },
      { key: 'totalAmount', label: 'Total (USD)', accessor: (b: Booking) => b.totalAmount },
      { key: 'paidAmount', label: 'Paid (USD)', accessor: (b: Booking) => b.paidAmount ?? 0 },
      { key: 'paymentStatus', label: 'Payment Status', accessor: (b: Booking) => b.paymentStatus },
      { key: 'status', label: 'Booking Status', accessor: (b: Booking) => b.status },
    ],
    [m],
  );

  const handleExportCsv = () => exportToCsv('an-viet-bookings.csv', exportColumns, filtered);
  const handleExportExcel = () =>
    exportToExcel('an-viet-bookings.xlsx', exportColumns, filtered, 'Bookings');
  const handleExportPdf = () =>
    exportToPdf('an-viet-bookings.pdf', 'Bookings & Reservations Report', exportColumns, filtered);

  const serviceOf = (id: string) => (id ? m.services.get(keyOf(id)) : undefined);
  const isBookable = (id: string) => {
    const s = serviceOf(id);
    return !!s && ['active', 'published'].includes(s.status) && s.approval === 'approved' && s.bookable !== false;
  };
  const serviceOptions = (type: Booking['serviceType'], keep?: string) => {
    const all =
      type === 'Homestay'
        ? state.homestays.map((h) => ({
            id: h.id,
            label: `${h.name}${h.location ? ` (${h.location})` : ''} · ${formatCurrency(h.basePricePerNight, currency)}/nt`,
          }))
        : state.tripPackages
            .filter((p) => p.id.startsWith(type === 'Combined' ? 'package:' : 'tour:'))
            .map((p) => ({
              id: p.id,
              label: `${p.title} (${formatCurrency(p.pricePerGuest, currency)}/guest)`,
            }));
    const live = all.filter((o) => isBookable(o.id));
    const shown = (live.length ? live : all).slice();
    if (keep && !shown.some((o) => o.id === keep)) {
      const s = serviceOf(keep);
      if (!s || serviceTypeOf(keep) === type) {
        shown.unshift({ id: keep, label: all.find((o) => o.id === keep)?.label ?? s?.name ?? keep });
      }
    }
    return shown;
  };
  const staysOf = (id: string): string[] => {
    const key = keyOf(id);
    if (key.startsWith('homestay:')) return [key.slice(9)];
    return list<string>(m.services.get(key)?.items)
      .filter((i) => i.startsWith('homestay:'))
      .map((i) => i.slice(9));
  };
  const roomsFor = (id: string, keep?: string) => {
    const slugs = staysOf(id);
    return state.rooms.filter(
      (r) => r.id === keep || (slugs.includes(r.homestayId) && m.roomById.get(r.id)?.status === 'active'),
    );
  };
  const schedulesFor = (id: string, keep?: string) =>
    state.tripSchedules.filter(
      (s) =>
        s.id === keep ||
        (!!id && s.packageId === id && s.status !== 'Cancelled' && s.status !== 'Completed'),
    );
  const scheduleLabel = (s: { departureDate: string; departureTime?: string }) =>
    joinDots(formatShortDate(s.departureDate), s.departureTime);
  const tripNights = (id: string) => {
    const s = serviceOf(id);
    if (!s || s.type === 'homestay') return 1;
    return Math.max(1, num(s.nights) || num(s.days, 2) - 1);
  };
  const scheduleEnd = (s: { departureDate: string; returnDate: string }) =>
    s.returnDate > s.departureDate ? s.returnDate : shiftDay(s.departureDate, 1);
  const explicitSchedule = (id: string) => String(m.bookingById.get(id)?.scheduleId ?? '');
  const scheduleToSave = (b: Booking, chosen: string, start: string, item: string) =>
    chosen === (b.assignments?.scheduleId ?? '') && start === b.startDate && item === b.itemId
      ? explicitSchedule(b.id)
      : chosen;

  const pendingCancel = (b: Booking) =>
    b.status === 'Cancelled'
      ? undefined
      : m.cancellations.find((c) => c.bookingId === b.id && c.status === 'pending');
  const pendingCancellations = state.bookings.filter((b) => pendingCancel(b));
  const requesterOf = (raw: unknown): 'Customer' | 'Admin' =>
    raw && raw !== 'admin' ? 'Customer' : 'Admin';

  const editing =
    formMode === 'edit' ? state.bookings.find((b) => b.id === editingBookingId) ?? null : null;
  const editingRaw = editing ? m.bookingById.get(editing.id) : undefined;
  const isStay = serviceType === 'Homestay';
  const formServices = serviceOptions(serviceType, editing?.itemId);
  const formStays = staysOf(itemId);
  const roomsForSelectedHomestay = roomsFor(itemId, editing && editing.itemId === itemId ? editing.assignments?.roomId : undefined);
  const schedulesForSelectedPackage = schedulesFor(itemId, editing && editing.itemId === itemId ? editing.assignments?.scheduleId : undefined);
  const guestCap = Math.max(MAX_GUESTS, editing?.guests ?? 0);

  const roomsForAssign = detailBooking ? roomsFor(detailBooking.itemId, detailBooking.assignments?.roomId) : [];
  const schedulesForAssign = detailBooking ? schedulesFor(detailBooking.itemId, detailBooking.assignments?.scheduleId) : [];

  const syncCustomerContact = (cid: string) => {
    const cust = state.customers.find((c) => c.id === cid);
    setLeadGuestName(cust?.fullName ?? '');
    setLeadGuestEmail(cust?.email ?? '');
    setLeadGuestPhone(cust?.phone ?? '');
  };

  const openCreateModal = (preset?: Record<string, any>) => {
    const presetId = preset?.selection && m.services.has(preset.selection) ? itemIdOf(preset.selection) : '';
    const type: Booking['serviceType'] = presetId
      ? serviceTypeOf(presetId)
      : (['Trip Package', 'Homestay', 'Combined'] as const).find((t) => serviceOptions(t).length) ?? 'Trip Package';
    const id = presetId || serviceOptions(type)[0]?.id || '';
    const start = presetId && isDay(preset?.checkIn) ? String(preset!.checkIn) : dayFromNow(1);

    setFormMode('create');
    setEditingBookingId(null);
    setCustomerId('');
    setServiceType(type);
    setItemId(id);
    setRoomId('');
    setScheduleId(presetId ? preset?.scheduleId ?? '' : '');
    setGuideId(presetId ? preset?.guideId ?? '' : '');
    setTransportId(presetId ? preset?.vehicleId ?? '' : '');
    setStartDate(start);
    setEndDate(presetId && isDay(preset?.checkOut) ? String(preset!.checkOut) : shiftDay(start, tripNights(id)));
    setGuests('2');
    setTotalOverride(null);
    setPaymentStatus('Pending');
    setNewStatus('Pending');
    setLeadGuestName('');
    setLeadGuestEmail('');
    setLeadGuestPhone('');
    setNotes('');
    setCouponCode('');
    setCouponCheck(null);
    setModificationReason('');
    setFormOpen(true);
  };

  const openEditModal = (b: Booking) => {
    setFormMode('edit');
    setEditingBookingId(b.id);
    setCustomerId(b.customerId);
    setServiceType(b.serviceType);
    setItemId(b.itemId);
    setRoomId(b.assignments?.roomId ?? '');
    setScheduleId(b.assignments?.scheduleId ?? '');
    setGuideId(b.assignments?.guideId ?? '');
    setTransportId(b.assignments?.transportId ?? '');
    setStartDate(b.startDate ?? '');
    setEndDate(b.endDate ?? '');
    setGuests(String(b.guests));
    setTotalOverride(null);
    setPaymentStatus(b.paymentStatus);
    setLeadGuestName(b.guestInfo?.leadGuestName ?? b.customerName);
    setLeadGuestEmail(b.guestInfo?.leadGuestEmail ?? '');
    setLeadGuestPhone(b.guestInfo?.leadGuestPhone ?? '');
    setNotes(b.notes ?? '');
    setCouponCode('');
    setCouponCheck(null);
    setModificationReason('');
    setFormOpen(true);
  };

  const changeService = (id: string, type: Booking['serviceType'] = serviceType) => {
    setItemId(id);
    setRoomId('');
    setScheduleId('');
    if (type !== 'Homestay' && id && isDay(startDate)) setEndDate(shiftDay(startDate, tripNights(id)));
  };

  const changeStart = (d: string) => {
    setStartDate(d);
    if (!isDay(d)) return;
    if (!isDay(endDate) || endDate <= d) {
      const span = isDay(startDate) && isDay(endDate) ? diffDays(startDate, endDate) : 0;
      setEndDate(shiftDay(d, span > 0 ? span : tripNights(itemId)));
    }
    const sch = state.tripSchedules.find((s) => s.id === scheduleId);
    if (sch && sch.departureDate !== d) setScheduleId('');
  };

  const applyNoticeTemplate = (b: Booking, type: BookingNotificationEntry['type']) => {
    setNoticeType(type);
    const raw = m.bookingById.get(b.id);
    const guestName = b.guestInfo?.leadGuestName || b.customerName;
    const reference = String(raw?.ref || b.id);
    const brand = state.settings.companyName || 'An Việt';
    const tpl = state.emailTemplates.find((t) => t.id === type.toLowerCase());
    if (tpl && tpl.subject && tpl.body) {
      const vars: Record<string, string> = {
        name: guestName,
        service: b.itemName || 'your trip',
        start: b.startDate ?? '',
        end: b.endDate ?? '',
        guests: String(b.guests),
        reference,
        balance: formatCurrency(num(raw?.balance), 'USD'),
        note: '',
      };
      const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (all, k: string) => vars[k] ?? all);
      setNoticeSubject(fill(tpl.subject));
      setNoticeMessage(fill(tpl.body));
      return;
    }
    const contact = state.settings.supportEmail ? `\n\nQuestions? Contact us at ${state.settings.supportEmail}.` : '';
    setNoticeSubject(`Update to your booking for ${b.itemName || 'your trip'}`);
    setNoticeMessage(
      `Hi ${guestName},\n\nYour booking for ${b.itemName || 'your trip'} has been updated.\nDates: ${b.startDate} to ${b.endDate}\nGuests: ${b.guests}\nReference: ${reference}${contact}\n\n— ${brand} team`,
    );
  };

  const openDetailModal = (b: Booking, initialTab: BookingDetailTab = 'overview') => {
    setDetailBookingId(b.id);
    setDetailTab(initialTab);

    // Sync guest contact form
    setEditingGuestContact(false);
    setContactName(b.guestInfo?.leadGuestName ?? b.customerName);
    setContactEmail(b.guestInfo?.leadGuestEmail ?? '');
    setContactPhone(b.guestInfo?.leadGuestPhone ?? '');
    setContactNationality(b.guestInfo?.nationality ?? '');
    setPName('');
    setPAgeGroup('Adult');
    setPIdNumber('');
    setPRequest('');

    // Sync assignment selectors
    setAssignRoomId(b.assignments?.roomId ?? '');
    setAssignScheduleId(b.assignments?.scheduleId ?? '');
    setAssignGuideId(b.assignments?.guideId ?? '');
    setAssignTransportId(b.assignments?.transportId ?? '');

    // Sync cancellation & refund defaults
    const open = pendingCancel(b);
    const fee = num(open?.fee);
    const paidWith = m.bookingById.get(b.id)?.method;
    setCancelRequestedBy(open ? requesterOf(open.requestedBy) : 'Customer');
    setCancelReason(String(open?.reason ?? ''));
    setCancelFee(String(fee));
    setCancelRefundAmt(String(Math.max(0, round2((b.refundable ?? 0) - fee))));
    setCancelRefundMethod(paidWith && MANUAL_PAYMENTS ? METHOD.to(paidWith) : methods[0]);

    // Sync notification template defaults
    setNoticeChannel('Email');
    applyNoticeTemplate(
      b,
      b.status === 'Cancelled' ? 'Cancellation' : b.status === 'Pending' ? 'Modification' : 'Confirmation',
    );
  };

  const navHandled = useRef(false);
  useEffect(() => {
    if (navHandled.current || !nav) return;
    navHandled.current = true;
    const target = nav.id ? state.bookings.find((b) => b.id === nav.id) : undefined;
    if (target) openDetailModal(target);
    else if (nav.create && canWrite) openCreateModal(nav.preset);
  }, []);

  // Pricing. On create the field holds the price before discount; on edit it holds the final total.
  const parsedGuests = Math.round(numOr(guests));
  const savedEnd = !isStay && isDay(startDate) && isDay(endDate) && endDate <= startDate ? shiftDay(startDate, 1) : endDate;
  const datesValid = isDay(startDate) && isDay(endDate) && (isStay ? endDate > startDate : endDate >= startDate);
  const formGuestInfo = {
    leadGuestName: leadGuestName.trim(),
    leadGuestEmail: leadGuestEmail.trim(),
    leadGuestPhone: leadGuestPhone.trim(),
    nationality: editing
      ? editing.guestInfo?.nationality ?? ''
      : state.customers.find((c) => c.id === customerId)?.nationality ?? '',
    participants: editing?.guestInfo?.participants ?? [],
  };
  const formAssignments = {
    roomId: roomId || undefined,
    scheduleId: isStay
      ? undefined
      : (editing ? scheduleToSave(editing, scheduleId, startDate, itemId) : scheduleId) || undefined,
    guideId: guideId || undefined,
    transportId: transportId || undefined,
  };
  const quoted =
    formOpen && datesValid && parsedGuests > 0
      ? round2(
          num(
            quoteBooking({
              itemId,
              startDate,
              endDate: savedEnd,
              guests: parsedGuests,
              guestInfo: formGuestInfo,
              assignments: formAssignments,
            }),
          ),
        )
      : 0;
  const existingDiscount = editing?.discountAmount ?? 0;
  const calculatedTotal = Math.max(0, round2(quoted - existingDiscount));
  const pricingChanged =
    !editing ||
    editing.itemId !== itemId ||
    editing.startDate !== startDate ||
    editing.endDate !== savedEnd ||
    editing.guests !== parsedGuests ||
    (isStay && (editing.assignments?.roomId ?? '') !== roomId);
  const keepExisting = !!editing && (!pricingChanged || !!num(editingRaw?.customTotal) || !serviceOf(itemId));
  const autoTotal = keepExisting ? editing!.totalAmount : calculatedTotal;
  const totalAmount = totalOverride ?? String(autoTotal);
  const parsedTotal = round2(numOr(totalAmount));

  const couponInput = {
    code: couponCode.trim(),
    customerId: customerId || undefined,
    email: leadGuestEmail.trim(),
    serviceCategory: serviceType,
    serviceId: itemId,
    bookingAmount: parsedTotal,
    checkoutDate: startDate,
    endDate: savedEnd,
    guests: parsedGuests,
  };
  const couponKey =
    formOpen && formMode === 'create' && couponInput.code && itemId && datesValid && parsedGuests > 0
      ? JSON.stringify([couponInput.code, couponInput.email, itemId, startDate, savedEnd, parsedGuests, roomId, parsedTotal])
      : '';
  useEffect(() => {
    if (!couponKey) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const result = await checkCoupon(couponInput);
      if (!stale) setCouponCheck({ key: couponKey, result });
    }, 450);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [couponKey]);
  const checkoutCouponValidation = couponKey && couponCheck?.key === couponKey ? couponCheck.result : null;

  const guarded = async (fn: () => Promise<boolean>) => {
    if (submitting) return false;
    setSubmitting(true);
    try {
      return await fn();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const fail = (msg: string) => notify(msg, 'error');
    if (formMode === 'edit' && !editing) return fail('This booking no longer exists');
    if ((!editing || itemId !== editing.itemId) && !serviceOf(itemId)) return fail('Choose a homestay or trip package');
    if (!formGuestInfo.leadGuestName || !formGuestInfo.leadGuestEmail) return fail('Enter the guest name and email');
    if (!datesValid) return fail(isStay ? 'Check-out must be after check-in' : 'End date cannot be before the start date');
    if (parsedGuests < 1 || parsedGuests > guestCap) return fail(`Guests must be between 1 and ${guestCap}`);
    if (totalAmount === '' || parsedTotal < 0) return fail('Enter a valid total amount');
    if (parsedTotal !== autoTotal && parsedTotal + existingDiscount <= 0 && quoted > 0)
      return fail('Enter a total greater than zero');

    const ok = await guarded(async () => {
      if (!editing) {
        let coupon: CouponValidationResult | null = null;
        if (couponInput.code) {
          coupon = checkoutCouponValidation ?? (await checkCoupon(couponInput));
          setCouponCheck({ key: couponKey, result: coupon });
          if (!coupon.valid) {
            fail(coupon.reason || 'This coupon cannot be applied');
            return false;
          }
        }
        const discount = coupon ? Math.round(coupon.discountAmount) : 0;
        return addBooking({
          customerId,
          customerName: formGuestInfo.leadGuestName,
          serviceType,
          itemId,
          startDate,
          endDate: savedEnd,
          guests: parsedGuests,
          totalAmount: Math.max(0, round2(parsedTotal - discount)),
          couponCode: coupon ? coupon.promotion?.code ?? couponInput.code.toUpperCase() : undefined,
          discountAmount: coupon ? discount : undefined,
          paymentStatus: ws.can('finance') && paymentStatus === 'Paid' ? 'Paid' : 'Pending',
          status: newStatus,
          notes: notes.trim() || undefined,
          guestInfo: formGuestInfo,
          assignments: formAssignments,
        });
      }

      const changesSummary = joinDots(
        editing.startDate !== startDate || editing.endDate !== savedEnd ? `Dates: ${startDate} to ${savedEnd}` : null,
        editing.guests !== parsedGuests ? `Guests: ${parsedGuests}` : null,
        editing.itemId !== itemId ? `Service: ${serviceOf(itemId)?.name ?? itemId}` : null,
        editing.totalAmount !== parsedTotal ? `Total: $${parsedTotal}` : null,
        modificationReason.trim() ? `Note: ${modificationReason.trim()}` : null,
      );
      return updateBooking(
        editing.id,
        {
          itemId: itemId !== editing.itemId ? itemId : undefined,
          startDate,
          endDate: savedEnd,
          guests: parsedGuests,
          totalAmount: parsedTotal,
          notes: notes.trim(),
          guestInfo: formGuestInfo,
          assignments: formAssignments,
        },
        'Booking Modified',
        changesSummary || 'Updated booking details',
        !keepExisting || (totalOverride !== null && parsedTotal === calculatedTotal && !!serviceOf(itemId)),
      );
    });
    if (ok) setFormOpen(false);
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectReason.trim()) return notify('Enter a rejection reason', 'error');
    const ok = await guarded(() =>
      updateBookingStatus(rejectTarget.id, 'Cancelled', `Booking request rejected: ${rejectReason.trim()}`),
    );
    if (!ok) return;
    setRejectTarget(null);
    setRejectReason('');
  };

  const handleSaveGuestContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailBooking) return;
    if (!contactName.trim() || !contactEmail.trim()) return notify('Enter the guest name and email', 'error');
    const ok = await guarded(() =>
      updateBooking(
        detailBooking.id,
        {
          guestInfo: {
            leadGuestName: contactName.trim(),
            leadGuestEmail: contactEmail.trim(),
            leadGuestPhone: contactPhone.trim(),
            nationality: contactNationality.trim(),
            participants: detailBooking.guestInfo?.participants ?? [],
          },
        },
        'Guest Information Updated',
        `Updated lead guest contact (${contactName.trim()})`,
      ),
    );
    if (ok) setEditingGuestContact(false);
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailBooking || !pName.trim()) return;
    const participant: BookingParticipant = {
      id: `p-${Date.now().toString(36)}`,
      fullName: pName.trim(),
      ageGroup: pAgeGroup,
      idNumber: pIdNumber.trim() || undefined,
      specialRequest: pRequest.trim() || undefined,
    };
    const nextParticipants = [...(detailBooking.guestInfo?.participants ?? []), participant];
    const ok = await guarded(() =>
      updateBooking(
        detailBooking.id,
        {
          guestInfo: {
            leadGuestName: detailBooking.guestInfo?.leadGuestName ?? detailBooking.customerName,
            leadGuestEmail: detailBooking.guestInfo?.leadGuestEmail ?? '',
            leadGuestPhone: detailBooking.guestInfo?.leadGuestPhone ?? '',
            nationality: detailBooking.guestInfo?.nationality ?? '',
            participants: nextParticipants,
          },
        },
        'Participant Added',
        `Added ${participant.fullName} (${participant.ageGroup})`,
      ),
    );
    if (!ok) return;
    setPName('');
    setPIdNumber('');
    setPRequest('');
  };

  const handleRemoveParticipant = (participantId: string) => {
    if (!detailBooking) return;
    const removed = detailBooking.guestInfo?.participants.find((p) => p.id === participantId);
    const nextParticipants = (detailBooking.guestInfo?.participants ?? []).filter(
      (p) => p.id !== participantId,
    );
    void guarded(() =>
      updateBooking(
        detailBooking.id,
        {
          guestInfo: {
            leadGuestName: detailBooking.guestInfo?.leadGuestName ?? detailBooking.customerName,
            leadGuestEmail: detailBooking.guestInfo?.leadGuestEmail ?? '',
            leadGuestPhone: detailBooking.guestInfo?.leadGuestPhone ?? '',
            nationality: detailBooking.guestInfo?.nationality ?? '',
            participants: nextParticipants,
          },
        },
        'Participant Removed',
        `Removed participant ${removed?.fullName || ''}`.trim(),
      ),
    );
  };

  const movedSchedule =
    detailBooking && assignScheduleId && assignScheduleId !== (detailBooking.assignments?.scheduleId ?? '')
      ? state.tripSchedules.find((x) => x.id === assignScheduleId && x.departureDate !== detailBooking.startDate)
      : undefined;

  const handleSaveAssignments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailBooking) return;
    const r = state.rooms.find((x) => x.id === assignRoomId);
    const s = state.tripSchedules.find((x) => x.id === assignScheduleId);
    const g = state.tourGuides.find((x) => x.id === assignGuideId);
    const t = state.transportation.find((x) => x.id === assignTransportId);

    const summary = joinDots(
      r ? `Room: ${r.roomCode}` : null,
      s ? `Schedule: ${s.departureDate}` : null,
      g ? `Guide: ${g.fullName}` : null,
      t ? `Vehicle: ${t.vehicleName}` : null,
    );
    const start = movedSchedule ? movedSchedule.departureDate : detailBooking.startDate;

    await guarded(() =>
      updateBooking(
        detailBooking.id,
        {
          ...(movedSchedule ? { startDate: start, endDate: scheduleEnd(movedSchedule) } : {}),
          assignments: {
            roomId: assignRoomId || undefined,
            scheduleId: scheduleToSave(detailBooking, assignScheduleId, start, detailBooking.itemId) || undefined,
            guideId: assignGuideId || undefined,
            transportId: assignTransportId || undefined,
          },
        },
        'Resources Assigned',
        summary || 'Cleared resource assignments',
      ),
    );
  };

  const handleProcessCancellation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailBooking) return;
    if (!cancelReason.trim()) return notify('Enter a cancellation reason', 'error');
    const fee = round2(numOr(cancelFee));
    const cap = detailBooking.refundable ?? 0;
    const refund = cap > 0 ? round2(numOr(cancelRefundAmt)) : 0;
    if (fee < 0 || refund < 0) return notify('Amounts cannot be negative', 'error');
    if (refund > cap) return notify(`The refund cannot exceed $${cap}`, 'error');
    const ok = await guarded(() =>
      cancelBookingWithDetails(detailBooking.id, {
        requestedBy: cancelRequestedBy,
        reason: cancelReason.trim(),
        cancellationFee: fee,
        refundAmount: refund,
        refundMethod: cancelRefundMethod,
      }),
    );
    if (ok) setCancelReason('');
  };

  const handleDeclineCancellation = async (b: Booking) => {
    const ok = await guarded(() => declineCancellation(b.id));
    if (ok && detailBookingId === b.id) setCancelReason('');
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailBooking || !noticeSubject.trim() || !noticeMessage.trim()) return;
    await guarded(() =>
      sendBookingNotification(detailBooking.id, {
        type: noticeType,
        channel: noticeChannel,
        subject: noticeSubject.trim(),
        message: noticeMessage.trim(),
      }),
    );
  };

  const handleDownloadInvoice = (b: Booking) => exportBookingInvoicePdf(b);
  const handleDownloadConfirmation = (b: Booking) => exportBookingConfirmationPdf(b);

  const canEditBooking = (b: Booking) => b.status === 'Pending' || b.status === 'Confirmed';
  const busy = submitting || saving;
  const detailRaw = detailBooking ? m.bookingById.get(detailBooking.id) : undefined;
  const detailCancel = detailBooking ? pendingCancel(detailBooking) : undefined;
  const detailSchedule = state.tripSchedules.find((s) => s.id === detailBooking?.assignments?.scheduleId);
  const detailRefundable = detailBooking?.refundable ?? 0;

  const cancelRequestCard = (b: Booking, inList: boolean) => {
    const c = pendingCancel(b);
    if (!c) return null;
    return (
      <div
        key={c.id}
        className="px-3.5 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-semibold">
              {inList
                ? joinDots('Cancellation requested', ref(b.id), b.customerName, b.itemName)
                : 'Cancellation request awaiting review'}
            </p>
            <p className="mt-0.5">
              {joinDots(
                `${rawLabel(c.requestedBy || 'admin')} request`,
                c.createdAt ? formatDateTime(c.createdAt) : '',
                c.reason,
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {canWrite && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleDeclineCancellation(b)}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/40 disabled:opacity-40 cursor-pointer"
            >
              Decline
            </button>
          )}
          {(inList || detailTab !== 'cancellation') && (
            <button
              type="button"
              onClick={() => (inList ? openDetailModal(b, 'cancellation') : setDetailTab('cancellation'))}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-rose-700 text-white hover:bg-rose-800 cursor-pointer"
            >
              {canWrite ? 'Approve…' : 'View'}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Booking Management"
        description="Manage homestay and trip reservations, guest rosters, resource assignments, refunds, invoices, and communication."
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search booking ID, invoice, guest, property, or trip..."
        onExportExcel={handleExportExcel}
        onExportCsv={handleExportCsv}
        onExportPdf={handleExportPdf}
        primaryActionLabel="New Booking"
        primaryActionDisabled={!canWrite}
        onPrimaryAction={() => openCreateModal()}
        extraFilters={
          <div className="flex flex-wrap items-center gap-2">
            <FilterTabs
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'ALL', label: 'All', count: state.bookings.length },
                {
                  value: 'Pending',
                  label: 'Pending',
                  count: state.bookings.filter((b) => b.status === 'Pending').length,
                },
                {
                  value: 'Confirmed',
                  label: 'Confirmed',
                  count: state.bookings.filter((b) => b.status === 'Confirmed').length,
                },
                {
                  value: 'Completed',
                  label: 'Completed',
                  count: state.bookings.filter((b) => b.status === 'Completed').length,
                },
                {
                  value: 'Cancelled',
                  label: 'Cancelled',
                  count: state.bookings.filter((b) => b.status === 'Cancelled').length,
                },
              ]}
            />
            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value as 'ALL' | Booking['serviceType'])}
              aria-label="Filter by service type"
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            >
              <option value="ALL">All Services</option>
              <option value="Homestay">Homestay Bookings</option>
              <option value="Trip Package">Trip Bookings</option>
              <option value="Combined">Combined Bookings</option>
            </select>
          </div>
        }
      />
      {pendingCancellations.length > 0 && (
        <div className="space-y-2">
          {pendingCancellations.map((b) => cancelRequestCard(b, true))}
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title={state.bookings.length ? 'No bookings match your criteria' : 'No bookings yet'}
          description={
            state.bookings.length
              ? 'Adjust the search, status, or service filters.'
              : 'Reservations from the website and manually created bookings appear here.'
          }
          actionLabel="New Booking"
          onAction={canWrite ? () => openCreateModal() : undefined}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Booking</th>
                  <th className="py-3 px-4 whitespace-nowrap">Customer & Guest</th>
                  <th className="py-3 px-4 whitespace-nowrap">Service & Assignment</th>
                  <th className="py-3 px-4 whitespace-nowrap">Stay / Travel Dates</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Guests</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Total</th>
                  <th className="py-3 px-4 whitespace-nowrap">Payment</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((b) => {
                  const pendingRefunds = (b.refundRequests ?? []).filter(
                    (r) => r.status === 'Pending' || r.status === 'Approved',
                  ).length;
                  return (
                    <tr
                      key={b.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p title={b.id} className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {ref(b.id)}
                        </p>
                        {invoiceNo(ws, b.id) && (
                          <p className="font-mono text-[11px] text-slate-500">{invoiceNo(ws, b.id)}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {b.customerName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {b.guestInfo?.leadGuestPhone || b.guestInfo?.leadGuestEmail || 'No contact'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-800 dark:text-slate-200 max-w-[240px] truncate">
                          {b.itemName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {b.serviceType}
                          {b.assignments?.guideName ? ` · Guide: ${b.assignments.guideName}` : ''}
                          {b.assignments?.roomCode ? ` · Room: ${b.assignments.roomCode}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        {formatShortDate(b.startDate)} — {formatShortDate(b.endDate)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {b.guests}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <p className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {formatCurrency(b.totalAmount, currency)}
                        </p>
                        {pendingRefunds > 0 && (
                          <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            {pendingRefunds} refund req
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <StatusText status={b.paymentStatus} />
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <StatusText status={b.status} />
                        {pendingCancel(b) && (
                          <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            Cancellation requested
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetailModal(b, 'overview')}
                            title="View booking details & operations"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canWrite && canEditBooking(b) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(b)}
                              title="Edit / modify booking"
                              className="p-1.5 rounded-md text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownloadInvoice(b)}
                            title="Download booking invoice PDF"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          {b.status === 'Pending' && canWrite && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  updateBookingStatus(
                                    b.id,
                                    'Confirmed',
                                    'Booking request confirmed by admin',
                                  )
                                }
                                title="Confirm booking request"
                                className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-40 cursor-pointer"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectTarget(b);
                                  setRejectReason('');
                                }}
                                title="Reject booking request"
                                className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {b.status === 'Confirmed' && canWrite && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                updateBookingStatus(b.id, 'Completed', 'Marked completed after stay/tour')
                              }
                              className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-40 cursor-pointer"
                            >
                              Complete
                            </button>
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

      {/* Create / Edit / Modify Booking Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        maxWidthClass="max-w-2xl"
        title={
          formMode === 'create'
            ? 'Create New Booking'
            : `Edit & Modify Booking ${ref(editingBookingId)}`
        }
        subtitle={
          formMode === 'create'
            ? 'Manually create a homestay, trip, or combined package reservation with initial assignments'
            : 'Update dates, guests, selected services, or contact details (logged in Booking History)'
        }
      >
        <form onSubmit={handleSaveForm} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {formMode === 'create' ? (
              <div>
                <label className={labelClass}>Customer Account</label>
                <select
                  value={customerId}
                  onChange={(e) => {
                    setCustomerId(e.target.value);
                    syncCustomerContact(e.target.value);
                  }}
                  className={inputClass}
                >
                  <option value="">New / walk-in customer</option>
                  {state.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.email})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className={labelClass}>Customer Account</label>
                <input
                  disabled
                  value={
                    state.customers.find((c) => c.id === customerId)?.email ??
                    (customerId ? 'Linked customer account' : 'Walk-in customer (no account)')
                  }
                  className={inputClass}
                />
              </div>
            )}
            <div>
              <label className={labelClass}>Service Type</label>
              <select
                value={serviceType}
                onChange={(e) => {
                  const type = e.target.value as Booking['serviceType'];
                  setServiceType(type);
                  changeService(
                    editing && editing.serviceType === type ? editing.itemId : serviceOptions(type)[0]?.id ?? '',
                    type,
                  );
                }}
                className={inputClass}
              >
                <option value="Trip Package">Trip Package</option>
                <option value="Homestay">Homestay</option>
                <option value="Combined">Combined (Homestay + Trip)</option>
              </select>
            </div>
          </div>

          {!isStay && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
              <div>
                <label className={labelClass}>{serviceType === 'Combined' ? 'Combined Package' : 'Trip Package'}</label>
                <select
                  value={itemId}
                  required={!editing || !!editing.itemId}
                  onChange={(e) => changeService(e.target.value)}
                  className={inputClass}
                >
                  {!itemId && (
                    <option value="">{formServices.length ? 'Choose a package' : 'No packages available'}</option>
                  )}
                  {formServices.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Departure Schedule</label>
                <select
                  value={scheduleId}
                  onChange={(e) => {
                    setScheduleId(e.target.value);
                    const sch = state.tripSchedules.find((s) => s.id === e.target.value);
                    if (sch) {
                      setStartDate(sch.departureDate);
                      setEndDate(scheduleEnd(sch));
                      if (sch.guideId) setGuideId(sch.guideId);
                      if (sch.transportId) setTransportId(sch.transportId);
                    }
                  }}
                  className={inputClass}
                >
                  <option value="">Custom Dates / Unlinked</option>
                  {schedulesForSelectedPackage.map((s) => (
                    <option key={s.id} value={s.id}>
                      {scheduleLabel(s)} ({Math.max(0, s.totalSeats - s.bookedSeats)} seats left)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {(isStay || (serviceType === 'Combined' && formStays.length > 0)) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
              <div>
                <label className={labelClass}>{isStay ? 'Homestay Property' : 'Included Homestay'}</label>
                {isStay ? (
                  <select
                    value={itemId}
                    required={!editing || !!editing.itemId}
                    onChange={(e) => changeService(e.target.value)}
                    className={inputClass}
                  >
                    {!itemId && (
                      <option value="">{formServices.length ? 'Choose a homestay' : 'No homestays available'}</option>
                    )}
                    {formServices.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    disabled
                    value={formStays.map((s) => m.stayById.get(s)?.name ?? s).join(', ')}
                    className={inputClass}
                  />
                )}
              </div>
              <div>
                <label className={labelClass}>Room Selection</label>
                <select
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">No specific room</option>
                  <MissingOption value={roomId} rows={roomsForSelectedHomestay} />
                  {roomsForSelectedHomestay.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.roomCode} · {r.roomType} ({formatCurrency(r.pricePerNight, currency)}/nt)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className={labelClass}>Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => changeStart(e.target.value)}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>End Date</label>
              <input
                type="date"
                value={endDate}
                min={isDay(startDate) ? (isStay ? shiftDay(startDate, 1) : startDate) : undefined}
                onChange={(e) => setEndDate(e.target.value)}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Guests</label>
              <input
                type="number"
                min={1}
                max={guestCap}
                step={1}
                value={guests}
                onChange={(e) => setGuests(e.target.value)}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Total Amount (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                value={totalAmount}
                onChange={(e) => setTotalOverride(e.target.value)}
                required
                className={inputClass}
              />
            </div>
          </div>
          <p className="text-xs text-slate-500 -mt-2">
            {joinDots(
              `Calculated price: ${formatCurrency(calculatedTotal, 'USD')}`,
              !editing && couponCode.trim() ? 'Total is before the coupon discount' : '',
              currency !== 'USD' ? `Shown as ${formatCurrency(parsedTotal, currency)}` : '',
              editing && existingDiscount > 0
                ? `After ${formatCurrency(existingDiscount, 'USD')} discount${editing.couponCode ? ` (${editing.couponCode})` : ''}`
                : '',
              !isStay && datesValid && savedEnd !== endDate ? `Same-day trips are saved ending ${formatShortDate(savedEnd)}` : '',
            )}
            {serviceOf(itemId) && parsedTotal !== calculatedTotal && (
              <button
                type="button"
                onClick={() => setTotalOverride(autoTotal === calculatedTotal ? null : String(calculatedTotal))}
                className="ml-2 font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
              >
                Use calculated price
              </button>
            )}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Assigned Guide</label>
              <select
                value={guideId}
                onChange={(e) => setGuideId(e.target.value)}
                className={inputClass}
              >
                <option value="">Unassigned</option>
                <MissingOption value={guideId} rows={state.tourGuides} />
                {state.tourGuides.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.fullName} ({g.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Assigned Vehicle</label>
              <select
                value={transportId}
                onChange={(e) => setTransportId(e.target.value)}
                className={inputClass}
              >
                <option value="">Unassigned</option>
                <MissingOption value={transportId} rows={state.transportation} />
                {state.transportation.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.vehicleName} ({t.capacity} seats)
                  </option>
                ))}
              </select>
            </div>
            {formMode === 'create' && (
              <div>
                <label className={labelClass}>Booking Status</label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as Booking['status'])}
                  className={inputClass}
                >
                  <option value="Pending">Pending</option>
                  <option value="Confirmed">Confirmed</option>
                </select>
              </div>
            )}
            {formMode === 'create' && ws.can('finance') && (
              <div>
                <label className={labelClass}>Payment Status</label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as Booking['paymentStatus'])}
                  className={inputClass}
                >
                  <option value="Pending">Pending</option>
                  <option value="Paid">{MANUAL_PAYMENTS ? 'Paid (records a cash payment)' : 'Paid (records a Stripe payment)'}</option>
                </select>
              </div>
            )}
            {formMode === 'edit' && (
              <div>
                <label className={labelClass}>Payment Status</label>
                <p className="py-2 text-xs text-slate-500">
                  <StatusText status={editing?.paymentStatus ?? paymentStatus} /> ·{' '}
                  {formatCurrency(editing?.paidAmount ?? 0, currency)} paid. Managed in Payment & Finance.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Lead Guest Name</label>
              <input
                value={leadGuestName}
                onChange={(e) => setLeadGuestName(e.target.value)}
                required
                maxLength={120}
                placeholder="Primary guest full name"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Lead Guest Email</label>
              <input
                type="email"
                value={leadGuestEmail}
                onChange={(e) => setLeadGuestEmail(e.target.value)}
                required
                placeholder="guest@example.com"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Lead Guest Phone</label>
              <input
                value={leadGuestPhone}
                onChange={(e) => setLeadGuestPhone(e.target.value)}
                type="tel"
                maxLength={40}
                placeholder="+84 ..."
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Special Requests</label>
              <input
                value={notes}
                maxLength={2000}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional dietary, late check-in, or transfer notes"
                className={inputClass}
              />
            </div>
            {formMode === 'create' && (
              <div>
                <label className={labelClass}>Promo / Coupon Code (Auto-Validated)</label>
                <input
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="e.g., WELCOME10"
                  className={`${inputClass} font-mono uppercase`}
                />
                {couponCode.trim() && !checkoutCouponValidation && (
                  <p className="mt-1 text-xs text-slate-500">
                    {couponKey ? 'Checking coupon…' : 'Choose a service and valid dates to check this coupon.'}
                  </p>
                )}
                {checkoutCouponValidation && (
                  <p
                    className={`mt-1 text-xs font-medium tabular-nums ${
                      checkoutCouponValidation.valid
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {checkoutCouponValidation.valid
                      ? `Valid (${checkoutCouponValidation.promotion?.code ?? couponCode.trim()}): -${formatCurrency(checkoutCouponValidation.discountAmount, currency)} · Payable ${formatCurrency(Math.max(0, parsedTotal - checkoutCouponValidation.discountAmount), currency)}`
                      : checkoutCouponValidation.reason}
                  </p>
                )}
              </div>
            )}
          </div>

          {formMode === 'edit' && (
            <div>
              <label className={labelClass}>Modification Reason (recorded in History)</label>
              <input
                value={modificationReason}
                onChange={(e) => setModificationReason(e.target.value)}
                placeholder="e.g., Customer requested extra night and room upgrade"
                className={inputClass}
              />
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
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
            >
              {formMode === 'create' ? 'Create Booking' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Comprehensive Booking Details & Operations Modal */}
      <Modal
        open={Boolean(detailBooking)}
        onClose={() => setDetailBookingId(null)}
        maxWidthClass="max-w-4xl"
        title={
          detailBooking
            ? joinDots(`Reservation ${ref(detailBooking.id)}`, invoiceNo(ws, detailBooking.id))
            : ''
        }
        subtitle={
          detailBooking
            ? `${detailBooking.customerName} · ${detailBooking.serviceType} · ${detailBooking.itemName}`
            : ''
        }
      >
        {detailBooking && (
          <div className="space-y-5">
            {cancelRequestCard(detailBooking, false)}

            {/* Modal Sub-Navigation Tabs */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
              {(
                [
                  { id: 'overview', label: 'Overview & Edit', icon: FileCheck },
                  {
                    id: 'guests',
                    label: `Guests (${detailBooking.guestInfo?.participants.length ?? 0})`,
                    icon: Users,
                  },
                  { id: 'assignment', label: 'Assignment', icon: UserPlus },
                  {
                    id: 'cancellation',
                    label: `Cancel & Refunds (${detailBooking.refundRequests?.length ?? 0})`,
                    icon: RotateCcw,
                  },
                  { id: 'invoice', label: 'Invoice & Notices', icon: Mail },
                  {
                    id: 'history',
                    label: `History (${detailBooking.history?.length ?? 0})`,
                    icon: History,
                  },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = detailTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDetailTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* TAB 1: Overview & Edit / Confirmation / Modification */}
            {detailTab === 'overview' && (
              <div className="space-y-5 text-sm">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="text-xs text-slate-500">Booking / Invoice ID</span>
                    <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5 break-all">
                      {detailRaw?.ref || detailBooking.id} / {invoiceNo(ws, detailBooking.id) || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Service & Item</span>
                    <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                      {detailBooking.itemName}
                    </p>
                    <p className="text-xs text-slate-500">{detailBooking.serviceType}</p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Travel / Stay Dates</span>
                    <p className="font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
                      {detailBooking.startDate} to {detailBooking.endDate}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Guests & Total</span>
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                      {detailBooking.guests} pax ·{' '}
                      {formatCurrency(detailBooking.totalAmount, currency)}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Paid {formatCurrency(detailBooking.paidAmount ?? 0, currency)} · Due{' '}
                      {formatCurrency(num(detailRaw?.balance), currency)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="text-xs text-slate-500">Booking & Payment Status</span>
                    <div className="mt-1 flex items-center gap-2 text-xs">
                      <StatusText status={detailBooking.status} />
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <StatusText status={detailBooking.paymentStatus} />
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-500">
                        Booked {formatShortDate(detailBooking.createdAt)}
                      </span>
                    </div>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Assigned Operations</span>
                    <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                      {joinDots(
                        detailBooking.assignments?.homestayName
                          ? `Homestay: ${detailBooking.assignments.homestayName}${
                              detailBooking.assignments.roomCode
                                ? ` (${detailBooking.assignments.roomCode})`
                                : ''
                            }`
                          : detailBooking.assignments?.roomCode
                            ? `Room: ${detailBooking.assignments.roomCode}`
                            : null,
                        detailSchedule ? `Departure: ${scheduleLabel(detailSchedule)}` : null,
                        detailBooking.assignments?.guideName
                          ? `Guide: ${detailBooking.assignments.guideName}`
                          : null,
                        detailBooking.assignments?.transportName
                          ? `Vehicle: ${detailBooking.assignments.transportName}`
                          : null,
                      ) || 'No property, room, guide, or vehicle assigned yet'}
                    </p>
                  </div>
                </div>

                {detailBooking.notes && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                    <span className="text-xs font-medium text-slate-500">Special Requests</span>
                    <p className="mt-1 text-slate-700 dark:text-slate-300 whitespace-pre-line">{detailBooking.notes}</p>
                  </div>
                )}

                {/* Action Bar: Confirm / Reject / Complete / Modify */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {detailBooking.status === 'Pending' && canWrite && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            updateBookingStatus(
                              detailBooking.id,
                              'Confirmed',
                              'Booking request confirmed by admin',
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 whitespace-nowrap disabled:opacity-40 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Confirm Booking</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTarget(detailBooking);
                            setRejectReason('');
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Reject Request</span>
                        </button>
                      </>
                    )}
                    {detailBooking.status === 'Confirmed' && canWrite && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          updateBookingStatus(
                            detailBooking.id,
                            'Completed',
                            'Stay / trip completed and closed',
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap disabled:opacity-40 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark Completed</span>
                      </button>
                    )}
                    {!canEditBooking(detailBooking) && canWrite && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateBookingStatus(detailBooking.id, 'Pending', 'Booking reopened by admin')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-40 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reopen</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDetailBookingId(null);
                        ws.openLegacy(detailBooking.id);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>Deposit, Chat & Share</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canWrite && canEditBooking(detailBooking) ? (
                      <button
                        type="button"
                        onClick={() => {
                          setDetailBookingId(null);
                          openEditModal(detailBooking);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit / Modify Dates & Services</span>
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500">
                        {canWrite ? `Editing locked (${detailBooking.status} booking)` : 'View-only access'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Guest Information & Participants */}
            {detailTab === 'guests' && (
              <div className="space-y-5 text-sm">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Lead Guest Contact Details
                    </h3>
                    {canWrite && !editingGuestContact && (
                      <button
                        type="button"
                        onClick={() => {
                          setContactName(detailBooking.guestInfo?.leadGuestName ?? detailBooking.customerName);
                          setContactEmail(detailBooking.guestInfo?.leadGuestEmail ?? '');
                          setContactPhone(detailBooking.guestInfo?.leadGuestPhone ?? '');
                          setContactNationality(detailBooking.guestInfo?.nationality ?? '');
                          setEditingGuestContact(true);
                        }}
                        className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        Edit Contact
                      </button>
                    )}
                  </div>

                  {editingGuestContact ? (
                    <form onSubmit={handleSaveGuestContact} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>Lead Guest Name</label>
                        <input
                          value={contactName}
                          onChange={(e) => setContactName(e.target.value)}
                          required
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Email</label>
                        <input
                          type="email"
                          value={contactEmail}
                          onChange={(e) => setContactEmail(e.target.value)}
                          required
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Phone</label>
                        <input
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Nationality</label>
                        <input
                          value={contactNationality}
                          onChange={(e) => setContactNationality(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-2 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingGuestContact(false)}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
                        >
                          Save Guest Contact
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <span className="text-slate-500">Name</span>
                        <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                          {detailBooking.guestInfo?.leadGuestName || detailBooking.customerName}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">Email</span>
                        <p className="text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                          {detailBooking.guestInfo?.leadGuestEmail || '—'}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">Phone</span>
                        <p className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">
                          {detailBooking.guestInfo?.leadGuestPhone || '—'}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">Nationality</span>
                        <p className="text-slate-800 dark:text-slate-200 mt-0.5">
                          {detailBooking.guestInfo?.nationality || '—'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Participant Roster */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Participant Roster ({detailBooking.guestInfo?.participants.length ?? 0} of{' '}
                    {detailBooking.guests} guests)
                  </h3>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                          <th className="py-2.5 px-3">Participant Name</th>
                          <th className="py-2.5 px-3">Age Group</th>
                          <th className="py-2.5 px-3">ID / Passport</th>
                          <th className="py-2.5 px-3">Special Request</th>
                          <th className="py-2.5 px-3 text-right">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(detailBooking.guestInfo?.participants ?? []).length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-4 px-3 text-center text-slate-500">
                              No individual participants added yet.
                            </td>
                          </tr>
                        ) : (
                          (detailBooking.guestInfo?.participants ?? []).map((p) => (
                            <tr key={p.id}>
                              <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                                {p.fullName || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                                {p.ageGroup}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                                {p.idNumber || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                                {p.specialRequest || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                {canWrite && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleRemoveParticipant(p.id)}
                                    className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                                    title="Remove participant"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {canWrite && (
                    <form
                      onSubmit={handleAddParticipant}
                      className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-1"
                    >
                      <input
                        value={pName}
                        onChange={(e) => setPName(e.target.value)}
                        placeholder="Participant full name"
                        required
                        className={`${inputClass} sm:col-span-2`}
                      />
                      <select
                        value={pAgeGroup}
                        onChange={(e) => setPAgeGroup(e.target.value as 'Adult' | 'Child')}
                        className={inputClass}
                      >
                        <option value="Adult">Adult</option>
                        <option value="Child">Child</option>
                      </select>
                      <input
                        value={pIdNumber}
                        onChange={(e) => setPIdNumber(e.target.value)}
                        placeholder="Passport / ID (optional)"
                        className={inputClass}
                      />
                      <div className="flex gap-2">
                        <input
                          value={pRequest}
                          onChange={(e) => setPRequest(e.target.value)}
                          placeholder="Request"
                          className={inputClass}
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          title="Add participant"
                          className="px-3 py-2 rounded-lg bg-teal-700 text-white hover:bg-teal-800 shrink-0 disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: Booking Assignment (Property, Room, Package/Schedule, Guide, Vehicle) */}
            {detailTab === 'assignment' && (
              <form onSubmit={handleSaveAssignments} className="space-y-4 text-sm">
                <p className="text-xs text-slate-500">
                  Each booking covers one service. Use Edit / Modify to change the homestay or package.
                </p>
                {(staysOf(detailBooking.itemId).length > 0 || assignRoomId) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelClass}>Homestay Property</label>
                      <input
                        value={
                          staysOf(detailBooking.itemId)
                            .map((s) => m.stayById.get(s)?.name ?? s)
                            .join(', ') || '—'
                        }
                        disabled
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Assigned Room</label>
                      <select
                        value={assignRoomId}
                        onChange={(e) => setAssignRoomId(e.target.value)}
                        disabled={!canWrite}
                        className={inputClass}
                      >
                        <option value="">No Room Assigned</option>
                        <MissingOption value={assignRoomId} rows={roomsForAssign} />
                        {roomsForAssign.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.roomCode} · {r.roomType} ({r.status})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {detailBooking.serviceType !== 'Homestay' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelClass}>
                        {detailBooking.serviceType === 'Combined' ? 'Combined Package' : 'Trip Package'}
                      </label>
                      <input value={detailBooking.itemName || '—'} disabled className={inputClass} />
                    </div>
                    <div>
                      <label className={labelClass}>Linked Trip Schedule</label>
                      <select
                        value={assignScheduleId}
                        onChange={(e) => {
                          setAssignScheduleId(e.target.value);
                          const sch = state.tripSchedules.find((s) => s.id === e.target.value);
                          if (sch) {
                            if (!assignGuideId) setAssignGuideId(sch.guideId);
                            if (!assignTransportId) setAssignTransportId(sch.transportId);
                          }
                        }}
                        disabled={!canWrite}
                        className={inputClass}
                      >
                        <option value="">No Schedule Linked</option>
                        {schedulesForAssign.map((s) => (
                          <option key={s.id} value={s.id}>
                            {scheduleLabel(s)} ({s.status} · {Math.max(0, s.totalSeats - s.bookedSeats)} seats left)
                          </option>
                        ))}
                      </select>
                      {movedSchedule && (
                        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                          Saving moves this booking to {formatShortDate(movedSchedule.departureDate)} –{' '}
                          {formatShortDate(scheduleEnd(movedSchedule))}.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Assigned Tour Guide</label>
                    <select
                      value={assignGuideId}
                      onChange={(e) => setAssignGuideId(e.target.value)}
                      disabled={!canWrite}
                      className={inputClass}
                    >
                      <option value="">Unassigned</option>
                      <MissingOption value={assignGuideId} rows={state.tourGuides} />
                      {state.tourGuides.map((g) => (
                        <option key={g.id} value={g.id}>
                          {joinDots(g.fullName, g.regionSpecialty)} ({g.status})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Assigned Transportation Vehicle</label>
                    <select
                      value={assignTransportId}
                      onChange={(e) => setAssignTransportId(e.target.value)}
                      disabled={!canWrite}
                      className={inputClass}
                    >
                      <option value="">Unassigned</option>
                      <MissingOption value={assignTransportId} rows={state.transportation} />
                      {state.transportation.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.vehicleName} ({joinDots(t.plateNumber, `${t.capacity} seats`, t.status)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {canWrite && (
                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
                    >
                      Save Resource Assignments
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* TAB 4: Cancellation & Refund Requests */}
            {detailTab === 'cancellation' && (
              <div className="space-y-5 text-sm">
                {/* Cancellation Section */}
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Booking Cancellation
                  </h3>
                  {detailBooking.status === 'Cancelled' ? (
                    <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                      <p>
                        Status: <StatusText status="Cancelled" />
                        {detailBooking.cancellation?.cancelledAt &&
                          ` on ${formatDateTime(detailBooking.cancellation.cancelledAt)}`}
                      </p>
                      {detailBooking.cancellation?.status === 'Cancelled' &&
                        m.cancellations.some((c) => c.bookingId === detailBooking.id) && (
                          <>
                            <p>
                              Requested By: <strong>{detailBooking.cancellation.requestedBy}</strong> ·
                              Fee:{' '}
                              <span className="font-mono">
                                {formatCurrency(detailBooking.cancellation.cancellationFee, currency)}
                              </span>
                            </p>
                            <p>Reason: {detailBooking.cancellation.reason || '—'}</p>
                            {detailBooking.cancellation.cancelledBy && (
                              <p>Recorded by {detailBooking.cancellation.cancelledBy}</p>
                            )}
                          </>
                        )}
                    </div>
                  ) : canWrite && (canEditBooking(detailBooking) || detailCancel) ? (
                    <form onSubmit={handleProcessCancellation} className="space-y-3">
                      {detailBooking.cancellation?.status === 'Rejected' && !detailCancel && (
                        <p className="text-xs text-slate-500">
                          An earlier cancellation request was declined
                          {detailBooking.cancellation.reason ? `: ${detailBooking.cancellation.reason}` : '.'}
                        </p>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div>
                          <label className={labelClass}>Requested By</label>
                          <select
                            value={cancelRequestedBy}
                            onChange={(e) =>
                              setCancelRequestedBy(e.target.value as 'Customer' | 'Admin')
                            }
                            className={inputClass}
                          >
                            <option value="Customer">Customer Request</option>
                            <option value="Admin">Admin / Operator</option>
                          </select>
                        </div>
                        <div>
                          <label className={labelClass}>Cancellation Fee (USD)</label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={cancelFee}
                            onChange={(e) => {
                              setCancelFee(e.target.value);
                              setCancelRefundAmt(
                                String(Math.max(0, round2(detailRefundable - Math.max(0, numOr(e.target.value))))),
                              );
                            }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Refund Amount (USD)</label>
                          <input
                            type="number"
                            min={0}
                            max={detailRefundable}
                            step="any"
                            disabled={detailRefundable <= 0}
                            value={detailRefundable > 0 ? cancelRefundAmt : '0'}
                            onChange={(e) => setCancelRefundAmt(e.target.value)}
                            className={inputClass}
                          />
                          <p className="mt-1 text-[11px] text-slate-500">
                            Up to {formatCurrency(detailRefundable, 'USD')}
                          </p>
                        </div>
                        <div>
                          <label className={labelClass}>Refund Method</label>
                          <select
                            value={cancelRefundMethod}
                            onChange={(e) =>
                              setCancelRefundMethod(e.target.value as PaymentTransaction['method'])
                            }
                            disabled={detailRefundable <= 0}
                            className={inputClass}
                          >
                            <MethodOptions current={cancelRefundMethod} />
                          </select>
                        </div>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Reason for cancellation (required)"
                          required
                          className={inputClass}
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-4 py-2 text-xs font-medium rounded-lg bg-rose-700 text-white hover:bg-rose-800 whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
                        >
                          {detailCancel ? 'Approve Cancellation' : 'Process Cancellation'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Current status is {detailBooking.status}.
                    </p>
                  )}
                </div>

                {/* Refund Requests Section */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Refund Requests ({detailBooking.refundRequests?.length ?? 0})
                  </h3>
                  <StripeRefundNote bookingId={detailBooking.id} />

                  {(detailBooking.refundRequests ?? []).length > 0 && (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                      {(detailBooking.refundRequests ?? []).map((r) => (
                        <div
                          key={r.id}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
                        >
                          <div className="space-y-0.5">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              <span className="font-mono" title={r.id}>{shortId(r.id)}</span> ·{' '}
                              <span className="font-mono font-semibold">
                                {formatCurrency(r.amount, currency)}
                              </span>{' '}
                              via {r.method} · <StatusText status={r.status} />
                            </p>
                            <p className="text-slate-600 dark:text-slate-300">{r.reason}</p>
                            <p className="text-slate-400">
                              Requested by {r.requestedBy} · {formatDateTime(r.requestedAt)}
                              {r.processedAt ? ` · Refunded ${formatShortDate(r.processedAt)}` : ''}
                              {r.adminNote ? ` · Note: ${r.adminNote}` : ''}
                            </p>
                          </div>
                          {ws.can('finance') && <RefundActions bookingId={detailBooking.id} request={r} />}
                        </div>
                      ))}
                    </div>
                  )}

                  {refundRequest.allowed &&
                    (detailRefundable > 0 ? (
                      <RefundForm
                        key={detailBooking.id}
                        fixed
                        bookings={[detailBooking]}
                        currency={currency}
                        onDone={(left) => setCancelRefundAmt(String(Math.min(left, numOr(cancelRefundAmt))))}
                      />
                    ) : (
                      <p className="text-xs text-slate-500">
                        {(detailBooking.paidAmount ?? 0) > 0
                          ? 'All payments on this booking are refunded or covered by open requests.'
                          : 'No payments have been received for this booking, so there is nothing to refund.'}
                      </p>
                    ))}
                </div>
              </div>
            )}

            {/* TAB 5: Booking Invoice & Notifications */}
            {detailTab === 'invoice' && (
              <div className="space-y-5 text-sm">
                {/* Invoice & Confirmation Generator */}
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Invoice & Reservation Confirmation Documents
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {joinDots(
                          invoiceNo(ws, detailBooking.id)
                            ? `Invoice ${invoiceNo(ws, detailBooking.id)}`
                            : 'Invoice not issued yet',
                          invoiceTotals(ws, detailBooking).note,
                          state.settings.taxRatePct > 0
                            ? `${state.settings.taxRatePct}% ${state.settings.taxName || 'tax'} included in prices`
                            : '',
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadInvoice(detailBooking)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Download Invoice PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadConfirmation(detailBooking)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                      >
                        <FileCheck className="w-3.5 h-3.5" />
                        <span>Download Confirmation PDF</span>
                      </button>
                    </div>
                  </div>

                  {(() => {
                    const { rate: taxPct, subtotal, tax, total } = invoiceTotals(ws, detailBooking);
                    return (
                      <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                        <div>
                          <span className="text-slate-500">Subtotal</span>
                          <p className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatCurrency(subtotal, currency)}
                          </p>
                        </div>
                        <div>
                          <span className="text-slate-500">{state.settings.taxName || 'Tax'} ({taxPct}%)</span>
                          <p className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatCurrency(tax, currency)}
                          </p>
                        </div>
                        <div>
                          <span className="text-slate-500">Invoice Total</span>
                          <p className="font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                            {formatCurrency(total, currency)}
                          </p>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Send Booking Notification */}
                <form
                  onSubmit={handleSendNotification}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Send Booking Notification
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {(['Confirmation', 'Reminder', 'Cancellation', 'Modification'] as const).map(
                        (tpl) => (
                          <button
                            key={tpl}
                            type="button"
                            onClick={() => applyNoticeTemplate(detailBooking, tpl)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                              noticeType === tpl
                                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {tpl}
                          </button>
                        ),
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className={labelClass}>Channel</label>
                      <select
                        value={noticeChannel}
                        onChange={(e) =>
                          setNoticeChannel(e.target.value as BookingNotificationEntry['channel'])
                        }
                        className={inputClass}
                      >
                        <option value="Email">Email</option>
                        <option value="In-App Notice">In-App Notice</option>
                      </select>
                      {noticeChannel === 'In-App Notice' && !detailBooking.customerId && (
                        <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                          This guest has no website account.
                        </p>
                      )}
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Subject</label>
                      <input
                        value={noticeSubject}
                        onChange={(e) => setNoticeSubject(e.target.value)}
                        required
                        maxLength={200}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={labelClass}>Message</label>
                    <textarea
                      rows={6}
                      maxLength={1900}
                      value={noticeMessage}
                      onChange={(e) => setNoticeMessage(e.target.value)}
                      required
                      className={inputClass}
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={!canWrite || busy}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send {noticeType} Message</span>
                    </button>
                  </div>
                </form>

                {/* Sent Notifications Log */}
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Sent Messages ({detailBooking.notificationsLog?.length ?? 0})
                  </h4>
                  {(detailBooking.notificationsLog ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500">No booking messages sent yet.</p>
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                      {(detailBooking.notificationsLog ?? []).map((n) => (
                        <div key={n.id} className="p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              [{m.messages.find((x) => x.id === n.id)?.kind === 'payment' ? 'Payment' : n.type} · {n.channel}] {n.subject}
                            </span>
                            <span className="text-slate-400 tabular-nums shrink-0">
                              {formatDateTime(n.sentAt)}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300 whitespace-pre-line">{n.message}</p>
                          <p className="text-slate-400">
                            {joinDots(n.recipient && `To: ${n.recipient}`, n.sentBy && `Sent by ${n.sentBy}`)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 6: Booking History */}
            {detailTab === 'history' && (
              <div className="space-y-3 text-xs">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Booking Audit History ({detailBooking.history?.length ?? 0} events)
                </h3>
                {(detailBooking.history ?? []).length === 0 ? (
                  <p className="text-slate-500">No history events recorded.</p>
                ) : (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {(detailBooking.history ?? []).map((h, i) => (
                      <div key={`${h.id}-${i}`} className="p-3.5 flex items-start justify-between gap-4">
                        <div className="space-y-0.5">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {h.action}
                          </p>
                          <p className="text-slate-600 dark:text-slate-300">{h.details}</p>
                        </div>
                        <div className="text-right shrink-0 text-slate-400 tabular-nums">
                          <p>{formatDateTime(h.timestamp)}</p>
                          <p>{h.actor}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Reject Booking Request Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={rejectTarget ? `Reject Booking ${ref(rejectTarget.id)}` : 'Reject Booking'}
        subtitle="Provide a clear reason recorded in booking history"
      >
        <form onSubmit={handleConfirmReject} className="space-y-4">
          <div>
            <label className={labelClass}>Rejection Reason</label>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g., Selected dates fully booked or payment verification expired"
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRejectTarget(null)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-40 cursor-pointer"
            >
              Reject Request
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

type FinanceTab =
  | 'transactions'
  | 'refunds'
  | 'invoices'
  | 'payouts'
  | 'expenses'
  | 'reconciliation'
  | 'settings';

type PayoutCategory = 'Host' | 'Tour Operator' | 'Guide' | 'Driver';
type PayoutCategoryFilter = 'ALL' | PayoutCategory;

const FINANCE_TABS: FinanceTab[] = ['transactions', 'refunds', 'invoices', 'payouts', 'expenses', 'reconciliation', 'settings'];

const EXPENSE_CATEGORIES: OperationalExpense['category'][] = [
  'Marketing',
  'Office & Admin',
  'Vehicle Fuel & Tolls',
  'Property Maintenance',
  'Software & Hosting',
  'Guide Fees',
  'Other',
];

const ADJUSTMENT_TYPES: FinancialAdjustment['type'][] = [
  'Credit',
  'Debit',
  'Fee Waiver',
  'Tax Correction',
  'Write-off',
];

export function PaymentFinanceView() {
  const {
    ws,
    state,
    saving,
    notify,
    hasPermission,
    decideAdjustment,
    updatePaymentStatus,
    recordPaymentInstallment,
    verifyBankTransfer,
    reconcilePayment,
    updatePaymentGateway,
    addPartnerPayout,
    updatePartnerPayoutStatus,
    recordGuidePayout,
    updateGuidePayoutStatus,
    addOperationalExpense,
    updateExpenseStatus,
    addFinancialAdjustment,
    updateSettings,
  } = useAdminStore();

  const { m } = ws;
  const currency = state.settings.currency;
  const canFinance = hasPermission('finance');
  const canSettings = ws.owner;
  const methods = enabledMethods(ws);
  const ref = (id?: string) => bookingRef(ws, id);
  const taxName = state.settings.taxName || 'Tax';
  const hostPct = state.settings.homestayCommissionPct ?? state.settings.platformCommissionPct;
  const tripPct = state.settings.tripCommissionPct ?? state.settings.platformCommissionPct;

  const [activeTab, setActiveTab] = useState<FinanceTab>(() => {
    const t = ws.nav.module === 'finance' ? ws.nav.tab ?? '' : '';
    if (t === 'adjustments') return 'refunds';
    return t !== 'invoices' && FINANCE_TABS.includes(t as FinanceTab) ? (t as FinanceTab) : 'transactions';
  });
  const [search, setSearch] = useState(ws.nav.module === 'finance' && !ws.nav.tab ? ws.nav.q ?? '' : '');
  const [submitting, setSubmitting] = useState(false);
  const busy = submitting || saving;
  const guarded = async (fn: () => Promise<boolean>) => {
    if (submitting) return false;
    setSubmitting(true);
    try {
      return await fn();
    } finally {
      setSubmitting(false);
    }
  };
  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentTransaction['status']>('ALL');
  const [methodFilter, setMethodFilter] = useState<'ALL' | PaymentTransaction['method']>('ALL');
  const [payoutCategoryFilter, setPayoutCategoryFilter] = useState<PayoutCategoryFilter>('ALL');

  // Modals
  const [detailPaymentId, setDetailPaymentId] = useState<string | null>(null);
  const detailPayment = state.payments.find((p) => p.id === detailPaymentId) ?? null;
  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [verifyTarget, setVerifyTarget] = useState<PaymentTransaction | null>(null);
  const [verifyRef, setVerifyRef] = useState('');

  const [installmentTarget, setInstallmentTarget] = useState<PaymentTransaction | null>(null);
  const [installmentAmount, setInstallmentAmount] = useState('');
  const [installmentMethod, setInstallmentMethod] =
    useState<PaymentTransaction['method']>(METHOD.to(DEFAULT_METHOD));
  const [installmentRef, setInstallmentRef] = useState('');

  const [reconcileTarget, setReconcileTarget] = useState<PaymentTransaction | null>(null);
  const [reconcileAmount, setReconcileAmount] = useState('');
  const [reconcileBatchRef, setReconcileBatchRef] = useState('');

  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [payoutCategory, setPayoutCategory] = useState<PayoutCategory>('Host');
  const [payoutRecipientId, setPayoutRecipientId] = useState('');
  const [payoutRecipientName, setPayoutRecipientName] = useState('');
  const [payoutRefItem, setPayoutRefItem] = useState('');
  const [payoutGross, setPayoutGross] = useState('');
  const [payoutCommPct, setPayoutCommPct] = useState('0');
  const [payoutMethod, setPayoutMethod] = useState<PaymentTransaction['method']>(METHOD.to(DEFAULT_METHOD));
  const [payoutDate, setPayoutDate] = useState(() => dayFromNow());
  const [payoutNotes, setPayoutNotes] = useState('');

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseCategory, setExpenseCategory] =
    useState<OperationalExpense['category']>('Office & Admin');
  const [expenseVendor, setExpenseVendor] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(() => dayFromNow());
  const [expenseMethod, setExpenseMethod] =
    useState<PaymentTransaction['method']>(METHOD.to(DEFAULT_METHOD));
  const [expenseRef, setExpenseRef] = useState('');
  const [expenseNotes, setExpenseNotes] = useState('');

  const [adjustmentModalOpen, setAdjustmentModalOpen] = useState(false);
  const [adjType, setAdjType] = useState<FinancialAdjustment['type']>('Credit');
  const [adjBookingId, setAdjBookingId] = useState('');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');

  // Financial Settings local draft synced on save
  const [commissionHomestay, setCommissionHomestay] = useState(String(hostPct));
  const [commissionTrip, setCommissionTrip] = useState(String(tripPct));
  const [taxRateDraft, setTaxRateDraft] = useState(String(state.settings.taxRatePct));
  const [taxNameDraft, setTaxNameDraft] = useState(state.settings.taxName ?? '');
  const [taxIdDraft, setTaxIdDraft] = useState(state.settings.taxIdNumber ?? '');
  const [currencyDraft, setCurrencyDraft] = useState<Cur>(state.settings.currency);
  const [allowPartialDraft, setAllowPartialDraft] = useState(
    state.settings.allowPartialPayments ?? true,
  );
  const [defaultDepositDraft, setDefaultDepositDraft] = useState(
    String(state.settings.depositAmount ?? 0),
  );
  const [bankAccountDraft, setBankAccountDraft] = useState(
    state.settings.bankSettlementAccount ?? '',
  );

  // Unified Payout rows (Host, Tour Operator, Driver from partnerPayouts + Guide from tourGuides)
  const unifiedPayouts = useMemo(() => {
    const partnerRows = state.partnerPayouts.map((p) => ({
      id: p.id,
      kind: 'partner' as const,
      category: p.category as 'Host' | 'Tour Operator' | 'Driver',
      recipientId: p.recipientId,
      recipientName: p.recipientName,
      referenceItem: p.referenceItem,
      grossAmount: p.grossAmount,
      commissionPct: p.commissionPct,
      payoutAmount: p.payoutAmount,
      method: p.method,
      payoutDate: p.payoutDate,
      status: p.status,
      notes: p.notes,
    }));

    const guideRows = state.tourGuides.flatMap((g) =>
      (g.payouts ?? []).map((gp) => ({
        id: gp.id,
        kind: 'guide' as const,
        guideId: g.id,
        category: 'Guide' as const,
        recipientId: g.id,
        recipientName: g.fullName,
        referenceItem: joinDots(
          gp.tripTitle,
          state.tripSchedules.find((s) => s.id === gp.scheduleId)?.departureDate,
        ),
        grossAmount: gp.amount,
        commissionPct: 0,
        payoutAmount: gp.amount,
        method: gp.method,
        payoutDate: gp.payoutDate,
        status: gp.status,
        notes: gp.notes,
      })),
    );

    return [...partnerRows, ...guideRows].sort((a, b) => b.payoutDate.localeCompare(a.payoutDate));
  }, [state.partnerPayouts, state.tourGuides, state.tripSchedules]);

  // Unified Refund requests from Bookings
  const unifiedRefunds = useMemo(() => {
    const rows: {
      bookingId: string;
      customerName: string;
      serviceName: string;
      request: BookingRefundRequest;
    }[] = [];
    for (const b of state.bookings) {
      for (const req of b.refundRequests ?? []) {
        rows.push({
          bookingId: b.id,
          customerName: b.customerName,
          serviceName: b.itemName,
          request: req,
        });
      }
    }
    return rows.sort((a, b) => b.request.requestedAt.localeCompare(a.request.requestedAt));
  }, [state.bookings]);

  const q = search.trim().toLowerCase();
  const matches = (...vals: (string | undefined)[]) =>
    !q || vals.some((v) => String(v ?? '').toLowerCase().includes(q));
  const filteredRefunds = unifiedRefunds.filter((r) =>
    matches(r.bookingId, ref(r.bookingId), r.customerName, r.serviceName, r.request.id, r.request.reason),
  );
  const filteredAdjustments = state.financialAdjustments.filter((a) =>
    matches(a.id, a.bookingId, ref(a.bookingId), m.bookingById.get(a.bookingId ?? '')?.name, a.type, a.reason),
  );

  const searchedPayments = state.payments.filter((p) =>
    matches(
      p.id,
      p.bookingId,
      ref(p.bookingId),
      p.customerName,
      m.bookingById.get(p.id)?.service,
      p.method,
      p.bankReference,
      p.gatewayName,
      p.settlementBatchRef,
    ),
  );
  const filteredPayments = searchedPayments.filter(
    (p) =>
      (statusFilter === 'ALL' || p.status === statusFilter) &&
      (methodFilter === 'ALL' || p.method === methodFilter),
  );
  const reconcilable = (p: PaymentTransaction) =>
    (p.paidAmount ?? 0) > 0 || p.gatewayReportedAmount !== undefined;
  const reconRows = state.payments.filter(reconcilable);
  const filteredRecon = searchedPayments.filter(reconcilable);

  const ledgerOf = (id: string) => m.payments.filter((x) => x.bookingId === id || x.id === id);
  const pendingOf = (id: string) => ledgerOf(id).filter((x) => x.status === 'pending' && x.source === 'manual');

  const filteredPayouts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedPayouts.filter((row) => {
      if (payoutCategoryFilter !== 'ALL' && row.category !== payoutCategoryFilter) return false;
      if (!q) return true;
      return (
        row.id.toLowerCase().includes(q) ||
        shortId(row.id).toLowerCase().includes(q) ||
        row.recipientName.toLowerCase().includes(q) ||
        row.referenceItem.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q)
      );
    });
  }, [unifiedPayouts, payoutCategoryFilter, search]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return state.expenses;
    return state.expenses.filter(
      (e) =>
        e.id.toLowerCase().includes(q) ||
        shortId(e.id).toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        e.vendor.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q),
    );
  }, [state.expenses, search]);

  const invoiceBookings = state.bookings.filter(
    (b) => issuedInvoice(ws, b.id) || (b.status !== 'Cancelled' && b.totalAmount > 0),
  );
  const filteredInvoices = invoiceBookings.filter((b) =>
    matches(b.id, ref(b.id), invoiceNo(ws, b.id), b.customerName, b.itemName),
  );

  // KPI computations
  const settledReceived = sum(state.payments, (p) => {
    if (p.status !== 'Paid' && p.status !== 'Partial') return 0;
    return Math.max(0, (p.paidAmount ?? 0) - num(m.bookingById.get(p.id)?.refunded));
  });

  const outstandingReceivable = sum(
    state.payments.filter((p) => p.status !== 'Paid' && p.status !== 'Refunded'),
    (p) => p.remainingBalance ?? 0,
  );

  const commissionEarned = sum(state.payments, (p) => {
    if (p.status !== 'Paid' && p.status !== 'Partial') return 0;
    const b = m.bookingById.get(p.id);
    if (!b) return 0;
    return (Math.max(0, (p.paidAmount ?? 0) - num(b.refunded)) * num(b.commissionRate)) / 100;
  });

  const totalPayoutsAndExpenses =
    sum(unifiedPayouts.filter((p) => p.status === 'Paid'), (p) => p.payoutAmount) +
    sum(state.expenses.filter((e) => e.status === 'Paid'), (e) => e.amount);

  const refundedTotal = sum(m.refunds.filter((r) => r.status === 'completed'), (r) => r.amount);

  const pendingVerificationCount = state.payments.filter((p) => pendingOf(p.id).length > 0).length;

  const discrepancyCount = useMemo(
    () => state.payments.filter((p) => p.reconciliationStatus === 'Discrepancy').length,
    [state.payments],
  );

  const pendingRefundRequestsCount = useMemo(
    () => unifiedRefunds.filter((r) => r.request.status === 'Pending' || r.request.status === 'Approved').length,
    [unifiedRefunds],
  );

  const handleExportCsv = () => {
    exportToCsv(
      'an-viet-financial-ledger.csv',
      [
        { key: 'bookingId', label: 'Booking ID', accessor: (p) => p.bookingId },
        { key: 'customerName', label: 'Customer', accessor: (p) => p.customerName },
        { key: 'method', label: 'Payment Method', accessor: (p) => p.method },
        { key: 'paymentType', label: 'Type', accessor: (p) => p.paymentType ?? 'Full' },
        { key: 'grossAmount', label: 'Gross (USD)', accessor: (p) => p.grossAmount },
        { key: 'paidAmount', label: 'Paid (USD)', accessor: (p) => p.paidAmount ?? 0 },
        { key: 'remainingBalance', label: 'Balance (USD)', accessor: (p) => p.remainingBalance ?? 0 },
        { key: 'platformFee', label: 'Commission (USD)', accessor: (p) => p.platformFee },
        { key: 'netAmount', label: 'Net Settlement (USD)', accessor: (p) => p.netAmount },
        { key: 'status', label: 'Status', accessor: (p) => p.status },
        {
          key: 'reconciliationStatus',
          label: 'Reconciliation',
          accessor: (p) => p.reconciliationStatus ?? 'Pending',
        },
        { key: 'transactionDate', label: 'Date', accessor: (p) => p.transactionDate },
      ],
      filteredPayments,
    );
  };

  const handleExportExcel = () => {
    exportToExcel(
      'an-viet-financial-ledger.xlsx',
      [
        { key: 'bookingId', label: 'Booking ID', accessor: (p) => p.bookingId },
        { key: 'customerName', label: 'Customer', accessor: (p) => p.customerName },
        { key: 'method', label: 'Payment Method', accessor: (p) => p.method },
        { key: 'grossAmount', label: 'Gross (USD)', accessor: (p) => p.grossAmount },
        { key: 'paidAmount', label: 'Paid (USD)', accessor: (p) => p.paidAmount ?? 0 },
        { key: 'remainingBalance', label: 'Remaining Balance (USD)', accessor: (p) => p.remainingBalance ?? 0 },
        { key: 'platformFee', label: 'Platform Commission (USD)', accessor: (p) => p.platformFee },
        { key: 'status', label: 'Status', accessor: (p) => p.status },
        { key: 'transactionDate', label: 'Date', accessor: (p) => p.transactionDate },
      ],
      filteredPayments,
      'Financial Ledger',
    );
  };

  const handleExportPdf = () => {
    exportToPdf(
      'an-viet-financial-ledger.pdf',
      'AN VIET Financial & Settlement Ledger',
      [
        { key: 'bookingId', label: 'Booking', accessor: (p) => ref(p.bookingId) },
        { key: 'customerName', label: 'Customer', accessor: (p) => p.customerName },
        { key: 'method', label: 'Method', accessor: (p) => p.method },
        { key: 'grossAmount', label: 'Gross', accessor: (p) => formatCurrency(p.grossAmount, currency) },
        { key: 'paidAmount', label: 'Collected', accessor: (p) => formatCurrency(p.paidAmount ?? 0, currency) },
        { key: 'status', label: 'Status', accessor: (p) => p.status },
        { key: 'transactionDate', label: 'Date', accessor: (p) => p.transactionDate },
      ],
      filteredPayments,
    );
  };

  const openVerifyModal = (p: PaymentTransaction) => {
    setVerifyTarget(p);
    const rows = pendingOf(p.id);
    setVerifyRef(rows.length === 1 ? String(rows[0].reference ?? '') : '');
  };
  const handleVerify = async (ok: boolean) => {
    if (!verifyTarget) return;
    const done = await guarded(() => verifyBankTransfer(verifyTarget.id, ok, verifyRef.trim()));
    if (done) setVerifyTarget(null);
  };

  const openInstallmentModal = (p: PaymentTransaction) => {
    setInstallmentTarget(p);
    setInstallmentAmount(String(p.remainingBalance ?? 0));
    setInstallmentMethod(!MANUAL_PAYMENTS || p.gatewayName === 'No payment yet' ? methods[0] : p.method);
    setInstallmentRef('');
  };

  const openReconcileModal = (p: PaymentTransaction) => {
    setReconcileTarget(p);
    setReconcileAmount(String(p.gatewayReportedAmount ?? p.paidAmount ?? 0));
    setReconcileBatchRef(p.settlementBatchRef ?? '');
  };

  const defaultComm = (cat: PayoutCategory) => (cat === 'Host' ? hostPct : cat === 'Tour Operator' ? tripPct : 0);

  // Payees match the real payout ledger: providers, guides, and drivers.
  const payeesFor = (cat: PayoutCategory): { id: string; name: string; label: string; amount?: number; comm?: number }[] => {
    if (cat === 'Guide')
      return state.tourGuides.map((g) => ({
        id: g.id,
        name: g.fullName,
        label: joinDots(g.fullName, g.regionSpecialty),
        amount: g.feePerTrip,
      }));
    if (cat === 'Driver') {
      const drivers = m.drivers.map((d) => ({
        id: d.id,
        name: String(d.name ?? ''),
        label: joinDots(d.name, m.vehicles.find((v) => v.driverId === d.id)?.name),
      }));
      const loose = state.transportation
        .filter((v) => v.driverName && !m.drivers.some((d) => d.id === m.vehicles.find((x) => x.id === v.id)?.driverId))
        .map((v) => ({ id: v.id, name: v.driverName, label: joinDots(v.driverName, v.vehicleName) }));
      return [...drivers, ...loose];
    }
    const type = cat === 'Host' ? 'host' : 'operator';
    return m.providers
      .filter((p) => p.type === type || p.type === 'both')
      .map((p) => ({
        id: p.id,
        name: String(p.name ?? ''),
        label: joinDots(p.name, p.owed > 0 ? `${formatCurrency(p.owed, currency)} owed` : ''),
        amount: p.owed > 0 ? p.owed : undefined,
        comm: p.commission !== undefined && p.commission !== '' && p.commission !== null ? num(p.commission) : defaultComm(cat),
      }));
  };
  const payees = payeesFor(payoutCategory);

  const handlePayeeSelect = (id: string) => {
    const p = payees.find((x) => x.id === id);
    setPayoutRecipientId(id);
    setPayoutRecipientName(p?.name ?? '');
    setPayoutGross(p?.amount ? String(p.amount) : '');
    // The amount owed to a provider is already net of commission.
    setPayoutCommPct(String(p?.amount ? 0 : p?.comm ?? defaultComm(payoutCategory)));
  };

  const handlePayoutCategorySelect = (cat: PayoutCategory) => {
    setPayoutCategory(cat);
    setPayoutRecipientId('');
    setPayoutRecipientName('');
    setPayoutGross('');
    setPayoutCommPct(String(defaultComm(cat)));
  };

  const openNewPayoutModal = () => {
    handlePayoutCategorySelect(payoutCategoryFilter === 'ALL' ? 'Host' : payoutCategoryFilter);
    setPayoutRefItem('');
    setPayoutMethod(methods[0]);
    setPayoutDate(dayFromNow());
    setPayoutNotes('');
    setPayoutModalOpen(true);
  };

  const openExpenseModal = () => {
    setExpenseMethod(methods[0]);
    setExpenseDate(dayFromNow());
    setExpenseModalOpen(true);
  };

  const payoutNet = round2(numOr(payoutGross) * (1 - numOr(payoutCommPct) / 100));

  const handleSubmitPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const gross = round2(numOr(payoutGross));
    const commPct = payoutCategory === 'Guide' ? 0 : numOr(payoutCommPct);
    const netPayout = round2(gross * (1 - commPct / 100));
    if (!payoutRecipientId) return notify('Choose a recipient', 'error');
    if (commPct < 0 || commPct > 100) return notify('Commission must be between 0 and 100%', 'error');
    if (netPayout <= 0) return notify('The payout amount must be greater than zero', 'error');

    const ok = await guarded(() =>
      payoutCategory === 'Guide'
        ? recordGuidePayout(payoutRecipientId, {
            tripTitle: payoutRefItem.trim(),
            amount: gross,
            payoutDate,
            method: payoutMethod,
            status: 'Pending',
            notes: payoutNotes.trim() || undefined,
          })
        : addPartnerPayout({
            category: payoutCategory,
            recipientId: payoutRecipientId,
            recipientName: payoutRecipientName.trim(),
            referenceItem: payoutRefItem.trim(),
            grossAmount: gross,
            commissionPct: commPct,
            payoutAmount: netPayout,
            method: payoutMethod,
            payoutDate,
            status: 'Scheduled',
            notes: payoutNotes.trim() || undefined,
          }),
    );
    if (ok) setPayoutModalOpen(false);
  };

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = round2(numOr(expenseAmount, -1));
    if (!expenseTitle.trim()) return notify('Enter an expense title', 'error');
    if (amt < 0 || amt > 1000000) return notify('Enter an amount between 0 and 1,000,000', 'error');
    const ok = await guarded(() =>
      addOperationalExpense({
        title: expenseTitle.trim(),
        category: expenseCategory,
        vendor: expenseVendor.trim(),
        amount: amt,
        expenseDate,
        paymentMethod: expenseMethod,
        reference: expenseRef.trim() || undefined,
        status: 'Recorded',
        notes: expenseNotes.trim() || undefined,
      }),
    );
    if (!ok) return;
    setExpenseTitle('');
    setExpenseVendor('');
    setExpenseAmount('');
    setExpenseRef('');
    setExpenseNotes('');
    setExpenseModalOpen(false);
  };

  const handleSubmitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = round2(numOr(adjAmount));
    if (!adjBookingId) return notify('Choose the booking this adjustment applies to', 'error');
    if (amt <= 0) return notify('Enter an amount greater than zero', 'error');
    if (!adjReason.trim()) return notify('Enter a reason for the adjustment', 'error');
    const ok = await guarded(() =>
      addFinancialAdjustment({
        type: adjType,
        bookingId: adjBookingId,
        amount: amt,
        reason: adjReason.trim(),
      }),
    );
    if (!ok) return;
    setAdjBookingId('');
    setAdjAmount('');
    setAdjReason('');
    setAdjustmentModalOpen(false);
  };

  const handleSaveFinanceSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSettings) return;
    const pcts = [commissionHomestay, commissionTrip, taxRateDraft].map((v) => numOr(v, -1));
    if (pcts.some((v) => v < 0 || v > 100)) return notify('Percentages must be between 0 and 100', 'error');
    const deposit = numOr(defaultDepositDraft, -1);
    if (deposit < 0) return notify('Enter a valid deposit amount', 'error');
    updateSettings({
      currency: currencyDraft,
      homestayCommissionPct: pcts[0],
      tripCommissionPct: pcts[1],
      taxRatePct: pcts[2],
      taxName: taxNameDraft.trim(),
      taxIdNumber: taxIdDraft.trim(),
      allowPartialPayments: allowPartialDraft,
      depositAmount: Math.round(deposit),
      bankSettlementAccount: bankAccountDraft.trim(),
    });
  };

  const refundableBookings = state.bookings.filter((b) => (b.refundable ?? 0) > 0);
  const methodLabel = (p: PaymentTransaction) => (p.gatewayName === 'No payment yet' ? '—' : p.method);
  const expenseCategories = Array.from(new Set([...EXPENSE_CATEGORIES, ...state.expenses.map((e) => e.category)]));

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Payment & Finance"
        description="Manage transactions, partial deposits, payment verification, partner payouts, expenses, invoices, reconciliation, and tax/commission rules."
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search transaction, booking, customer, invoice, partner, or reference..."
        onExportCsv={handleExportCsv}
        onExportExcel={handleExportExcel}
        onExportPdf={handleExportPdf}
        primaryActionLabel={
          canFinance
            ? activeTab === 'expenses'
              ? 'Record Expense'
              : activeTab === 'refunds'
                ? 'New Adjustment'
                : 'Record Payout'
            : undefined
        }
        onPrimaryAction={
          canFinance
            ? () => {
                if (activeTab === 'expenses') {
                  openExpenseModal();
                } else if (activeTab === 'refunds') {
                  setAdjustmentModalOpen(true);
                } else {
                  openNewPayoutModal();
                }
              }
            : undefined
        }
      />

      {/* Financial Overview KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500">Settled & Partial Received</span>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {formatCurrency(settledReceived, currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {state.payments.filter((p) => p.status === 'Paid' || p.status === 'Partial').length} active receipts
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500">Pending & Remaining Balances</span>
          <p className="mt-1.5 text-2xl font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
            {formatCurrency(outstandingReceivable, currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {pendingVerificationCount} payments to verify
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500">
            Platform Commission
          </span>
          <p className="mt-1.5 text-2xl font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
            {formatCurrency(commissionEarned, currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Hosts {hostPct}% · Operators {tripPct}% · In-house 100%
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500">Paid Out (Partners & Ops)</span>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {formatCurrency(totalPayoutsAndExpenses, currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {unifiedPayouts.filter((p) => p.status !== 'Paid').length} scheduled payouts
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-xs font-medium text-slate-500">Refunds & Reconciliation</span>
          <p className="mt-1.5 text-2xl font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
            {formatCurrency(refundedTotal, currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {discrepancyCount} variance · {pendingRefundRequestsCount} refund queue
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs across the 17 Finance Functions */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 dark:border-slate-800 pb-2">
        {(
          [
            { id: 'transactions', label: 'Transactions & Verification', icon: CreditCard },
            { id: 'refunds', label: `Refunds & Adjustments (${pendingRefundRequestsCount})`, icon: RotateCcw },
            { id: 'invoices', label: `Invoices (${invoiceBookings.length})`, icon: Receipt },
            { id: 'payouts', label: `Payouts (${unifiedPayouts.length})`, icon: Wallet },
            { id: 'expenses', label: `Expenses (${state.expenses.length})`, icon: Banknote },
            { id: 'reconciliation', label: `Reconciliation (${discrepancyCount} alerts)`, icon: Scale },
            { id: 'settings', label: 'Gateway, Commission & Rules', icon: SlidersHorizontal },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PAYMENT OVERVIEW, TRANSACTIONS, VERIFICATION & PARTIAL PAYMENTS */}
      {activeTab === 'transactions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <FilterTabs
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'ALL', label: 'All', count: state.payments.length },
                {
                  value: 'Paid',
                  label: 'Paid',
                  count: state.payments.filter((p) => p.status === 'Paid').length,
                },
                {
                  value: 'Partial',
                  label: 'Partial / Deposit',
                  count: state.payments.filter((p) => p.status === 'Partial').length,
                },
                {
                  value: 'Pending',
                  label: 'Pending',
                  count: state.payments.filter((p) => p.status === 'Pending').length,
                },
                {
                  value: 'Refunded',
                  label: 'Refunded',
                  count: state.payments.filter((p) => p.status === 'Refunded').length,
                },
                {
                  value: 'Failed',
                  label: 'Failed',
                  count: state.payments.filter((p) => p.status === 'Failed').length,
                },
              ]}
            />

            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-500 whitespace-nowrap">Method:</label>
              <select
                value={methodFilter}
                onChange={(e) =>
                  setMethodFilter(e.target.value as 'ALL' | PaymentTransaction['method'])
                }
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">All Methods</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {filteredPayments.length === 0 ? (
              <EmptyState
                title={state.payments.length ? 'No transactions match filter' : 'No transactions yet'}
                description={
                  state.payments.length
                    ? 'Try clearing the search, payment status, or payment method filter.'
                    : 'Payments appear here once bookings are created.'
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-4 whitespace-nowrap">Booking</th>
                      <th className="py-3 px-4 whitespace-nowrap">Customer & Service</th>
                      <th className="py-3 px-4 whitespace-nowrap">Method & Source</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Gross</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Paid / Balance</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Fee</th>
                      <th className="py-3 px-4 whitespace-nowrap">Status</th>
                      <th className="py-3 px-4 whitespace-nowrap">Date</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredPayments.map((p) => {
                      const paidAmt = p.paidAmount ?? 0;
                      const remaining = p.remainingBalance ?? 0;
                      const needsBankVerify = pendingOf(p.id).length > 0;
                      const linked = m.bookingById.get(p.id);
                      const refundable = state.bookings.find((b) => b.id === p.id)?.refundable ?? 0;

                      return (
                        <tr
                          key={p.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div title={p.id} className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {ref(p.id)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {p.paymentType ?? 'Full'} {p.bankReference ? `· ${p.bankReference}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {p.customerName}
                            </div>
                            <div className="text-xs text-slate-500 max-w-[220px] truncate">
                              {linked?.service ?? ref(p.bookingId)}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                              {methodLabel(p)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {p.gatewayName ?? '—'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatCurrency(p.grossAmount, currency)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                              {formatCurrency(paidAmt, currency)}
                            </div>
                            {remaining > 0 && p.status !== 'Refunded' && (
                              <div className="text-[11px] text-amber-700 dark:text-amber-400">
                                Bal: {formatCurrency(remaining, currency)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {formatCurrency(p.platformFee, currency)}
                          </td>
                          <td className="py-3 px-4 text-xs whitespace-nowrap">
                            <StatusText status={p.status} />
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                            {formatShortDate(p.transactionDate)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailPaymentId(p.id)}
                                title="Inspect transaction details"
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>View</span>
                              </button>

                              {needsBankVerify && (
                                <button
                                  type="button"
                                  disabled={!canFinance}
                                  onClick={() => openVerifyModal(p)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Verify Payment</span>
                                </button>
                              )}

                              {linked && remaining > 0 && (p.status === 'Pending' || p.status === 'Partial' || p.status === 'Failed') && (
                                <button
                                  type="button"
                                  disabled={!canFinance}
                                  onClick={() => openInstallmentModal(p)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>{p.status === 'Partial' ? 'Collect Balance' : 'Record Payment'}</span>
                                </button>
                              )}

                              {p.status === 'Paid' && refundable > 0 && (
                                <button
                                  type="button"
                                  disabled={!canFinance}
                                  onClick={() => updatePaymentStatus(p.id, 'Refunded')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Refund</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: REFUND MANAGEMENT & FINANCIAL ADJUSTMENTS */}
      {activeTab === 'refunds' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Booking Refund Requests Queue
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Approve, process, or reject customer and operator refund requests across bookings.
                </p>
              </div>
              {canFinance && (
                <button
                  type="button"
                  disabled={!refundableBookings.length}
                  title={refundableBookings.length ? undefined : 'No bookings have a refundable balance'}
                  onClick={() => setRefundModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Refund</span>
                </button>
              )}
            </div>
            {filteredRefunds.length === 0 ? (
              <EmptyState
                title="No refund requests"
                description="Refund requests submitted from Booking Management appear here for finance clearance."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-4 whitespace-nowrap">Request ID</th>
                      <th className="py-3 px-4 whitespace-nowrap">Booking & Customer</th>
                      <th className="py-3 px-4 whitespace-nowrap">Reason & Method</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                      <th className="py-3 px-4 whitespace-nowrap">Status</th>
                      <th className="py-3 px-4 whitespace-nowrap">Requested</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredRefunds.map(({ bookingId, customerName, serviceName, request }) => (
                      <tr key={request.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td title={request.id} className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {shortId(request.id)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {customerName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {ref(bookingId)} · {serviceName}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-xs text-slate-800 dark:text-slate-200">{request.reason || '—'}</div>
                          <div className="text-[11px] text-slate-500">Via {request.method}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                          {formatCurrency(request.amount, currency)}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <StatusText status={request.status} />
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                          {formatDateTime(request.requestedAt)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <RefundActions bookingId={bookingId} request={request} />
                            {(request.status === 'Processed' || request.status === 'Rejected') && (
                              <span className="text-xs text-slate-400">
                                {request.processedBy ?? 'Closed'}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Financial Adjustments Ledger */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Financial Adjustments & Corrections
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Corrections to the amount paid on a booking. Adjustments by staff need owner approval.
                </p>
              </div>
              {canFinance && (
                <button
                  type="button"
                  onClick={() => setAdjustmentModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Adjustment</span>
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4 whitespace-nowrap">Adjustment ID</th>
                    <th className="py-3 px-4 whitespace-nowrap">Type</th>
                    <th className="py-3 px-4 whitespace-nowrap">Booking</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                    <th className="py-3 px-4 whitespace-nowrap">Approved By</th>
                    <th className="py-3 px-4 whitespace-nowrap">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAdjustments.length === 0 && <EmptyRow cols={7} text="No adjustments found." />}
                  {filteredAdjustments.map((adj) => {
                    const raw = m.adjustments.find((a) => a.id === adj.id);
                    const signed = raw ? num(raw.amount) : adj.amount;
                    return (
                    <tr key={adj.id}>
                      <td title={adj.id} className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {shortId(adj.id)}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {adj.type}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                        <div className="font-medium text-slate-800 dark:text-slate-200">{raw?.customer || '—'}</div>
                        <div className="font-mono">{ref(adj.bookingId)}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                        {adj.reason}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {signed > 0 ? '+' : ''}
                        {formatCurrency(signed, currency)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {adj.status === 'pending' && ws.owner ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => decideAdjustment(adj.id, true)}
                              className="px-2.5 py-1 text-xs font-medium rounded-md bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => decideAdjustment(adj.id, false)}
                              className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        ) : adj.status === 'pending' ? (
                          <span className="font-medium text-amber-700 dark:text-amber-400">{adj.approvedBy}</span>
                        ) : (
                          adj.approvedBy
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {formatDateTime(adj.createdAt)}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: INVOICE MANAGEMENT */}
      {activeTab === 'invoices' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Invoice Register & Tax Breakdown
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {taxName} rate: {state.settings.taxRatePct}%
                {state.settings.taxRatePct > 0 ? ' (included in prices)' : ''}{' '}
                · Downloading an invoice for the first time issues it.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Invoice No.</th>
                  <th className="py-3 px-4 whitespace-nowrap">Booking & Customer</th>
                  <th className="py-3 px-4">Service</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Subtotal</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">{taxName} ({state.settings.taxRatePct}%)</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Invoice Total</th>
                  <th className="py-3 px-4 whitespace-nowrap">Payment</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredInvoices.length === 0 && <EmptyRow cols={8} text="No invoices found." />}
                {filteredInvoices.map((b) => {
                  const invNo = invoiceNo(ws, b.id);
                  const { subtotal, tax: taxAmt, total: invTotal, note: invNote } = invoiceTotals(ws, b);
                  const linkedPay = state.payments.find((p) => p.bookingId === b.id);

                  return (
                    <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {invNo || <span className="font-sans font-normal text-slate-400">Not issued</span>}
                        {invNote && <div className="font-sans font-normal text-[11px] text-amber-700 dark:text-amber-400">{invNote}</div>}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {b.customerName}
                        </div>
                        <div className="font-mono text-xs text-slate-500">{ref(b.id)}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                        <div>{b.itemName}</div>
                        <div className="text-[11px] text-slate-500">
                          {formatShortDate(b.startDate)} – {formatShortDate(b.endDate)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatCurrency(subtotal, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatCurrency(taxAmt, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(invTotal, currency)}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <StatusText status={linkedPay?.status ?? b.paymentStatus} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => exportBookingInvoicePdf(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>PDF Invoice</span>
                          </button>
                          {linkedPay && (linkedPay.remainingBalance ?? 0) > 0 && linkedPay.status !== 'Refunded' && (
                            <button
                              type="button"
                              disabled={!canFinance}
                              onClick={() => updatePaymentStatus(linkedPay.id, 'Paid')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Mark Paid</span>
                            </button>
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

      {/* TAB 4: PARTNER & SERVICE PAYOUTS (HOST, TOUR OPERATOR, GUIDE, DRIVER) */}
      {activeTab === 'payouts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <FilterTabs
              value={payoutCategoryFilter}
              onChange={setPayoutCategoryFilter}
              options={[
                { value: 'ALL', label: 'All Payouts', count: unifiedPayouts.length },
                {
                  value: 'Host',
                  label: 'Host Payouts',
                  count: unifiedPayouts.filter((p) => p.category === 'Host').length,
                },
                {
                  value: 'Tour Operator',
                  label: 'Tour Operators',
                  count: unifiedPayouts.filter((p) => p.category === 'Tour Operator').length,
                },
                {
                  value: 'Guide',
                  label: 'Guide Payments',
                  count: unifiedPayouts.filter((p) => p.category === 'Guide').length,
                },
                {
                  value: 'Driver',
                  label: 'Driver Payments',
                  count: unifiedPayouts.filter((p) => p.category === 'Driver').length,
                },
              ]}
            />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4 whitespace-nowrap">Payout ID</th>
                    <th className="py-3 px-4 whitespace-nowrap">Category</th>
                    <th className="py-3 px-4 whitespace-nowrap">Recipient</th>
                    <th className="py-3 px-4">Service Reference</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Gross</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Net Payout</th>
                    <th className="py-3 px-4 whitespace-nowrap">{MANUAL_PAYMENTS ? 'Method & Date' : 'Date'}</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPayouts.length === 0 && <EmptyRow cols={9} text="No payouts found." />}
                  {filteredPayouts.map((p) => (
                    <tr key={`${p.category}-${p.id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td title={p.id} className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {shortId(p.id)}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {p.category}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {p.recipientName || '—'}
                        </div>
                        {p.recipientId && <div className="font-mono text-[11px] text-slate-500">{shortId(p.recipientId)}</div>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <div>{p.referenceItem || '—'}</div>
                        {p.notes && <div className="text-[11px] text-slate-500">{p.notes}</div>}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatCurrency(p.grossAmount, currency)}
                        {p.commissionPct > 0 && (
                          <div className="text-[11px] text-slate-400">-{p.commissionPct}% fee</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(p.payoutAmount, currency)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {MANUAL_PAYMENTS && <div>{p.method}</div>}
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {formatShortDate(p.payoutDate)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <StatusText status={p.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {p.kind === 'partner' ? (
                          <div className="inline-flex items-center gap-1.5">
                            {p.status === 'Scheduled' && (
                              <button
                                type="button"
                                disabled={!canFinance}
                                onClick={() => updatePartnerPayoutStatus(p.id, 'Processing')}
                                className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                              >
                                Process
                              </button>
                            )}
                            {p.status !== 'Paid' && (
                              <button
                                type="button"
                                disabled={!canFinance}
                                onClick={() => updatePartnerPayoutStatus(p.id, 'Paid')}
                                className="px-2.5 py-1 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                              >
                                Mark Paid
                              </button>
                            )}
                          </div>
                        ) : (
                          p.status !== 'Paid' && (
                            <button
                              type="button"
                              disabled={!canFinance}
                              onClick={() => updateGuidePayoutStatus(p.guideId, p.id, 'Paid')}
                              className="px-2.5 py-1 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: EXPENSE MANAGEMENT */}
      {activeTab === 'expenses' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Operational Expense Ledger
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Track guide fees, fleet servicing, marketing spend, property maintenance, and software overhead.
              </p>
            </div>
            {canFinance && (
              <button
                type="button"
                onClick={openExpenseModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Expense</span>
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Expense ID</th>
                  <th className="py-3 px-4">Title & Vendor</th>
                  <th className="py-3 px-4 whitespace-nowrap">Category</th>
                  <th className="py-3 px-4 whitespace-nowrap">{MANUAL_PAYMENTS ? 'Method & Ref' : 'Reference'}</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                  <th className="py-3 px-4 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredExpenses.length === 0 && <EmptyRow cols={8} text="No expenses found." />}
                {filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td title={exp.id} className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {shortId(exp.id)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{exp.title}</div>
                      <div className="text-xs text-slate-500">{exp.vendor}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {exp.category}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {MANUAL_PAYMENTS ? <div>{exp.paymentMethod}</div> : !exp.reference && '—'}
                      {exp.reference && <div className="font-mono text-[11px] text-slate-500">{exp.reference}</div>}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(exp.amount, currency)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatShortDate(exp.expenseDate)}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <StatusText status={exp.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {exp.status === 'Recorded' && (
                        <button
                          type="button"
                          disabled={!canFinance}
                          onClick={() => updateExpenseStatus(exp.id, 'Approved')}
                          className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                        >
                          Approve
                        </button>
                      )}
                      {exp.status !== 'Paid' && (
                        <button
                          type="button"
                          disabled={!canFinance}
                          onClick={() => updateExpenseStatus(exp.id, 'Paid')}
                          className="ml-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                        >
                          Mark Paid
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: FINANCE RECONCILIATION */}
      {activeTab === 'reconciliation' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Gateway Statement Reconciliation
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare the amount paid on each booking against settled gateway statements.
              </p>
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              Matched: {reconRows.filter((p) => p.reconciliationStatus === 'Matched').length} ·
              Discrepancy: {discrepancyCount} ·
              Pending: {reconRows.filter((p) => (p.reconciliationStatus ?? 'Pending') === 'Pending').length}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Booking</th>
                  <th className="py-3 px-4 whitespace-nowrap">Gateway</th>
                  <th className="py-3 px-4 whitespace-nowrap">Settlement Batch Ref</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Paid on Platform</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Gateway Reported</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Variance</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRecon.length === 0 && <EmptyRow cols={8} text="No received payments to reconcile." />}
                {filteredRecon.map((p) => {
                  const platformRecorded = p.paidAmount ?? 0;
                  const reported = p.gatewayReportedAmount ?? 0;
                  const variance = round2(reported - platformRecorded);
                  const recStatus = p.reconciliationStatus ?? 'Pending';

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {ref(p.id)}
                        </div>
                        <div className="text-xs text-slate-500">{p.customerName}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <div>{p.gatewayName ?? p.method}</div>
                        <div className="text-[11px] text-slate-500">{p.method}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {p.settlementBatchRef || p.bankReference || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(platformRecorded, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {p.gatewayReportedAmount !== undefined
                          ? formatCurrency(reported, currency)
                          : '—'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          recStatus === 'Discrepancy'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {p.gatewayReportedAmount !== undefined
                          ? `${variance > 0 ? '+' : ''}${formatCurrency(variance, currency)}`
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <StatusText status={recStatus} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!canFinance}
                          onClick={() => openReconcileModal(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                        >
                          <Scale className="w-3.5 h-3.5" />
                          <span>Reconcile</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 7: PAYMENT GATEWAYS, COMMISSION MANAGEMENT & FINANCIAL SETTINGS */}
      {activeTab === 'settings' && (
        <div className="space-y-6">
          {/* Payment Gateways & Methods */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>Payment Gateway</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Turn online card payments on or off. Accepted payment method{methods.length === 1 ? '' : 's'}: {methods.join(', ')}.
              </p>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.paymentGateways.map((gw: PaymentGatewayConfig) => (
                <div
                  key={gw.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/50 dark:hover:bg-slate-800/30"
                >
                  <div className="min-w-60">
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                        {gw.name}
                      </span>
                      <StatusText status={gw.enabled ? 'Active' : 'Inactive'} />
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {gw.provider} · Methods:{' '}
                      {gw.supportedMethods.join(', ')}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {!canSettings && <span className="text-slate-400">Only owners can change this</span>}

                    <button
                      type="button"
                      disabled={!canSettings || saving}
                      onClick={() => updatePaymentGateway(gw.id, { enabled: !gw.enabled })}
                      className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 ${
                        gw.enabled
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
                          : 'bg-teal-700 text-white hover:bg-teal-800'
                      }`}
                    >
                      {gw.enabled ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Commission Management & Financial Rules Form */}
          <form
            onSubmit={handleSaveFinanceSettings}
            className="grid grid-cols-1 lg:grid-cols-2 gap-6"
          >
            {/* Commission Management */}
            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center gap-2">
                <Percent className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Commission Management
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Default commission rates for partner listings. A custom rate on a provider overrides these, and in-house listings keep 100%.
              </p>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Homestay Host Commission (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    required
                    disabled={!canSettings}
                    value={commissionHomestay}
                    onChange={(e) => setCommissionHomestay(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Trip Package Operator (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    required
                    disabled={!canSettings}
                    value={commissionTrip}
                    onChange={(e) => setCommissionTrip(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Tax Name</label>
                  <input
                    type="text"
                    disabled={!canSettings}
                    value={taxNameDraft}
                    onChange={(e) => setTaxNameDraft(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Business Tax ID</label>
                  <input
                    type="text"
                    disabled={!canSettings}
                    value={taxIdDraft}
                    onChange={(e) => setTaxIdDraft(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
              <p className="text-xs text-slate-500">Tax is included in prices.</p>
            </div>

            {/* Financial Settings */}
            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Currency, Tax & Payment Rules
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Display Currency</label>
                  <select
                    disabled={!canSettings}
                    value={currencyDraft}
                    onChange={(e) => setCurrencyDraft(e.target.value as Cur)}
                    className={inputClass}
                  >
                    <option value="USD">USD ($)</option>
                    <option value="VND">VND (₫)</option>
                    <option value="MMK">MMK (K)</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Tax Rate (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    required
                    disabled={!canSettings}
                    value={taxRateDraft}
                    onChange={(e) => setTaxRateDraft(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div className="col-span-2">
                  <label className={labelClass}>Default Deposit (USD)</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    disabled={!canSettings}
                    value={defaultDepositDraft}
                    onChange={(e) => setDefaultDepositDraft(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              {MANUAL_PAYMENTS && (
                <div>
                  <label className={labelClass}>Bank Transfer Instructions</label>
                  <textarea
                    rows={2}
                    disabled={!canSettings}
                    value={bankAccountDraft}
                    onChange={(e) => setBankAccountDraft(e.target.value)}
                    className={inputClass}
                  />
                </div>
              )}

              <div className="flex flex-col gap-2 pt-1 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canSettings}
                    checked={allowPartialDraft}
                    onChange={(e) => setAllowPartialDraft(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Allow partial deposits and remaining balance installments</span>
                </label>
              </div>

              <div className="pt-2 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-400">
                  {canSettings ? 'Applies immediately across invoices and ledgers.' : 'Only owners can change these settings.'}
                </span>
                <button
                  type="submit"
                  disabled={!canSettings}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Save Financial Rules
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 1: TRANSACTION DETAIL */}
      <Modal
        open={Boolean(detailPayment)}
        onClose={() => setDetailPaymentId(null)}
        title={detailPayment ? `Payments · ${ref(detailPayment.id)}` : ''}
        subtitle={detailPayment ? joinDots(detailPayment.customerName, m.bookingById.get(detailPayment.id)?.service) : undefined}
      >
        {detailPayment && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-xs text-slate-500">Payment Method</span>
                <p className="font-medium text-slate-900 dark:text-slate-100">{methodLabel(detailPayment)}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500">Source</span>
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  {detailPayment.gatewayName ?? '—'}
                </p>
              </div>
              <div>
                <span className="text-xs text-slate-500">Gross Amount</span>
                <p className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCurrency(detailPayment.grossAmount, currency)}
                </p>
              </div>
              <div>
                <span className="text-xs text-slate-500">Collected / Remaining</span>
                <p className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(detailPayment.paidAmount ?? 0, currency)}{' '}
                  /{' '}
                  <span className="text-amber-700 dark:text-amber-400">
                    {formatCurrency(detailPayment.remainingBalance ?? 0, currency)}
                  </span>
                </p>
              </div>
              <div>
                <span className="text-xs text-slate-500">Platform Fee / Net</span>
                <p className="tabular-nums text-slate-800 dark:text-slate-200">
                  {formatCurrency(detailPayment.platformFee, currency)} · Net{' '}
                  {formatCurrency(detailPayment.netAmount, currency)}
                </p>
              </div>
              <div>
                <span className="text-xs text-slate-500">Status & Reconciliation</span>
                <div className="flex items-center gap-2 mt-0.5 text-xs">
                  <StatusText status={detailPayment.status} />
                  <span>·</span>
                  <StatusText status={detailPayment.reconciliationStatus ?? 'Pending'} />
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex justify-between">
                <span>Settlement Reference:</span>
                <span className="font-mono font-medium">
                  {detailPayment.bankReference || detailPayment.settlementBatchRef || '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Verified By:</span>
                <span>
                  {detailPayment.verifiedBy
                    ? `${detailPayment.verifiedBy} (${detailPayment.verifiedAt ? formatDateTime(detailPayment.verifiedAt) : 'Recorded'})`
                    : '—'}
                </span>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {ledgerOf(detailPayment.id).length === 0 && (
                <p className="p-3 text-slate-500">No payments recorded yet.</p>
              )}
              {ledgerOf(detailPayment.id).map((x) => (
                <div key={x.id} className="p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {joinDots(METHOD.to(x.method), rawLabel(x.kind || 'payment'))}
                    </p>
                    <p className="text-slate-500 truncate">{joinDots(formatShortDate(x.date), x.reference)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-semibold tabular-nums">{formatCurrency(num(x.amount), currency)}</p>
                    <StatusText status={rawLabel(x.status)} />
                  </div>
                </div>
              ))}
            </div>

            {m.bookingById.has(detailPayment.id) && (
              <div className="flex flex-wrap justify-end gap-2">
                {ledgerOf(detailPayment.id).some((x) => x.source === 'deposit') && (
                  <button
                    type="button"
                    onClick={() => {
                      setDetailPaymentId(null);
                      ws.openLegacy(detailPayment.id);
                    }}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Open Deposit Panel
                  </button>
                )}
                {ws.sees('bookings') && (
                  <button
                    type="button"
                    onClick={() => ws.go({ module: 'bookings', id: detailPayment.id })}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Open Booking
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* MODAL 2: VERIFY MANUAL BANK TRANSFER */}
      <Modal
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title="Verify Pending Payment"
        subtitle={
          verifyTarget
            ? `${ref(verifyTarget.id)} · ${verifyTarget.customerName} (${formatCurrency(sum(pendingOf(verifyTarget.id), (x) => num(x.amount)), currency)})`
            : undefined
        }
      >
        {verifyTarget && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="whitespace-pre-line">
                  Confirm that the money was received before approving.
                  {MANUAL_PAYMENTS && state.settings.bankSettlementAccount ? `\n${state.settings.bankSettlementAccount}` : ''}
                </span>
            </div>
            <div>
              <label className={labelClass}>Transaction Reference (Optional)</label>
              <input
                type="text"
                placeholder="e.g. pi_3Q8xYz"
                value={verifyRef}
                onChange={(e) => setVerifyRef(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleVerify(false)}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 cursor-pointer"
              >
                Reject Payment
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleVerify(true)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
              >
                Approve & Mark Paid
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL 3: PARTIAL PAYMENT / COLLECT BALANCE */}
      <Modal
        open={Boolean(installmentTarget)}
        onClose={() => setInstallmentTarget(null)}
        title="Record Payment"
        subtitle={
          installmentTarget
            ? `${ref(installmentTarget.id)} · ${installmentTarget.customerName} · Gross ${formatCurrency(installmentTarget.grossAmount, currency)}`
            : undefined
        }
      >
        {installmentTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const amt = round2(numOr(installmentAmount));
              const due = installmentTarget.remainingBalance ?? 0;
              if (amt <= 0) return notify('Enter an amount greater than zero', 'error');
              if (amt > due) return notify(`The amount cannot exceed the remaining balance of $${due}`, 'error');
              const ok = await guarded(() =>
                recordPaymentInstallment(installmentTarget.id, {
                  amount: amt,
                  method: installmentMethod,
                  bankReference: installmentRef.trim(),
                }),
              );
              if (ok) setInstallmentTarget(null);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs">
              <div>
                <span className="text-slate-500">Already Collected</span>
                <p className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(installmentTarget.paidAmount ?? 0, currency)}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Remaining Balance</span>
                <p className="font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {formatCurrency(installmentTarget.remainingBalance ?? 0, currency)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Amount Received (USD)</label>
                <input
                  type="number"
                  min={0.01}
                  max={installmentTarget.remainingBalance || undefined}
                  step="any"
                  required
                  value={installmentAmount}
                  onChange={(e) => setInstallmentAmount(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Payment Method</label>
                <select
                  value={installmentMethod}
                  onChange={(e) =>
                    setInstallmentMethod(e.target.value as PaymentTransaction['method'])
                  }
                  className={inputClass}
                >
                  <MethodOptions current={installmentMethod} />
                </select>
              </div>
            </div>

            <div>
              <label className={labelClass}>Receipt / Reference (Optional)</label>
              <input
                type="text"
                placeholder="e.g. pi_3Q8xYz"
                value={installmentRef}
                onChange={(e) => setInstallmentRef(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInstallmentTarget(null)}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
              >
                Save Payment
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL 4: RECONCILE GATEWAY / BANK AMOUNT */}
      <Modal
        open={Boolean(reconcileTarget)}
        onClose={() => setReconcileTarget(null)}
        title="Reconcile Gateway Statement"
        subtitle={reconcileTarget ? joinDots(ref(reconcileTarget.id), reconcileTarget.customerName, reconcileTarget.method) : undefined}
      >
        {reconcileTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const actual = numOr(reconcileAmount, -1);
              if (actual < 0) return notify('Enter a valid statement amount', 'error');
              const ok = await guarded(() =>
                reconcilePayment(reconcileTarget.id, round2(actual), reconcileBatchRef.trim()),
              );
              if (ok) setReconcileTarget(null);
            }}
            className="space-y-4"
          >
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs flex justify-between">
              <span className="text-slate-500">Platform Recorded Paid Amount:</span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatCurrency(reconcileTarget.paidAmount ?? 0, currency)}
                {currency !== 'USD' && ` (${formatCurrency(reconcileTarget.paidAmount ?? 0, 'USD')})`}
              </span>
            </div>
            <div>
              <label className={labelClass}>Gateway Statement Settled Amount (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={reconcileAmount}
                onChange={(e) => setReconcileAmount(e.target.value)}
                className={inputClass}
              />
              {reconcileAmount !== '' && (
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  Variance: {formatCurrency(round2(numOr(reconcileAmount) - (reconcileTarget.paidAmount ?? 0)), 'USD')}
                </p>
              )}
            </div>
            <div>
              <label className={labelClass}>Settlement Batch Reference (Optional)</label>
              <input
                type="text"
                value={reconcileBatchRef}
                onChange={(e) => setReconcileBatchRef(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReconcileTarget(null)}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
              >
                Update Reconciliation
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL 5: RECORD PARTNER / GUIDE / DRIVER PAYOUT */}
      <Modal
        open={payoutModalOpen}
        onClose={() => setPayoutModalOpen(false)}
        title="Record Partner or Service Payout"
        subtitle="Create a Host, Tour Operator, Guide, or Driver payout entry."
      >
        <form onSubmit={handleSubmitPayout} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Payout Category</label>
              <select
                value={payoutCategory}
                onChange={(e) =>
                  handlePayoutCategorySelect(
                    e.target.value as 'Host' | 'Tour Operator' | 'Guide' | 'Driver',
                  )
                }
                className={inputClass}
              >
                <option value="Host">Host Payout</option>
                <option value="Tour Operator">Tour Operator Payout</option>
                <option value="Guide">Guide Payment</option>
                <option value="Driver">Driver Payment</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Recipient</label>
              <select
                value={payoutRecipientId}
                required
                onChange={(e) => handlePayeeSelect(e.target.value)}
                className={inputClass}
              >
                <option value="">{payees.length ? 'Choose a recipient' : 'No recipients available'}</option>
                {payees.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {payees.length === 0 && (
            <p className="text-xs text-slate-500">
              {payoutCategory === 'Guide'
                ? 'Add a tour guide first.'
                : payoutCategory === 'Driver'
                  ? 'Add a driver under Transportation first.'
                  : `Add ${payoutCategory === 'Host' ? 'a homestay owner' : 'a tour operator'} under ${payoutCategory === 'Host' ? 'Homestays' : 'Trip Packages'} first.`}
            </p>
          )}

          <div>
            <label className={labelClass}>Description (Optional)</label>
            <input
              type="text"
              placeholder="e.g. 3 nights stay or December settlement"
              value={payoutRefItem}
              onChange={(e) => setPayoutRefItem(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Gross Fee (USD)</label>
              <input
                type="number"
                min={0.01}
                step="any"
                required
                value={payoutGross}
                onChange={(e) => setPayoutGross(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Commission (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="any"
                disabled={payoutCategory === 'Guide'}
                value={payoutCommPct}
                onChange={(e) => setPayoutCommPct(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Payout Date</label>
              <input
                type="date"
                required
                value={payoutDate}
                onChange={(e) => setPayoutDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <p className="text-xs text-slate-500 -mt-2 tabular-nums">
            Net payout: <span className="font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(Math.max(0, payoutNet), 'USD')}</span>
            {payees.find((p) => p.id === payoutRecipientId)?.amount && (payoutCategory === 'Host' || payoutCategory === 'Tour Operator')
              ? ' · The amount owed is already net of commission.'
              : ''}
          </p>

          <div className={`grid ${MANUAL_PAYMENTS ? 'grid-cols-2' : 'grid-cols-1'} gap-3`}>
            {MANUAL_PAYMENTS && (
              <div>
                <label className={labelClass}>Payout Method</label>
                <select
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value as PaymentTransaction['method'])}
                  className={inputClass}
                >
                  <MethodOptions current={payoutMethod} />
                </select>
              </div>
            )}
            <div>
              <label className={labelClass}>Notes (Optional)</label>
              <input
                type="text"
                placeholder="Settlement batch or note"
                value={payoutNotes}
                onChange={(e) => setPayoutNotes(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPayoutModalOpen(false)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
            >
              Schedule Payout
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 6: RECORD OPERATIONAL EXPENSE */}
      <Modal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Record Operational Expense"
        subtitle="Log fleet maintenance, marketing, office, or property expenses."
      >
        <form onSubmit={handleSubmitExpense} className="space-y-4">
          <div>
            <label className={labelClass}>Expense Title</label>
            <input
              type="text"
              required
              maxLength={400}
              placeholder="e.g. Fuel & highway tolls for Hanoi-Sapa route"
              value={expenseTitle}
              onChange={(e) => setExpenseTitle(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Category</label>
              <select
                value={expenseCategory}
                onChange={(e) =>
                  setExpenseCategory(e.target.value as OperationalExpense['category'])
                }
                className={inputClass}
              >
                {expenseCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Vendor / Payee (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Petrolimex Station"
                value={expenseVendor}
                onChange={(e) => setExpenseVendor(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className={`grid ${MANUAL_PAYMENTS ? 'grid-cols-3' : 'grid-cols-2'} gap-3`}>
            <div>
              <label className={labelClass}>Amount (USD)</label>
              <input
                type="number"
                min={0}
                max={1000000}
                step="any"
                required
                value={expenseAmount}
                onChange={(e) => setExpenseAmount(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Expense Date</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className={inputClass}
              />
            </div>
            {MANUAL_PAYMENTS && (
              <div>
                <label className={labelClass}>Method</label>
                <select
                  value={expenseMethod}
                  onChange={(e) =>
                    setExpenseMethod(e.target.value as PaymentTransaction['method'])
                  }
                  className={inputClass}
                >
                  <MethodOptions current={expenseMethod} />
                </select>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Receipt / Invoice Ref</label>
              <input
                type="text"
                placeholder="e.g. VAT-8812"
                value={expenseRef}
                onChange={(e) => setExpenseRef(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Notes</label>
              <input
                type="text"
                maxLength={1000}
                value={expenseNotes}
                onChange={(e) => setExpenseNotes(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
            >
              Record Expense
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL 7: RECORD FINANCIAL ADJUSTMENT */}
      <Modal
        open={adjustmentModalOpen}
        onClose={() => setAdjustmentModalOpen(false)}
        title="Record Financial Adjustment"
        subtitle={
          ws.owner
            ? 'Correct the amount paid on a booking. This applies immediately.'
            : 'Correct the amount paid on a booking. An owner must approve it.'
        }
      >
        <form onSubmit={handleSubmitAdjustment} className="space-y-4">
          <div>
            <label className={labelClass}>Booking</label>
            <select
              required
              value={adjBookingId}
              onChange={(e) => setAdjBookingId(e.target.value)}
              className={inputClass}
            >
              <option value="">{state.bookings.length ? 'Choose a booking' : 'No bookings available'}</option>
              {state.bookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {joinDots(ref(b.id), b.customerName, b.itemName, `${formatCurrency(b.paidAmount ?? 0, currency)} paid`)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Adjustment Type</label>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as FinancialAdjustment['type'])}
                className={inputClass}
              >
                {ADJUSTMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Amount (USD)</label>
              <input
                type="number"
                min={0.01}
                step="any"
                required
                value={adjAmount}
                onChange={(e) => setAdjAmount(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <p className="text-xs text-slate-500 -mt-2">
            {adjType === 'Debit' || adjType === 'Write-off'
              ? 'This reduces the amount paid on the booking.'
              : 'This adds to the amount paid on the booking.'}
          </p>
          <div>
            <label className={labelClass}>Reason & Approval Justification</label>
            <textarea
              rows={3}
              required
              placeholder="Explain why this adjustment is needed..."
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjustmentModalOpen(false)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
            >
              {ws.owner ? 'Record Adjustment' : 'Send for Approval'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={refundModalOpen}
        onClose={() => setRefundModalOpen(false)}
        title="New Refund Request"
        subtitle="Refunds are capped at the amount paid minus earlier refunds."
      >
        <RefundForm bookings={refundableBookings} currency={currency} onDone={() => setRefundModalOpen(false)} />
      </Modal>
    </div>
  );
}
