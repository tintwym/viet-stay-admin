"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { mmqrStatusLabel } from "@/components/mmqr-booking";
import {
  fetchMmqrPayments,
  fetchMmqrSettings,
  getAdminRole,
  updateMmqrSettings,
  type AdminBooking,
  type MmqrPayment,
  type MmqrSettings,
} from "@/lib/api";
import { formatMmk, PAYMENT_IMAGE_ACCEPT, preparePaymentImage } from "@/lib/payment-image";

export function MmqrPanel({
  bookings,
  readOnly = false,
  onOpenInquiry,
  reviewOnly = false,
}: {
  bookings: AdminBooking[];
  readOnly?: boolean;
  onOpenInquiry?: (id: string) => void;
  /** Lists only proofs awaiting review and hides the setup controls. */
  reviewOnly?: boolean;
}) {
  const [settings, setSettings] = useState<MmqrSettings | null>(null);
  const [rate, setRate] = useState("");
  const [payments, setPayments] = useState<MmqrPayment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const role = getAdminRole();
  const canEdit = !readOnly && (role == null || role === "owner");

  const loadPayments = useCallback(() => {
    fetchMmqrPayments()
      .then(setPayments)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load MMQR payments"));
  }, []);

  useEffect(() => {
    if (reviewOnly) return;
    fetchMmqrSettings()
      .then((next) => {
        setSettings(next);
        setRate(next.mmkPerUsd > 0 ? String(next.mmkPerUsd) : "");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load MMQR settings"));
  }, [reviewOnly]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments, bookings]);

  function patch(next: Partial<MmqrSettings>) {
    setSaved(false);
    setSettings((current) => (current ? { ...current, ...next } : current));
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      patch({ qrImage: await preparePaymentImage(file) });
    } catch {
      setError("Choose a PNG, JPEG, or WebP image");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (!settings) return;
    const mmkPerUsd = rate.trim() ? Number(rate.replace(/[,\s]/g, "")) : 0;
    if (!Number.isInteger(mmkPerUsd) || mmkPerUsd < 0 || mmkPerUsd > 100_000) {
      setError("Enter a whole MMK rate up to 100,000");
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      setSettings(await updateMmqrSettings({ ...settings, mmkPerUsd }));
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save MMQR settings");
    } finally {
      setBusy(false);
    }
  }

  const byId = new Map(bookings.map((booking) => [booking.id, booking]));
  const needsReview = (payment: MmqrPayment) =>
    payment.status === "review" && mmqrStatusLabel(payment, byId.get(payment.bookingId)) === "Needs review";
  const pending = payments.filter(needsReview).length;
  const shown = reviewOnly ? payments.filter((payment) => payment.status === "review") : payments;

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--ink)]">
            MMQR deposits{pending > 0 ? ` · ${pending} to review` : ""}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            {reviewOnly
              ? "MMQR proofs submitted earlier are waiting for review. Confirm or reject each transfer."
              : "Guests pay with your MMQR and upload proof. You confirm each transfer on the booking."}
          </p>
        </div>
        <button
          type="button"
          className="rounded-full border border-[var(--line)] px-3 py-1.5 text-xs font-medium"
          onClick={loadPayments}
        >
          Refresh
        </button>
      </div>

      {error ? (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs tracking-wide text-[var(--ink-soft)] uppercase">
            <tr>
              <th className="py-2 pr-3">Guest</th>
              <th className="py-2 pr-3">Reference</th>
              <th className="py-2 pr-3">Amount</th>
              <th className="py-2 pr-3">Transaction ID</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {[...shown].sort((x, y) => Number(needsReview(y)) - Number(needsReview(x))).map((payment) => {
              const booking = byId.get(payment.bookingId);
              return (
                <tr key={payment.bookingId} className="border-t border-[var(--line)]">
                  <td className="py-2.5 pr-3">{booking?.name ?? payment.bookingId}</td>
                  <td className="py-2.5 pr-3 font-mono text-xs">{payment.reference}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">{formatMmk(payment.amountMmk)}</td>
                  <td className="py-2.5 pr-3 font-mono text-xs">{payment.transactionId ?? "—"}</td>
                  <td className={`py-2.5 pr-3 whitespace-nowrap ${needsReview(payment) ? "font-semibold text-[var(--status-new-fg)]" : ""}`}>
                    {mmqrStatusLabel(payment, booking)}
                  </td>
                  <td className="py-2.5">
                    {booking && onOpenInquiry ? (
                      <button
                        type="button"
                        className="text-xs font-medium text-[var(--jade-deep)] underline-offset-2 hover:underline"
                        onClick={() => onOpenInquiry(payment.bookingId)}
                      >
                        {needsReview(payment) ? "Review" : "Open"}
                      </button>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-4 text-[var(--ink-soft)]">
                  {reviewOnly ? "No MMQR proofs awaiting review." : "No MMQR deposits yet."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {settings ? (
        <form onSubmit={onSave} className="mt-5 border-t border-[var(--line)] pt-5">
          <h3 className="text-sm font-semibold text-[var(--ink)]">Payment details</h3>
          {!canEdit && !readOnly ? (
            <p className="mt-1 text-xs text-[var(--ink-soft)]">Only the owner can change these details.</p>
          ) : null}
          <fieldset disabled={!canEdit || busy} className="mt-3 grid gap-4 md:grid-cols-[auto_1fr]">
            <div className="flex flex-col items-start gap-2">
              {settings.qrImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={settings.qrImage}
                  alt="MMQR code"
                  className="size-40 rounded-lg border border-[var(--line)] bg-white object-contain p-1"
                />
              ) : (
                <div className="flex size-40 items-center justify-center rounded-lg border border-dashed border-[var(--line)] text-xs text-[var(--ink-soft)]">
                  No QR image
                </div>
              )}
              <input
                ref={fileRef}
                type="file"
                accept={PAYMENT_IMAGE_ACCEPT}
                hidden
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
              <button type="button" className="admin-btn admin-btn-ghost" onClick={() => fileRef.current?.click()}>
                {settings.qrImage ? "Replace QR" : "Upload QR"}
              </button>
            </div>
            <div className="grid content-start gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-[var(--ink-soft)]">
                Recipient name
                <input
                  className="admin-input mt-1"
                  maxLength={120}
                  value={settings.merchantName}
                  onChange={(e) => patch({ merchantName: e.target.value })}
                />
              </label>
              <label className="text-xs font-medium text-[var(--ink-soft)]">
                Payment rate (MMK per USD)
                <input
                  className="admin-input mt-1"
                  inputMode="numeric"
                  placeholder="Optional"
                  value={rate}
                  onChange={(e) => {
                    setSaved(false);
                    setRate(e.target.value);
                  }}
                />
                <span className="mt-1 block font-normal">
                  Fills in new deposits. Existing bookings keep their amount.
                </span>
              </label>
              <label className="text-xs font-medium text-[var(--ink-soft)]">
                Backup wallet
                <input
                  className="admin-input mt-1"
                  maxLength={40}
                  value={settings.walletLabel}
                  onChange={(e) => patch({ walletLabel: e.target.value })}
                />
              </label>
              <label className="text-xs font-medium text-[var(--ink-soft)]">
                Backup wallet phone
                <input
                  className="admin-input mt-1"
                  type="tel"
                  maxLength={40}
                  placeholder="09xxxxxxxxx"
                  value={settings.walletPhone}
                  onChange={(e) => patch({ walletPhone: e.target.value })}
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-[var(--ink)] sm:col-span-2">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={settings.enabled}
                  onChange={(e) => patch({ enabled: e.target.checked })}
                />
                Accept MMQR deposits
              </label>
              {canEdit ? (
                <div className="flex items-center gap-3 sm:col-span-2">
                  <button type="submit" className="admin-btn admin-btn-primary">
                    Save MMQR settings
                  </button>
                  {saved ? (
                    <span className="text-sm text-[var(--jade-deep)]" role="status">
                      Saved
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </fieldset>
        </form>
      ) : null}
    </section>
  );
}
