"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  fetchAdminCredits,
  issueBookingCredit,
  updateAdminCreditStatus,
  type PaymentCreditAdmin,
} from "@/lib/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const CREDIT_KIND_ITEMS = [
  { value: "refund", label: "Refund" },
  { value: "credit", label: "Credit" },
  { value: "adjustment", label: "Adjustment" },
];

export function CreditsPanel({
  readOnly = false,
  onChanged,
}: {
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const [rows, setRows] = useState<PaymentCreditAdmin[]>([]);
  const [bookingId, setBookingId] = useState("");
  const [amountUsd, setAmountUsd] = useState(50);
  const [kind, setKind] = useState<"refund" | "credit" | "adjustment">("credit");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchRows = useCallback(
    () =>
      fetchAdminCredits()
        .then(setRows)
        .catch((err) => setError(err instanceof Error ? err.message : "Could not load credits")),
    [],
  );

  const load = useCallback(() => {
    setError(null);
    return fetchRows();
  }, [fetchRows]);

  useEffect(() => {
    void fetchRows();
  }, [fetchRows]);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    if (readOnly || !bookingId.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await issueBookingCredit(bookingId.trim(), {
        amountUsd,
        kind,
        note: note.trim() || undefined,
      });
      setNote("");
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not issue credit");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--ink)]">Refunds & credits</h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            Issue travel credits or Stripe refunds against a booking.
          </p>
        </div>
        <button
          type="button"
          className="rounded-full border border-[var(--line)] px-3 py-1.5 text-xs font-medium"
          onClick={() => void load()}
        >
          Refresh
        </button>
      </div>

      {error ? (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      {!readOnly ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Booking ID
            <input
              value={bookingId}
              onChange={(e) => setBookingId(e.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
              placeholder="bk_…"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Amount USD
            <input
              type="number"
              min={1}
              value={amountUsd}
              onChange={(e) => setAmountUsd(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Kind
            <Select
              items={CREDIT_KIND_ITEMS}
              value={kind}
              onValueChange={(value) => {
                if (value == null) return;
                setKind(value as typeof kind);
              }}
            >
              <SelectTrigger aria-label="Credit kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CREDIT_KIND_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="text-xs font-medium text-[var(--ink-soft)] lg:col-span-2">
            Note
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <div className="sm:col-span-2 lg:col-span-5">
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-[var(--jade-deep)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              Issue
            </button>
          </div>
        </form>
      ) : null}

      <div className="mt-5 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-[var(--ink-soft)]">
            <tr>
              <th className="py-2 pr-3">Booking</th>
              <th className="py-2 pr-3">Amount</th>
              <th className="py-2 pr-3">Kind</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-[var(--line)]">
                <td className="py-2.5 pr-3 font-mono text-xs">{row.bookingId || "—"}</td>
                <td className="py-2.5 pr-3">${row.amountUsd}</td>
                <td className="py-2.5 pr-3">{row.kind}</td>
                <td className="py-2.5 pr-3">{row.status}</td>
                <td className="py-2.5">
                  {!readOnly && row.status === "pending" ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="text-xs font-medium text-[var(--jade-deep)] underline-offset-2 hover:underline"
                        onClick={() => {
                          void updateAdminCreditStatus(row.id, "issued")
                            .then(() => load())
                            .then(() => onChanged?.())
                            .catch((err) =>
                              setError(err instanceof Error ? err.message : "Update failed"),
                            );
                        }}
                      >
                        Mark issued
                      </button>
                      <button
                        type="button"
                        className="text-xs font-medium text-red-700 underline-offset-2 hover:underline"
                        onClick={() => {
                          void updateAdminCreditStatus(row.id, "void")
                            .then(() => load())
                            .then(() => onChanged?.())
                            .catch((err) =>
                              setError(err instanceof Error ? err.message : "Update failed"),
                            );
                        }}
                      >
                        Void
                      </button>
                    </div>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-4 text-[var(--ink-soft)]">
                  No credits yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
