"use client";

import type { ReactNode } from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  Copy,
  Link2,
  Mail,
  MessageCircle,
  Phone,
  User,
  Users,
  X,
} from "lucide-react";
import {
  BOOKING_STATUSES,
  createBookingGuestShare,
  fetchAdminBookingMessages,
  fetchAdminGuides,
  fetchAdminRoomsForSelection,
  fetchAdminTransport,
  getGuestSiteUrl,
  postAdminBookingMessage,
  updateBookingAssignment,
  type AdminBooking,
  type BookingStatus,
  type InquiryMessageAdmin,
  type ReplyChannel,
  type StayRoom,
  type TourGuide,
  type TransportVehicle,
  type TravelPackage,
} from "@/lib/api";
import { MmqrBooking } from "@/components/mmqr-booking";
import { StatusBadge } from "@/components/status-badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  buildInquiryMailBody,
  formatDateRange,
  formatWhen,
  nightsBetween,
  statusOf,
  whatsappHref,
} from "@/lib/format";
import { adminCopy } from "@/lib/ui-copy";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";

const BOOKING_STATUS_ITEMS = BOOKING_STATUSES.map((value) => ({
  value,
  label: value,
}));

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function notesPayload(notes: string) {
  // Always send a string so empty clears host notes on the API (omit = leave unchanged).
  return notes.trim();
}

