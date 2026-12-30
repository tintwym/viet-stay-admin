import type { AdminBooking } from "@/lib/api";
import { nightsBetween, statusOf } from "@/lib/format";

const MS_DAY = 86_400_000;

export type FunnelStats = {
  inquiries: number;
  replied: number;
  confirmed: number;
  closed: number;
  reachedReplied: number;
  reachedConfirmed: number;
  repliedRate: number;
  confirmRate: number;
  avgNights: number;
  topSelection: { label: string; count: number } | null;
};

export function bookingsLast30Days(bookings: AdminBooking[]) {
  const cutoff = Date.now() - 30 * MS_DAY;
  return bookings.filter((item) => Date.parse(item.createdAt) >= cutoff);
}

export function computeFunnelStats(
  bookings: AdminBooking[],
  labels: Record<string, string>,
): FunnelStats {
  const recent = bookingsLast30Days(bookings);
  let replied = 0;
  let confirmed = 0;
  let closed = 0;
  let nightSum = 0;
  const selectionCounts = new Map<string, number>();

  for (const item of recent) {
    const status = statusOf(item);
    if (status === "replied") replied += 1;
    else if (status === "confirmed") confirmed += 1;
    else if (status === "closed" || status === "canceled") closed += 1;

    nightSum += nightsBetween(item.checkIn, item.checkOut);
    const key = item.selection ?? item.interest;
    selectionCounts.set(key, (selectionCounts.get(key) ?? 0) + 1);
  }

  const inquiries = recent.length;
  const reachedReplied = recent.filter((item) => {
    const s = statusOf(item);
    return s === "replied" || s === "confirmed" || s === "closed";
  }).length;
  const reachedConfirmed = recent.filter((item) => {
    const s = statusOf(item);
    return s === "confirmed" || s === "closed";
  }).length;

  let topSelection: FunnelStats["topSelection"] = null;
  let topCount = 0;
  for (const [key, count] of selectionCounts) {
    if (count > topCount) {
      topCount = count;
      topSelection = {
        label: labels[key] ?? key,
        count,
      };
    }
  }

  return {
    inquiries,
    replied,
    confirmed,
    closed,
    reachedReplied,
    reachedConfirmed,
    repliedRate: inquiries > 0 ? Math.round((reachedReplied / inquiries) * 100) : 0,
    confirmRate: inquiries > 0 ? Math.round((reachedConfirmed / inquiries) * 100) : 0,
    avgNights: inquiries > 0 ? Math.round((nightSum / inquiries) * 10) / 10 : 0,
    topSelection,
  };
}