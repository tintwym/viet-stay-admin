import { adminCopy } from "@/lib/ui-copy";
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

export function ageShort(iso: string) {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return "recent";
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

export function inquiryActivityHint(item: AdminBooking) {
  const status = statusOf(item);
  if (status === "new") {
    return adminCopy.activityNew(ageShort(item.createdAt));
  }
  if (item.repliedAt) {
    const channel =
      adminCopy.replyChannelLabel[item.replyChannel ?? "mark"] ??
      item.replyChannel ??
      "manually";
    return adminCopy.activityReplied(channel, ageShort(item.repliedAt));
  }
  const stamp = item.updatedAt ?? item.createdAt;
  return adminCopy.activityUpdated(ageShort(stamp));
}

export function buildInquiryMailBody(
  inquiry: AdminBooking,
  labels: Record<string, string>,
  hostNotes: string,
) {
  const first = inquiry.name.trim().split(/\s+/)[0] || "there";
  const stay = inquiry.selection
    ? labels[inquiry.selection] ?? inquiry.selection
    : inquiry.interest;
  const nights = nightsBetween(inquiry.checkIn, inquiry.checkOut);
  const lines = [
    `Hi ${first},`,
    "",
    "Thank you for your inquiry with An Việt.",
    "",
    `Stay / tour: ${stay}`,
    `Dates: ${formatDateRange(inquiry.checkIn, inquiry.checkOut)} (${nights} night${nights === 1 ? "" : "s"})`,
    `Guests: ${inquiry.guests}`,
  ];
  if (inquiry.message?.trim()) {
    lines.push("", "Your message:", inquiry.message.trim());
  }
  if (hostNotes.trim()) {
    lines.push("", "From your host:", hostNotes.trim());
  }
  lines.push("", "Warm regards,", "An Việt");
  return lines.join("\n");
}

export const STATUS_STYLE: Record<BookingStatus, string> = {
  new: "bg-[var(--status-new-bg)] text-[var(--status-new-fg)]",
  replied: "bg-[var(--status-replied-bg)] text-[var(--status-replied-fg)]",
  confirmed: "bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]",
  closed: "bg-[var(--status-closed-bg)] text-[var(--status-closed-fg)]",
  canceled: "bg-[var(--status-closed-bg)] text-[var(--status-closed-fg)]",
};
