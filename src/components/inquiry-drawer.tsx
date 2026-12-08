"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { CalendarDays, Link2, Mail, MessageCircle, Phone, Users, X } from "lucide-react";
import { createBookingGuestShare, getGuestSiteUrl } from "@/lib/api";
import { StatusBadge } from "@/components/status-badge";
import {
  formatDateRange,
  formatWhen,
  nightsBetween,
  statusOf,
  whatsappHref,
} from "@/lib/format";
import { BOOKING_STATUSES, type AdminBooking, type BookingStatus } from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";

export function InquiryDrawer({
  inquiry,
  labels,
  readOnly = false,
  saving,
  deleting,
  onClose,
  onStatusChange,
  onDelete,
}: {
  inquiry: AdminBooking | null;
  labels: Record<string, string>;
  readOnly?: boolean;
  saving: boolean;
  deleting?: boolean;
  onClose: () => void;
  onStatusChange: (id: string, status: BookingStatus, hostItineraryNotes?: string) => void;
  onDelete?: (id: string) => void;
}) {
  const open = inquiry != null;
  const [hostNotes, setHostNotes] = useState("");
  const [shareNote, setShareNote] = useState<string | null>(null);

  useEffect(() => {
    setHostNotes(inquiry?.hostItineraryNotes ?? "");
    setShareNote(null);
  }, [inquiry?.id, inquiry?.hostItineraryNotes]);

  return (
    <>
      <div
        className={`fixed inset-0 z-40 bg-[var(--jade-deep)]/30 transition ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={onClose}
        aria-hidden={!open}
      />
      <aside
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-[var(--line)] bg-[color-mix(in_oklab,var(--mist)_35%,white)] shadow-[-24px_0_60px_-28px_rgba(18,63,54,0.45)] transition-transform duration-200 ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
        aria-hidden={!open}
        aria-label={adminCopy.inquiryDetailAria}
      >
        {inquiry ? (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] bg-white/80 px-5 py-4 backdrop-blur">
              <div className="min-w-0">
                <p className="font-[family-name:var(--font-display),serif] text-2xl text-[var(--jade-deep)]">
                  {inquiry.name}
                </p>
                <p className="mt-1 text-xs text-[var(--ink-soft)]">
                  {formatWhen(inquiry.createdAt)} · {inquiry.id}
                </p>
                <div className="mt-2">
                  <StatusBadge status={statusOf(inquiry)} />
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--line)] p-2 text-[var(--ink-soft)] hover:bg-[var(--mist)]"
                aria-label={adminCopy.closeAria}
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
              <label className="block text-xs font-medium text-[var(--ink-soft)]">
                {adminCopy.labelUpdateStatus}
                <select
                  value={statusOf(inquiry)}
                  disabled={saving || readOnly}
                  onChange={(e) =>
                    onStatusChange(
                      inquiry.id,
                      e.target.value as BookingStatus,
                      hostNotes.trim() || undefined,
                    )
                  }
                  className="admin-input mt-1.5 capitalize disabled:opacity-60"
                >
                  {BOOKING_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid gap-3">
                <Fact
                  label={adminCopy.labelStayTour}
                  value={
                    inquiry.selection
                      ? labels[inquiry.selection] ?? inquiry.selection
                      : inquiry.interest
                  }
                />
                <Fact
                  label={adminCopy.labelDates}
                  icon={<CalendarDays className="size-3.5" aria-hidden />}
                  value={
                    <>
                      {formatDateRange(inquiry.checkIn, inquiry.checkOut)}
                      <span className="font-normal text-[var(--ink-soft)]">
                        {" "}
                        {adminCopy.nightsSuffix(nightsBetween(inquiry.checkIn, inquiry.checkOut))}
                      </span>
                    </>
                  }
                />
                <div className="grid grid-cols-2 gap-3">
                  <Fact
                    label={adminCopy.labelGuests}
                    icon={<Users className="size-3.5" aria-hidden />}
                    value={inquiry.guests}
                  />
                  <Fact
                    label={adminCopy.labelEmail}
                    icon={<Mail className="size-3.5" aria-hidden />}
                    value={<span className="break-all">{inquiry.email}</span>}
                  />
                </div>
                {inquiry.phone ? (
                  <Fact
                    label={adminCopy.labelPhone}
                    icon={<Phone className="size-3.5" aria-hidden />}
                    value={inquiry.phone}
                  />
                ) : null}
                {inquiry.userId || inquiry.pointsAwarded || inquiry.discountUsd != null ? (
                  <Fact
                    label={adminCopy.labelLoyalty}
                    value={
                      <>
                        {inquiry.userId ? (
                          <span className="block break-all">
                            {adminCopy.loyaltyUser(inquiry.userId)}
                          </span>
                        ) : null}
                        {inquiry.pointsAwarded ? (
                          <span className="block">
                            {adminCopy.loyaltyPoints(inquiry.pointsAwarded)}
                          </span>
                        ) : null}
                        {inquiry.discountUsd != null ? (
                          <span className="block">
                            {adminCopy.loyaltyRedeem(inquiry.discountUsd)}
                          </span>
                        ) : null}
                      </>
                    }
                  />
                ) : null}
              </div>

              {inquiry.message ? (
                <div className="rounded-xl border border-[var(--line)] bg-white p-4">
                  <p className="admin-meta">{adminCopy.labelMessage}</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">
                    {inquiry.message}
                  </p>
                </div>
              ) : null}

              <label className="block text-xs font-medium text-[var(--ink-soft)]">
                {adminCopy.hostNotesLabel}
                <textarea
                  value={hostNotes}
                  disabled={saving || readOnly}
                  readOnly={readOnly}
                  onChange={(e) => setHostNotes(e.target.value)}
                  onBlur={() => {
                    if (readOnly) return;
                    onStatusChange(inquiry.id, statusOf(inquiry), hostNotes.trim() || undefined);
                  }}
                  rows={3}
                  className="admin-input mt-1.5 resize-y"
                  placeholder={adminCopy.hostNotesPlaceholder}
                />
              </label>
              {shareNote ? (
                <p className="text-xs text-[var(--jade-deep)]">{shareNote}</p>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2 border-t border-[var(--line)] bg-white/80 px-5 py-4 backdrop-blur">
              <button
                type="button"
                className="admin-btn admin-btn-ghost w-full"
                disabled={readOnly}
                onClick={() => {
                  if (readOnly) return;
                  void createBookingGuestShare(inquiry.id)
                    .then((link) => {
                      const url = `${getGuestSiteUrl()}${link.path}`;
                      return navigator.clipboard.writeText(url);
                    })
                    .then(() => setShareNote(adminCopy.shareQuoteCopied))
                    .catch(() => setShareNote(adminCopy.shareQuoteFailed));
                }}
              >
                <Link2 className="size-4" aria-hidden />
                {adminCopy.copyGuestQuoteLink}
              </button>
              <a
                href={`mailto:${inquiry.email}?subject=${encodeURIComponent(adminCopy.mailSubjectInquiry)}`}
                className="admin-btn admin-btn-primary flex-1"
              >
                <Mail className="size-4" aria-hidden />
                {adminCopy.emailCta}
              </a>
              {inquiry.phone && whatsappHref(inquiry.phone) ? (
                <a
                  href={whatsappHref(inquiry.phone)!}
                  target="_blank"
                  rel="noreferrer"
                  className="admin-btn admin-btn-ghost flex-1"
                >
                  <MessageCircle className="size-4" aria-hidden />
                  {adminCopy.whatsappCta}
                </a>
              ) : null}
              {onDelete ? (
                <button
                  type="button"
                  disabled={deleting || saving}
                  className="admin-btn w-full border-red-200 bg-red-50 text-red-800 hover:bg-red-100 disabled:opacity-60"
                  onClick={() => {
                    if (window.confirm(adminCopy.deleteConfirm(inquiry.name))) {
                      onDelete(inquiry.id);
                    }
                  }}
                >
                  {deleting ? adminCopy.deleting : adminCopy.deleteInquiry}
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </aside>
    </>
  );
}

function Fact({
  label,
  value,
  icon,
}: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-white/80 p-3">
      <p className="inline-flex items-center gap-1.5 text-[11px] tracking-wide text-[var(--ink-soft)] uppercase">
        {icon}
        {label}
      </p>
      <p className="mt-1 text-sm font-medium text-[var(--ink)]">{value}</p>
    </div>
  );
}
