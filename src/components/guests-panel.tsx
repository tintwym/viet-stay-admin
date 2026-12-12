"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  adjustGuestPoints,
  type AdminBooking,
  type GuestProfile,
  type Redemption,
  updateRedemption,
} from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";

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
  const highlightRef = useRef<HTMLTableRowElement | null>(null);

  const inquiriesByEmail = useMemo(() => {
    const map = new Map<string, number>();
    for (const booking of bookings) {
      const key = emailKey(booking.email);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [bookings]);

  const guestById = useMemo(() => {
    const map = new Map<string, GuestProfile>();
    for (const guest of guests) map.set(guest.id, guest);
    return map;
  }, [guests]);

  useEffect(() => {
    if (!highlightGuestId) return;
    highlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => onClearHighlight?.(), 4000);
    return () => window.clearTimeout(timer);
  }, [highlightGuestId, onClearHighlight]);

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

      <section className="admin-panel overflow-hidden">
        <div className="admin-panel-head">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {adminCopy.guestsTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.guestsHint}</p>
        </div>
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
              {guests.map((guest) => (
                <tr
                  key={guest.id}
                  ref={highlightGuestId === guest.id ? highlightRef : undefined}
                  className={`border-t border-[var(--line)] ${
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
                          onClick={() => onOpenInquiriesForEmail?.(guest.email)}
                        >
                          {adminCopy.guestInquiries(count)}
                        </button>
                      );
                    })()}
                  </td>
                </tr>
              ))}
              {guests.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-[var(--ink-soft)]">
                    {adminCopy.guestsEmpty}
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
    </div>
  );
}
