import { addDays, fmtDate, fmtMoney, today } from '@/lib/ws/core';
import { exportCsv, exportPdf, exportXlsx, type Table } from '@/lib/ws/files';

export interface ExportColumn<T> {
  key: string;
  label: string;
  accessor: (item: T) => string | number | boolean | null | undefined;
}

type Cur = 'USD' | 'VND' | 'MMK';

/** Shared state set by the store so plain helpers can format money and build documents. */
export const bridge: {
  rates: Record<string, number>;
  doc: (bookingId: string, kind: 'invoice' | 'confirmation') => void;
} = { rates: { USD: 1, VND: 25500, MMK: 4800 }, doc: () => {} };

const table = <T,>(title: string, headers: ExportColumn<T>[], rows: T[]): Table => ({
  title: title.replace(/^anviet[-_ ]?/i, '').replace(/\.(csv|xlsx|pdf)$/i, ''),
  head: headers.map((h) => h.label),
  rows: rows.map((r) => headers.map((h) => {
    const v = h.accessor(r);
    return typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v;
  })),
});

export const exportToCsv = <T,>(filename: string, headers: ExportColumn<T>[], rows: T[]) => exportCsv(table(filename, headers, rows));
export const exportToExcel = <T,>(filename: string, headers: ExportColumn<T>[], rows: T[], sheetName?: string) =>
  exportXlsx(table(sheetName || filename, headers, rows));
export const exportToPdf = <T,>(_filename: string, title: string, headers: ExportColumn<T>[], rows: T[]) => {
  void exportPdf(table(title, headers, rows));
};

export function formatCurrency(amountUsd: number, currency: Cur = 'USD'): string {
  return fmtMoney(amountUsd || 0, { code: currency, rate: bridge.rates[currency] ?? 1 });
}

export function formatShortDate(isoDate: string): string {
  return isoDate ? fmtDate(isoDate) : '—';
}

export function formatDateTime(isoDate: string): string {
  if (!isoDate) return '—';
  if (isoDate.length <= 10) return fmtDate(isoDate);
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export interface BookingDocumentContext {
  companyName: string;
  supportEmail: string;
  hotline: string;
  currency: Cur;
  taxRatePct: number;
}

export const exportBookingInvoicePdf = (b: { id: string }, _ctx?: BookingDocumentContext) => bridge.doc(b.id, 'invoice');
export const exportBookingConfirmationPdf = (b: { id: string }, _ctx?: BookingDocumentContext) => bridge.doc(b.id, 'confirmation');

/** Today's date, optionally shifted by a number of days. */
export const dayFromNow = (n = 0) => (n ? addDays(today(), n) : today());
export const numOr = (v: unknown, fallback = 0) => {
  const n = Number(v);
  return v === '' || v === null || v === undefined || !Number.isFinite(n) ? fallback : n;
};

/** Compact display form of a record ID such as "bk_1798622830158_8be4" -> "BK-8BE4". */
export const shortId = (id?: string) => {
  if (!id) return '—';
  const m = /^([a-z]+)_\d{10,}_([a-z0-9]+)$/i.exec(id) ?? /^([a-z]+)_([0-9a-f]{10,})$/i.exec(id);
  if (m) return `${m[1]}-${m[2].slice(-6)}`.toUpperCase();
  return /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id) ? id.slice(0, 8).toUpperCase() : id;
};
