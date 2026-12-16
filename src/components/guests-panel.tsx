"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  adjustGuestPoints,
  type AdminBooking,
  type GuestProfile,
  type Redemption,
  updateRedemption,
} from "@/lib/api";
import { formatWhen, statusOf } from "@/lib/format";
import { adminCopy } from "@/lib/ui-copy";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { ModuleHeader } from "@/components/module-header";
import { StatusBadge } from "@/components/status-badge";
import { downloadCsv, guestsToCsv } from "@/lib/csv-export";

function emailKey(email: string) {
  return email.trim().toLowerCase();
}

export function GuestsPanel({
  guests,
  bookings,
  redemptions,
  highlightGuestId,
  readOnly = false,
  onChanged,
  onOpenInquiriesForEmail,
  onOpenInquiry,
  onClearHighlight,
}: {
  guests: GuestProfile[];
  bookings: AdminBooking[];
  redemptions: Redemption[];
  highlightGuestId?: string | null;
  readOnly?: boolean;
  onChanged: () => void;
  onOpenInquiriesForEmail?: (email: string) => void;
  onOpenInquiry?: (id: string) => void;
  onClearHighlight?: () => void;
}) {
  const [deltaById, setDeltaById] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detailGuestId, setDetailGuestId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const highlightRef = useRef<HTMLTableRowElement | null>(null);

  const filteredGuests = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return guests;
    return guests.filter(
      (guest) =>
        guest.name.toLowerCase().includes(q) ||
        guest.email.toLowerCase().includes(q) ||
        (guest.phone ?? "").toLowerCase().includes(q),
    );
  }, [guests, query]);

  const guestById = useMemo(() => {
    const map = new Map<string, GuestProfile>();
    for (const guest of guests) map.set(guest.id, guest);
    return map;
  }, [guests]);

  const detailGuest = detailGuestId ? (guestById.get(detailGuestId) ?? null) : null;
  useBodyScrollLock(detailGuest != null);

  const inquiriesByEmail = useMemo(() => {
    const map = new Map<string, number>();
    for (const booking of bookings) {
      const key = emailKey(booking.email);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [bookings]);

  const guestInquiries = useMemo(() => {
    if (!detailGuest) return [];
    const key = emailKey(detailGuest.email);
    return bookings
      .filter((b) => emailKey(b.email) === key)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [bookings, detailGuest]);

  const guestRedemptions = useMemo(() => {
    if (!detailGuest) return [];
    return redemptions
      .filter((r) => r.userId === detailGuest.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [redemptions, detailGuest]);

  useEffect(() => {
    if (!highlightGuestId) return;
    setQuery("");
  }, [highlightGuestId]);

  useEffect(() => {
    if (!highlightGuestId || query.trim()) return;
    highlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => onClearHighlight?.(), 4000);
    return () => window.clearTimeout(timer);
  }, [highlightGuestId, query, onClearHighlight]);

  async function onAdjust(event: FormEvent, id: string) {
    event.preventDefault();
    if (readOnly) return;
    const delta = Number(deltaById[id] ?? "0");
    if (!delta) return;
    setBusy(id);
    setError(null);
    try {
      await adjustGuestPoints(id, delta, "Admin dashboard adjustment");
      setDeltaById((prev) => ({ ...prev, [id]: "" }));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Adjust failed");
    } finally {
      setBusy(null);
    }
  }

  async function onRedeem(id: string, status: "approved" | "rejected") {
    if (readOnly) return;
    setBusy(id);
    setError(null);
    try {
      await updateRedemption(id, status);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="admin-rise space-y-6">
      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      <ModuleHeader
        title={adminCopy.guestsTitle}
        description={adminCopy.guestsHint}
        searchQuery={query}
        onSearchChange={setQuery}
        searchPlaceholder="Search name, email, phone…"
        onExportCsv={() =>
          downloadCsv(
            `anviet-guests-${new Date().toISOString().slice(0, 10)}.csv`,
            guestsToCsv(filteredGuests),
          )
        }
      />

      <section className="admin-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[var(--mist)]/80 text-[11px] tracking-wide text-[var(--ink-soft)] uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">{adminCopy.guestColGuest}</th>
                <th className="px-4 py-3 font-medium">{adminCopy.guestColPoints}</th>
                <th className="px-4 py-3 font-medium">{adminCopy.guestColAdjust}</th>
                <th className="px-4 py-3 font-medium">{adminCopy.guestColInquiries}</th>
              </tr>
            </thead>
            <tbody>
              {filteredGuests.map((guest) => (
                <tr
                  key={guest.id}
                  ref={highlightGuestId === guest.id ? highlightRef : undefined}
                  role="button"
                  tabIndex={0}
                  onClick={() => setDetailGuestId(guest.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setDetailGuestId(guest.id);
                    }
                  }}
                  className={`cursor-pointer border-t border-[var(--line)] hover:bg-[var(--mist)]/50 ${
                    highlightGuestId === guest.id
                      ? "bg-[color-mix(in_oklab,var(--jade)_12%,white)]"
                      : ""
                  }`}
                >
                  <td className="px-4 py-3">
                    <p className="font-medium text-[var(--ink)]">{guest.name}</p>
                    <p className="text-xs text-[var(--ink-soft)]">{guest.email}</p>
                    {guest.phone ? (
                      <p className="text-xs text-[var(--ink-soft)]">{guest.phone}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 font-[family-name:var(--font-display),serif] text-lg tabular-nums text-[var(--jade-deep)]">
                    {guest.pointsBalance}
                  </td>
                  <td className="px-4 py-3">
                    <form
                      className="flex items-center gap-2"
                      onClick={(event) => event.stopPropagation()}
                      onSubmit={(event) => void onAdjust(event, guest.id)}
                    >
                      <input
                        type="number"
                        className="admin-input w-24"
                        placeholder="+/-"
                        disabled={readOnly}
                        title={readOnly ? adminCopy.viewerControlHint : undefined}
                        value={deltaById[guest.id] ?? ""}
                        onChange={(event) =>
                          setDeltaById((prev) => ({ ...prev, [guest.id]: event.target.value }))
                        }
                      />
                      <button
                        type="submit"
                        disabled={readOnly || busy === guest.id}
                        title={readOnly ? adminCopy.viewerControlHint : undefined}
                        className="admin-btn admin-btn-primary h-9 px-3 text-xs"
                      >
                        {adminCopy.savePoints}
                      </button>
                    </form>
                  </td>
                  <td className="px-4 py-3">
                    {(() => {
                      const count = inquiriesByEmail.get(emailKey(guest.email)) ?? 0;
                      if (count === 0) {
                        return <span className="text-xs text-[var(--ink-soft)]">—</span>;
                      }
                      return (
                        <button
                          type="button"
                          className="text-left text-xs font-medium text-[var(--jade)] hover:text-[var(--jade-deep)]"
                          onClick={(event) => {
                            event.stopPropagation();
                            onOpenInquiriesForEmail?.(guest.email);
                          }}
                        >
                          {adminCopy.guestInquiries(count)}
                        </button>
                      );
                    })()}
                  </td>
                </tr>
              ))}
              {filteredGuests.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-[var(--ink-soft)]">
                    {guests.length === 0 ? adminCopy.guestsEmpty : "No guests match this search."}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="admin-panel overflow-hidden">
        <div className="admin-panel-head">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {adminCopy.redemptionsTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.redemptionsHint}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[var(--mist)]/80 text-[11px] tracking-wide text-[var(--ink-soft)] uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">{adminCopy.redemptionColRequest}</th>
                <th className="px-4 py-3 font-medium">{adminCopy.redemptionColStatus}</th>
                <th className="px-4 py-3 font-medium">{adminCopy.redemptionColAction}</th>
              </tr>
            </thead>
            <tbody>
              {redemptions.map((item) => {
                const guest = guestById.get(item.userId);
                return (
                  <tr key={item.id} className="border-t border-[var(--line)]">
                    <td className="px-4 py-3">
                      <p className="font-medium">
                        {item.points} pts · ~${item.discountUsd ?? "?"}
                      </p>
                      <p className="text-xs text-[var(--ink-soft)]">
                        {guest
                          ? `${guest.name} · ${guest.email}`
                          : adminCopy.redemptionGuestUnknown}
                        {item.note ? ` · ${item.note}` : ""}
                      </p>
                      {item.bookingId && onOpenInquiry ? (
                        <button
                          type="button"
                          className="mt-1 text-xs font-medium text-[var(--jade)] hover:text-[var(--jade-deep)]"
                          onClick={() => onOpenInquiry(item.bookingId!)}
                        >
                          {adminCopy.openLinkedInquiry}
                        </button>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 capitalize">{item.status}</td>
                    <td className="px-4 py-3">
                      {item.status === "pending" ? (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={readOnly || busy === item.id}
                            title={readOnly ? adminCopy.viewerControlHint : undefined}
                            onClick={() => void onRedeem(item.id, "approved")}
                            className="admin-btn admin-btn-primary h-8 px-3 text-xs"
                          >
                            {adminCopy.approveRedemption}
                          </button>
                          <button
                            type="button"
                            disabled={readOnly || busy === item.id}
                            title={readOnly ? adminCopy.viewerControlHint : undefined}
                            onClick={() => void onRedeem(item.id, "rejected")}
                            className="admin-btn admin-btn-ghost h-8 px-3 text-xs"
                          >
                            {adminCopy.rejectRedemption}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--ink-soft)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {redemptions.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-10 text-center text-[var(--ink-soft)]">
                    {adminCopy.redemptionsEmpty}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <div
        className={`fixed inset-0 z-40 bg-[var(--jade-deep)]/30 transition ${
          detailGuest ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={() => setDetailGuestId(null)}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Guest detail"
        aria-hidden={!detailGuest}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-[var(--line)] bg-[color-mix(in_oklab,var(--mist)_35%,white)] shadow-[-24px_0_60px_-28px_rgba(18,63,54,0.45)] transition-transform duration-200 ${
          detailGuest ? "translate-x-0" : "translate-x-full pointer-events-none"
        }`}
      >
        {detailGuest ? (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] bg-white/80 px-5 py-4 backdrop-blur">
              <div className="min-w-0">
                <p className="font-[family-name:var(--font-display),serif] text-2xl text-[var(--jade-deep)]">
                  {detailGuest.name}
                </p>
                <p className="mt-1 break-all text-sm text-[var(--ink-soft)]">{detailGuest.email}</p>
                {detailGuest.phone ? (
                  <p className="text-sm text-[var(--ink-soft)]">{detailGuest.phone}</p>
                ) : null}
                <p className="mt-2 font-[family-name:var(--font-display),serif] text-xl tabular-nums text-[var(--jade-deep)]">
                  {detailGuest.pointsBalance} pts
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailGuestId(null)}
                className="admin-icon-btn"
                aria-label={adminCopy.closeAria}
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
              <div className="rounded-xl border border-[var(--line)] bg-white/80 p-4">
                <p className="admin-meta">Inquiries</p>
                {guestInquiries.length === 0 ? (
                  <p className="mt-2 text-sm text-[var(--ink-soft)]">No inquiries for this email.</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {guestInquiries.map((booking) => (
                      <li
                        key={booking.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--ink)]">
                            {booking.checkIn} → {booking.checkOut}
                          </p>
                          <p className="text-xs text-[var(--ink-soft)]">
                            {formatWhen(booking.createdAt)}
                          </p>
                          <StatusBadge status={statusOf(booking)} />
                        </div>
                        {onOpenInquiry ? (
                          <button
                            type="button"
                            className="admin-btn admin-btn-ghost h-8 px-3 text-xs"
                            onClick={() => onOpenInquiry(booking.id)}
                          >
                            Open
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-white/80 p-4">
                <p className="admin-meta">Points & redemptions</p>
                <p className="mt-1 text-sm text-[var(--ink-soft)]">
                  {guestRedemptions.length} record
                  {guestRedemptions.length === 1 ? "" : "s"}
                  {guestRedemptions.length > 0
                    ? ` · ${guestRedemptions.reduce((sum, r) => sum + r.points, 0)} pts total`
                    : ""}
                </p>
                {guestRedemptions.length > 0 ? (
                  <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto text-sm">
                    {guestRedemptions.map((item) => (
                      <li key={item.id} className="border-b border-[var(--line)] pb-2 last:border-0">
                        <span className="font-medium">
                          {item.points} pts · ~${item.discountUsd ?? "?"}
                        </span>
                        <span className="ml-2 capitalize text-[var(--ink-soft)]">{item.status}</span>
                        <p className="text-xs text-[var(--ink-soft)]">
                          {formatWhen(item.createdAt)}
                          {item.note ? ` · ${item.note}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          </>
        ) : null}
      </aside>
    </div>
  );
}
