import type { AdminBooking, BookingStatus } from "@/lib/api";

export function statusOf(booking: AdminBooking): BookingStatus {
  return booking.status ?? "new";
}

export function nightsBetween(start: string, end: string) {
  const ms = Date.parse(`${end}T00:00:00`) - Date.parse(`${start}T00:00:00`);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86_400_000)) : 0;
}

export function formatWhen(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

export function formatDateRange(checkIn: string, checkOut: string) {
  return `${checkIn} → ${checkOut}`;
}

export function whatsappHref(phone: string) {
  const digits = phone.replace(/[^\d]/g, "");
  return digits.length >= 8 ? `https://wa.me/${digits}` : null;
}

export const STATUS_STYLE: Record<BookingStatus, string> = {
  new: "bg-[var(--status-new-bg)] text-[var(--status-new-fg)]",
  replied: "bg-[var(--status-replied-bg)] text-[var(--status-replied-fg)]",
  confirmed: "bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]",
  closed: "bg-[var(--status-closed-bg)] text-[var(--status-closed-fg)]",
};