export function InquiryDrawer({
  inquiry,
  labels,
  packages = [],
  readOnly = false,
  saving,
  deleting,
  onClose,
  onStatusChange,
  onDelete,
  onGuestShareCreated,
  matchedGuestId,
  onOpenGuest,
  onAssignmentSaved,
}: {
  inquiry: AdminBooking | null;
  labels: Record<string, string>;
  packages?: TravelPackage[];
  readOnly?: boolean;
  saving: boolean;
  deleting?: boolean;
  onClose: () => void;
  onStatusChange: (
    id: string,
    status: BookingStatus,
    hostItineraryNotes?: string,
    replyChannel?: ReplyChannel,
    options?: { confirmable?: boolean; depositRequested?: boolean },
  ) => void;
  onDelete?: (id: string) => void;
  onGuestShareCreated?: (id: string, token: string) => void;
  matchedGuestId?: string | null;
  onOpenGuest?: (guestId: string) => void;
  onAssignmentSaved?: (booking: AdminBooking) => void;
}) {
  const open = inquiry != null;
  const [hostNotes, setHostNotes] = useState("");
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [thread, setThread] = useState<InquiryMessageAdmin[]>([]);
  const [reply, setReply] = useState("");
  const [threadBusy, setThreadBusy] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [rooms, setRooms] = useState<StayRoom[]>([]);
  const [guides, setGuides] = useState<TourGuide[]>([]);
  const [vehicles, setVehicles] = useState<TransportVehicle[]>([]);
  const [assignRoomId, setAssignRoomId] = useState("");
  const [assignGuideId, setAssignGuideId] = useState("");
  const [assignVehicleId, setAssignVehicleId] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const viewerHint = adminCopy.viewerControlHint;
  useBodyScrollLock(open);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs form state with its inputs
    setHostNotes(inquiry?.hostItineraryNotes ?? "");
    setShareNote(null);
    setReply("");
    setThread([]);
    setThreadError(null);
    if (!inquiry?.id) return;
    void fetchAdminBookingMessages(inquiry.id)
      .then(setThread)
      .catch((err: unknown) => {
        setThread([]);
        setThreadError(err instanceof Error ? err.message : "Could not load thread");
      });
  }, [inquiry?.id, inquiry?.hostItineraryNotes]);

  useEffect(() => {
    if (!inquiry?.id) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs form state with its inputs
    setAssignRoomId(inquiry.roomId ?? "");
    setAssignGuideId(inquiry.guideId ?? "");
    setAssignVehicleId(inquiry.vehicleId ?? "");
    setAssignError(null);
    void Promise.all([
      fetchAdminRoomsForSelection(inquiry.selection, packages),
      fetchAdminGuides(),
      fetchAdminTransport(),
    ])
      .then(([r, g, v]) => {
        setRooms(r);
        setGuides(g);
        setVehicles(v);
      })
      .catch(() => {
        setRooms([]);
        setGuides([]);
        setVehicles([]);
      });
  }, [inquiry?.id, inquiry?.roomId, inquiry?.guideId, inquiry?.vehicleId, inquiry?.selection, packages]);

  function assignLabel(
    id: string | null | undefined,
    list: { id: string; name?: string; label?: string }[],
  ) {
    if (!id) return "—";
    const hit = list.find((item) => item.id === id);
    if (!hit) return id;
    return hit.name ?? hit.label ?? id;
  }

  const assignRoomItems = useMemo(() => {
    const items = [
      { value: "", label: "—" },
      ...rooms.map((room) => ({
        value: room.id,
        label: `${room.name} · ${room.staySlug}`,
      })),
    ];
    if (assignRoomId && !rooms.some((room) => room.id === assignRoomId)) {
      items.splice(1, 0, {
        value: assignRoomId,
        label: `Current · ${assignRoomId} (not in filtered list)`,
      });
    }
    return items;
  }, [rooms, assignRoomId]);

  const assignGuideItems = useMemo(() => {
    const items = [
      { value: "", label: "—" },
      ...guides.map((guide) => ({
        value: guide.id,
        label: guide.name,
      })),
    ];
    if (assignGuideId && !guides.some((guide) => guide.id === assignGuideId)) {
      items.splice(1, 0, {
        value: assignGuideId,
        label: `Current · ${assignGuideId} (not in list)`,
      });
    }
    return items;
  }, [guides, assignGuideId]);

  const assignVehicleItems = useMemo(() => {
    const items = [
      { value: "", label: "—" },
      ...vehicles.map((vehicle) => ({
        value: vehicle.id,
        label: vehicle.label,
      })),
    ];
    if (assignVehicleId && !vehicles.some((vehicle) => vehicle.id === assignVehicleId)) {
      items.splice(1, 0, {
        value: assignVehicleId,
        label: `Current · ${assignVehicleId} (not in list)`,
      });
    }
    return items;
  }, [vehicles, assignVehicleId]);

  async function saveAssignment() {
    if (!inquiry || readOnly) return;
    setAssignBusy(true);
    setAssignError(null);
    try {
      const updated = await updateBookingAssignment(inquiry.id, {
        roomId: assignRoomId || null,
        guideId: assignGuideId || null,
        vehicleId: assignVehicleId || null,
      });
      onAssignmentSaved?.(updated);
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : "Could not save assignment");
    } finally {
      setAssignBusy(false);
    }
  }

  useEffect(() => {
    if (open) {
      restoreFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const t = window.setTimeout(() => closeBtnRef.current?.focus(), 0);
      return () => window.clearTimeout(t);
    }
    restoreFocusRef.current?.focus();
    restoreFocusRef.current = null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trapRoot = panelRef.current;
    if (!trapRoot) return;
    const root = trapRoot;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const nodes = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null,
      );
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const quoteUrl =
    inquiry?.guestShareToken != null && inquiry.guestShareToken !== ""
      ? `${getGuestSiteUrl()}/share/quote/${inquiry.guestShareToken}`
      : null;

  function recordChannel(channel: ReplyChannel) {
    if (!inquiry || readOnly) return;
    onStatusChange(inquiry.id, statusOf(inquiry), notesPayload(hostNotes), channel);
  }

  function copyConfirmation() {
    if (!inquiry?.confirmationNumber) return;
    void navigator.clipboard
      .writeText(inquiry.confirmationNumber)
      .then(() => setShareNote(adminCopy.confirmationCopied))
      .catch(() => setShareNote(adminCopy.shareQuoteFailed));
  }

  const depositStatusKey = inquiry?.depositStatus ?? "none";
  const depositStatusLabel =
    adminCopy.depositStatusValues[depositStatusKey] ??
    inquiry?.depositStatus ??
    adminCopy.depositStatusValues.none;

  return (
    <>
      <div
        className={`fixed inset-0 z-40 bg-[var(--jade-deep)]/30 transition ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={adminCopy.inquiryDetailAria}
        aria-labelledby={titleId}
        aria-hidden={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-[var(--line)] bg-[color-mix(in_oklab,var(--mist)_35%,white)] transition-transform duration-200 ${
          open ? "translate-x-0 shadow-[-24px_0_60px_-28px_rgba(18,63,54,0.45)]" : "translate-x-full pointer-events-none"
        }`}
      >
        {inquiry ? (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] bg-white/80 px-5 py-4 backdrop-blur">
              <div className="min-w-0">
                <p
                  id={titleId}
                  className="font-[family-name:var(--font-display),serif] text-2xl text-[var(--jade-deep)]"
                >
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
                ref={closeBtnRef}
                type="button"
                onClick={onClose}
                className="admin-icon-btn"
                aria-label={adminCopy.closeAria}
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
              {statusOf(inquiry) !== "replied" &&
              statusOf(inquiry) !== "confirmed" &&
              statusOf(inquiry) !== "closed" ? (
                <button
                  type="button"
                  disabled={saving || readOnly}
                  title={readOnly ? viewerHint : undefined}
                  aria-disabled={readOnly}
                  onClick={() =>
                    onStatusChange(inquiry.id, "replied", notesPayload(hostNotes), "mark")
                  }
                  className="admin-btn admin-btn-ghost w-full border-[color-mix(in_oklab,var(--lagoon)_35%,transparent)] text-[var(--status-replied-fg)] disabled:opacity-60"
                >
                  <Check className="size-4" aria-hidden />
                  {adminCopy.markAsReplied}
                </button>
              ) : null}

              <div className="flex flex-col gap-1.5 text-xs font-medium text-[var(--ink-soft)]">
                {adminCopy.labelUpdateStatus}
                <Select
                  items={
                    BOOKING_STATUSES.includes(statusOf(inquiry))
                      ? BOOKING_STATUS_ITEMS
                      : [
                          { value: statusOf(inquiry), label: statusOf(inquiry) },
                          ...BOOKING_STATUS_ITEMS,
                        ]
                  }
                  value={statusOf(inquiry)}
                  disabled={saving || readOnly}
                  onValueChange={(value) => {
                    if (value == null) return;
                    onStatusChange(
                      inquiry.id,
                      value as BookingStatus,
                      notesPayload(hostNotes),
                    );
                  }}
                >
                  <SelectTrigger
                    className="capitalize disabled:opacity-60"
                    title={readOnly ? viewerHint : undefined}
                    aria-label={adminCopy.labelUpdateStatus}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {!BOOKING_STATUSES.includes(statusOf(inquiry)) ? (
                      <SelectItem value={statusOf(inquiry)} className="capitalize">
                        {statusOf(inquiry)}
                      </SelectItem>
                    ) : null}
                    {BOOKING_STATUS_ITEMS.map((item) => (
                      <SelectItem key={item.value} value={item.value} className="capitalize">
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4">
                <p className="admin-meta">{adminCopy.confirmationSection}</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] tracking-wide text-[var(--ink-soft)] uppercase">
                      {adminCopy.confirmationNumberLabel}
                    </p>
                    <p className="mt-1 text-sm font-medium text-[var(--ink)]">
                      {inquiry.confirmationNumber ?? adminCopy.confirmationNumberEmpty}
                    </p>
                    {inquiry.confirmationNumber ? (
                      <button
                        type="button"
                        className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[var(--jade)]"
                        onClick={copyConfirmation}
                      >
                        <Copy className="size-3" aria-hidden />
                        {adminCopy.copyConfirmation}
                      </button>
                    ) : null}
                  </div>
                  <div>
                    <p className="text-[11px] tracking-wide text-[var(--ink-soft)] uppercase">
                      {adminCopy.depositStatusLabel}
                    </p>
                    <p
                      className={`mt-1 inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${
                        depositStatusKey === "paid"
                          ? "bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]"
                          : depositStatusKey === "pending" || depositStatusKey === "requested"
                            ? "bg-[var(--status-new-bg)] text-[var(--status-new-fg)]"
                            : "bg-[var(--mist)] text-[var(--ink-soft)]"
                      }`}
                    >
                      {depositStatusLabel}
                    </p>
                    <p className="mt-2 text-[11px] tracking-wide text-[var(--ink-soft)] uppercase">
                      {adminCopy.depositAmountLabel}
                    </p>
                    <p className="mt-1 text-sm font-medium text-[var(--ink)]">
                      {inquiry.depositAmountUsd != null
                        ? `$${inquiry.depositAmountUsd}`
                        : adminCopy.depositAmountEmpty}
                    </p>
                  </div>
                </div>
                {statusOf(inquiry) === "confirmed" ? (
                  <p className="mt-3 text-xs text-[var(--ink-soft)]">{adminCopy.shareAfterConfirm}</p>
                ) : null}
                <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-[var(--ink)]">
                  <input
                    type="checkbox"
                    className="size-4 rounded border-[var(--line)]"
                    checked={Boolean(inquiry.confirmable)}
                    disabled={saving || readOnly}
                    onChange={(e) =>
                      onStatusChange(
                        inquiry.id,
                        statusOf(inquiry),
                        notesPayload(hostNotes),
                        undefined,
                        { confirmable: e.target.checked },
                      )
                    }
                  />
                  {adminCopy.confirmableLabel}
                </label>
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-[var(--ink)]">
                  <input
                    type="checkbox"
                    className="size-4 rounded border-[var(--line)]"
                    checked={Boolean(inquiry.depositRequested)}
                    disabled={saving || readOnly}
                    onChange={(e) =>
                      onStatusChange(
                        inquiry.id,
                        statusOf(inquiry),
                        notesPayload(hostNotes),
                        undefined,
                        { depositRequested: e.target.checked },
                      )
                    }
                  />
                  {adminCopy.depositRequestedLabel}
                </label>
                <MmqrBooking
                  key={inquiry.id}
                  booking={inquiry}
                  readOnly={readOnly}
                  disabled={saving}
                  onBookingUpdated={onAssignmentSaved}
                />
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4">
                <p className="admin-meta">{adminCopy.guestQuoteSection}</p>
                <p className="mt-1 text-sm text-[var(--ink-soft)]">
                  {quoteUrl ? adminCopy.guestQuoteCreated : adminCopy.guestQuoteNotCreated}
                </p>
                {quoteUrl ? (
                  <p className="mt-2 break-all rounded-lg border border-[var(--line)] bg-white/90 px-3 py-2 font-mono text-[11px] text-[var(--ink)]">
                    {quoteUrl}
                  </p>
                ) : null}
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost mt-3 w-full"
                  disabled={readOnly}
                  title={readOnly ? viewerHint : undefined}
                  aria-disabled={readOnly}
                  onClick={() => {
                    if (readOnly) return;
                    void createBookingGuestShare(inquiry.id)
                      .then((link) => {
                        onGuestShareCreated?.(inquiry.id, link.token);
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
                {shareNote ? (
                  <p className="mt-2 text-xs text-[var(--jade-deep)]" role="status">
                    {shareNote}
                  </p>
                ) : null}
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4">
                <p className="admin-meta">Ops assignment</p>
                <p className="mt-1 text-xs text-[var(--ink-soft)]">
                  Current: room {assignLabel(inquiry.roomId, rooms)} · guide{" "}
                  {assignLabel(inquiry.guideId, guides)} · vehicle{" "}
                  {assignLabel(inquiry.vehicleId, vehicles)}
                </p>
                {assignError ? (
                  <p className="admin-error-banner mt-2" role="alert">
                    {assignError}
                  </p>
                ) : null}
                <div className="mt-3 grid gap-2">
                  <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
                    Room
                    <Select
                      items={assignRoomItems}
                      value={assignRoomId}
                      onValueChange={(value) => {
                        if (value == null) return;
                        setAssignRoomId(value);
                      }}
                      disabled={readOnly || assignBusy}
                    >
                      <SelectTrigger aria-label="Assign room" className="disabled:opacity-60">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {assignRoomItems.map((item) => (
                          <SelectItem key={item.value || "__none__"} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
                    Guide
                    <Select
                      items={assignGuideItems}
                      value={assignGuideId}
                      onValueChange={(value) => {
                        if (value == null) return;
                        setAssignGuideId(value);
                      }}
                      disabled={readOnly || assignBusy}
                    >
                      <SelectTrigger aria-label="Assign guide" className="disabled:opacity-60">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {assignGuideItems.map((item) => (
                          <SelectItem key={item.value || "__none__"} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
                    Vehicle
                    <Select
                      items={assignVehicleItems}
                      value={assignVehicleId}
                      onValueChange={(value) => {
                        if (value == null) return;
                        setAssignVehicleId(value);
                      }}
                      disabled={readOnly || assignBusy}
                    >
                      <SelectTrigger aria-label="Assign vehicle" className="disabled:opacity-60">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {assignVehicleItems.map((item) => (
                          <SelectItem key={item.value || "__none__"} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {!readOnly ? (
                  <button
                    type="button"
                    disabled={assignBusy || saving}
                    className="admin-btn admin-btn-primary mt-3 w-full"
                    onClick={() => void saveAssignment()}
                  >
                    {assignBusy ? adminCopy.loading : "Save assignment"}
                  </button>
                ) : null}
              </div>

              {onOpenGuest && matchedGuestId ? (
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost w-full"
                  onClick={() => onOpenGuest(matchedGuestId)}
                >
                  <User className="size-4" aria-hidden />
                  {adminCopy.viewGuestProfile}
                </button>
              ) : onOpenGuest && inquiry.email ? (
                <p className="text-xs text-[var(--ink-soft)]">{adminCopy.matchGuestNone}</p>
              ) : null}

              <div className="rounded-xl border border-[var(--line)] bg-white/80 p-4">
                <div className="grid gap-3">
                  <DenseFact
                    label={adminCopy.labelStayTour}
                    value={
                      inquiry.selection
                        ? (labels[inquiry.selection] ?? inquiry.selection)
                        : inquiry.interest
                    }
                  />
                  <DenseFact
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
                    <DenseFact
                      label={adminCopy.labelGuests}
                      icon={<Users className="size-3.5" aria-hidden />}
                      value={inquiry.guests}
                    />
                    <DenseFact
                      label={adminCopy.labelEmail}
                      icon={<Mail className="size-3.5" aria-hidden />}
                      value={<span className="break-all">{inquiry.email}</span>}
                    />
                  </div>
                  {inquiry.phone ? (
                    <DenseFact
                      label={adminCopy.labelPhone}
                      icon={<Phone className="size-3.5" aria-hidden />}
                      value={inquiry.phone}
                    />
                  ) : null}
                  {inquiry.userId || inquiry.pointsAwarded || inquiry.discountUsd != null ? (
                    <DenseFact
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
                  title={readOnly ? viewerHint : undefined}
                  onChange={(e) => setHostNotes(e.target.value)}
                  onBlur={() => {
                    if (readOnly) return;
                    const next = notesPayload(hostNotes);
                    const prev = (inquiry.hostItineraryNotes ?? "").trim();
                    if (next === prev) return;
                    onStatusChange(inquiry.id, statusOf(inquiry), next);
                  }}
                  rows={3}
                  className="admin-input mt-1.5 resize-y"
                  placeholder={adminCopy.hostNotesPlaceholder}
                />
              </label>

              <div className="rounded-xl border border-[var(--line)] bg-white p-4">
                <p className="admin-meta">In-app thread</p>
                <ul className="mt-3 max-h-40 space-y-2 overflow-y-auto text-sm">
                  {thread.length === 0 ? (
                    <li className="text-[var(--ink-soft)]">No messages yet.</li>
                  ) : (
                    thread.map((item) => (
                      <li key={item.id}>
                        <span className="font-medium capitalize text-[var(--ink)]">{item.sender}</span>
                        <span className="text-[var(--ink-soft)]">
                          {" "}
                          · {item.createdAt.slice(0, 16)}
                        </span>
                        <p className="mt-0.5 whitespace-pre-wrap">{item.body}</p>
                      </li>
                    ))
                  )}
                </ul>
                {threadError ? (
                  <p className="admin-error-banner mt-2" role="alert">
                    {threadError}
                  </p>
                ) : null}
                {!readOnly ? (
                  <div className="mt-3 space-y-2">
                    <textarea
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      rows={2}
                      className="admin-input resize-y"
                      placeholder="Reply in-app…"
                    />
                    <button
                      type="button"
                      disabled={threadBusy || !reply.trim()}
                      className="admin-btn admin-btn-ghost"
                      onClick={() => {
                        if (!inquiry) return;
                        setThreadBusy(true);
                        setThreadError(null);
                        void postAdminBookingMessage(inquiry.id, reply.trim())
                          .then(() => fetchAdminBookingMessages(inquiry.id))
                          .then((next) => {
                            setThread(next);
                            setReply("");
                          })
                          .catch((err: unknown) => {
                            setThreadError(
                              err instanceof Error ? err.message : "Could not send reply",
                            );
                          })
                          .finally(() => setThreadBusy(false));
                      }}
                    >
                      Send reply
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-[var(--line)] bg-white/80 px-5 py-4 backdrop-blur">
              <a
                href={`mailto:${inquiry.email}?subject=${encodeURIComponent(adminCopy.mailSubjectInquiry)}&body=${encodeURIComponent(
                  buildInquiryMailBody(inquiry, labels, hostNotes),
                )}`}
                onClick={() => recordChannel("email")}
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
                  onClick={() => recordChannel("whatsapp")}
                  className="admin-btn admin-btn-ghost flex-1"
                >
                  <MessageCircle className="size-4" aria-hidden />
                  {adminCopy.whatsappCta}
                </a>
              ) : null}
              {onDelete ? (
                <button
                  type="button"
                  disabled={deleting || saving || readOnly}
                  title={readOnly ? viewerHint : undefined}
                  className="admin-btn admin-btn-danger w-full"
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

function DenseFact({
  label,
  value,
  icon,
}: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div>
      <p className="inline-flex items-center gap-1.5 text-[11px] tracking-wide text-[var(--ink-soft)] uppercase">
        {icon}
        {label}
      </p>
      <p className="mt-0.5 text-sm font-medium text-[var(--ink)]">{value}</p>
    </div>
  );
}
