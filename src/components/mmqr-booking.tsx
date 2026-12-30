"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  fetchBookingMmqr,
  reviewBookingMmqr,
  setBookingMmqrAmount,
  type AdminBooking,
  type MmqrAdminView,
  type MmqrPayment,
} from "@/lib/api";
import { formatWhen, statusOf } from "@/lib/format";
import { formatMmk } from "@/lib/payment-image";
import { MANUAL_PAYMENTS } from "@/lib/payment-methods";

export const MMQR_STATUS_LABELS: Record<MmqrPayment["status"], string> = {
  awaiting: "Awaiting payment",
  review: "Needs review",
  rejected: "Proof rejected",
  paid: "Paid",
};

/** Status label that accounts for bookings paid by card or closed. */
export function mmqrStatusLabel(payment: MmqrPayment, booking: AdminBooking | undefined) {
  if (booking && payment.status !== "paid") {
    if (booking.depositStatus === "paid") return "Paid by card";
    const status = statusOf(booking);
    if (status === "closed" || status === "canceled") return "Booking closed";
    if (!booking.depositRequested) return "Deposit not requested";
  }
  return MMQR_STATUS_LABELS[payment.status];
}

export function MmqrBooking({
  booking,
  readOnly,
  disabled,
  onBookingUpdated,
}: {
  booking: AdminBooking;
  readOnly: boolean;
  disabled: boolean;
  onBookingUpdated?: (booking: AdminBooking) => void;
}) {
  const [view, setView] = useState<MmqrAdminView | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { id, depositRequested, depositStatus } = booking;

  useEffect(() => {
    let active = true;
    fetchBookingMmqr(id)
      .then((next) => {
        if (!active) return;
        setView(next);
        const value = next.payment?.amountMmk ?? next.suggestedMmk;
        setAmount(value > 0 ? String(value) : "");
        setError(null);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load MMQR payment");
      });
    return () => {
      active = false;
    };
  }, [id, depositRequested, depositStatus]);

  async function run(action: () => Promise<MmqrAdminView>) {
    setBusy(true);
    setError(null);
    try {
      const next = await action();
      setView(next);
      setConfirming(false);
      setRejecting(false);
      setReason("");
      onBookingUpdated?.(next.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update MMQR payment");
    } finally {
      setBusy(false);
    }
  }

  function onSaveAmount(event: FormEvent) {
    event.preventDefault();
    const value = Number(amount.replace(/[,\s]/g, ""));
    if (!Number.isInteger(value) || value < 1 || value > 1_000_000_000) {
      setError("Enter a whole MMK amount");
      return;
    }
    void run(() => setBookingMmqrAmount(id, value));
  }

  const payment = view?.payment ?? null;
  const status = statusOf(booking);
  const closed = status === "closed" || status === "canceled";
  const paid = depositStatus === "paid" || payment?.status === "paid";
  const locked = busy || disabled || readOnly;
  const canEditAmount = Boolean(view?.configured) && !closed && !paid && payment?.status !== "review";

  // With manual payments off, only an MMQR proof submitted earlier can still be reviewed.
  if (!MANUAL_PAYMENTS && payment?.status !== "review") return null;

  if (!view) {
    return error ? (
      <p className="mt-3 text-xs text-red-700" role="alert">
        {error}
      </p>
    ) : null;
  }

  if (!view.configured && !payment) {
    return (
      <p className="mt-3 border-t border-[var(--line)] pt-3 text-xs text-[var(--ink-soft)]">
        To accept MMQR, set it up in Finance.
      </p>
    );
  }

  return (
    <div className="mt-4 border-t border-[var(--line)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="admin-meta">MMQR deposit</p>
        {payment ? (
          <span
            className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${
              payment.status === "paid"
                ? "bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]"
                : mmqrStatusLabel(payment, booking) === "Needs review"
                  ? "bg-[var(--status-new-bg)] text-[var(--status-new-fg)]"
                  : "bg-[var(--mist)] text-[var(--ink-soft)]"
            }`}
          >
            {mmqrStatusLabel(payment, booking)}
          </span>
        ) : null}
      </div>

      {payment ? (
        <div className="mt-2 text-sm text-[var(--ink)]">
          <p className="font-semibold">{formatMmk(payment.amountMmk)}</p>
          <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
            Reference <span className="font-mono text-[var(--ink)]">{payment.reference}</span>
            {payment.mmkPerUsd > 0 ? ` · rate ${payment.mmkPerUsd.toLocaleString("en-US")} MMK/USD` : ""}
          </p>
        </div>
      ) : null}

      {payment && !depositRequested && !paid ? (
        <p className="mt-2 text-xs text-[var(--ink-soft)]">Hidden from the guest until a deposit is requested.</p>
      ) : null}

      {canEditAmount && !readOnly ? (
        <form onSubmit={onSaveAmount} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="min-w-40 flex-1 text-xs font-medium text-[var(--ink-soft)]">
            Amount (MMK)
            <input
              className="admin-input mt-1"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="200000"
            />
          </label>
          <button type="submit" className="admin-btn admin-btn-ghost" disabled={locked}>
            {payment ? "Update amount" : "Request MMQR deposit"}
          </button>
        </form>
      ) : null}

      {payment?.transactionId ? (
        <div className="mt-3 text-sm text-[var(--ink)]">
          <p className="text-[11px] tracking-wide text-[var(--ink-soft)] uppercase">Transaction ID</p>
          <p className="mt-0.5 font-mono break-all">{payment.transactionId}</p>
          {payment.submittedAt ? (
            <p className="text-xs text-[var(--ink-soft)]">Submitted {formatWhen(payment.submittedAt)}</p>
          ) : null}
        </div>
      ) : null}

      {view.proofImage ? (
        <button
          type="button"
          className="mt-2 block w-full"
          aria-expanded={zoom}
          aria-label={zoom ? "Shrink transfer screenshot" : "Enlarge transfer screenshot"}
          onClick={() => setZoom((value) => !value)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={view.proofImage}
            alt="Guest transfer screenshot"
            className={`rounded-lg border border-[var(--line)] bg-white object-contain ${zoom ? "w-full" : "max-h-64"}`}
          />
        </button>
      ) : null}

      {payment?.rejectReason ? (
        <p className="mt-2 text-xs text-red-700">Rejected: {payment.rejectReason}</p>
      ) : null}
      {payment?.reviewedBy && payment.reviewedAt ? (
        <p className="mt-2 text-xs text-[var(--ink-soft)]">
          Reviewed by {payment.reviewedBy} · {formatWhen(payment.reviewedAt)}
        </p>
      ) : null}

      {payment && !paid && !closed && depositRequested && !readOnly ? (
        <div className="mt-3 space-y-2">
          {confirming ? (
            <div className="rounded-lg border border-[var(--line)] bg-white p-3">
              <p className="text-sm text-[var(--ink)]">
                Confirm {formatMmk(payment.amountMmk)} arrived in your wallet?
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="admin-btn admin-btn-primary"
                  disabled={locked}
                  onClick={() => void run(() => reviewBookingMmqr(id, "approve"))}
                >
                  Yes, mark paid
                </button>
                <button type="button" className="admin-btn admin-btn-ghost" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : rejecting ? (
            <form
              className="rounded-lg border border-[var(--line)] bg-white p-3"
              onSubmit={(event) => {
                event.preventDefault();
                void run(() => reviewBookingMmqr(id, "reject", reason.trim() || undefined));
              }}
            >
              <label className="block text-xs font-medium text-[var(--ink-soft)]">
                Reason shown to guest (optional)
                <input
                  className="admin-input mt-1"
                  value={reason}
                  maxLength={300}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="submit" className="admin-btn admin-btn-danger" disabled={locked}>
                  Reject proof
                </button>
                <button type="button" className="admin-btn admin-btn-ghost" onClick={() => setRejecting(false)}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              <p className="text-xs text-[var(--ink-soft)]">
                Check your wallet balance before marking this paid.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="admin-btn admin-btn-primary"
                  disabled={locked}
                  onClick={() => setConfirming(true)}
                >
                  Mark as Paid
                </button>
                {payment.status === "review" ? (
                  <button
                    type="button"
                    className="admin-btn admin-btn-ghost"
                    disabled={locked}
                    onClick={() => setRejecting(true)}
                  >
                    Reject
                  </button>
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}

      {error ? (
        <p className="mt-2 text-xs text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
