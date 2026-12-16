"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  createAdminPromo,
  deleteAdminPromo,
  fetchAdminPriceAlerts,
  fetchAdminPromos,
  updateAdminPromo,
  type PriceAlertAdmin,
  type PromoCode,
} from "@/lib/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const PROMO_STATUS_FILTER_ITEMS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

export function PromosPanel({
  readOnly = false,
  onChanged,
}: {
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const [promos, setPromos] = useState<PromoCode[]>([]);
  const [alerts, setAlerts] = useState<PriceAlertAdmin[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [discountUsd, setDiscountUsd] = useState(10);
  const [maxRedemptions, setMaxRedemptions] = useState(100);
  const [expiresAt, setExpiresAt] = useState("");
  const [note, setNote] = useState("");
  const [activeFilter, setActiveFilter] = useState<"all" | "active" | "inactive">("all");

  const filteredPromos = useMemo(() => {
    if (activeFilter === "active") return promos.filter((row) => row.active);
    if (activeFilter === "inactive") return promos.filter((row) => !row.active);
    return promos;
  }, [promos, activeFilter]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [nextPromos, nextAlerts] = await Promise.all([
        fetchAdminPromos(),
        fetchAdminPriceAlerts(),
      ]);
      setPromos(nextPromos);
      setAlerts(nextAlerts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load promos");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    setBusy(true);
    setError(null);
    try {
      await createAdminPromo({
        code: code.trim(),
        discountUsd,
        maxRedemptions,
        active: true,
        expiresAt: expiresAt.trim() || null,
        note: note.trim() || null,
      });
      setCode("");
      setNote("");
      setExpiresAt("");
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create promo");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--ink)]">Promos & price alerts</h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            Guest account codes and watchlists for catalog items.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex min-w-[8rem] flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Status
            <Select
              items={PROMO_STATUS_FILTER_ITEMS}
              value={activeFilter}
              onValueChange={(value) => {
                if (value == null) return;
                setActiveFilter(value as "all" | "active" | "inactive");
              }}
            >
              <SelectTrigger size="sm" aria-label="Filter promos by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROMO_STATUS_FILTER_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <button
            type="button"
            className="admin-btn admin-btn-ghost h-9 px-3 text-xs"
            onClick={() => void load()}
          >
            Refresh
          </button>
        </div>
      </div>

      {error ? (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      {!readOnly ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Code
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Discount USD
            <input
              type="number"
              min={1}
              value={discountUsd}
              onChange={(e) => setDiscountUsd(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Max uses
            <input
              type="number"
              min={1}
              value={maxRedemptions}
              onChange={(e) => setMaxRedemptions(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Expires (YYYY-MM-DD)
            <input
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              placeholder="optional"
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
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
              Create promo
            </button>
          </div>
        </form>
      ) : null}

      <div className="mt-5 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-[var(--ink-soft)]">
            <tr>
              <th className="py-2 pr-3">Code</th>
              <th className="py-2 pr-3">Discount</th>
              <th className="py-2 pr-3">Uses (used / max)</th>
              <th className="py-2 pr-3">Active</th>
              <th className="py-2 pr-3">Expires</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredPromos.map((row) => (
              <tr key={row.id} className="border-t border-[var(--line)]">
                <td className="py-2.5 pr-3 font-mono font-medium">{row.code}</td>
                <td className="py-2.5 pr-3">${row.discountUsd}</td>
                <td className="py-2.5 pr-3 tabular-nums">
                  <span className="font-medium text-[var(--ink)]">{row.usedCount}</span>
                  <span className="text-[var(--ink-soft)]"> / {row.maxRedemptions}</span>
                  {row.maxRedemptions > 0 &&
                  row.usedCount >= row.maxRedemptions ? (
                    <span className="ml-1 text-xs text-amber-800">(limit)</span>
                  ) : null}
                </td>
                <td className="py-2.5 pr-3">{row.active ? "Yes" : "No"}</td>
                <td className="py-2.5 pr-3">{row.expiresAt?.slice(0, 10) || "—"}</td>
                <td className="py-2.5">
                  {!readOnly ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="text-xs font-medium text-[var(--jade-deep)] underline-offset-2 hover:underline"
                        onClick={() => {
                          void updateAdminPromo(row.id, { active: !row.active })
                            .then(() => load())
                            .then(() => onChanged?.())
                            .catch((err) =>
                              setError(err instanceof Error ? err.message : "Update failed"),
                            );
                        }}
                      >
                        {row.active ? "Disable" : "Enable"}
                      </button>
                      <button
                        type="button"
                        className="text-xs font-medium text-red-700 underline-offset-2 hover:underline"
                        onClick={() => {
                          if (!window.confirm(`Delete promo ${row.code}?`)) return;
                          void deleteAdminPromo(row.id)
                            .then(() => load())
                            .then(() => onChanged?.())
                            .catch((err) =>
                              setError(err instanceof Error ? err.message : "Delete failed"),
                            );
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
            {filteredPromos.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-4 text-[var(--ink-soft)]">
                  No promo codes yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <h3 className="mt-8 text-sm font-semibold text-[var(--ink)]">Guest price alerts</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-[var(--ink-soft)]">
            <tr>
              <th className="py-2 pr-3">Item</th>
              <th className="py-2 pr-3">Email</th>
              <th className="py-2 pr-3">Active</th>
              <th className="py-2">Created</th>
            </tr>
          </thead>
          <tbody>
            {alerts.slice(0, 40).map((row) => (
              <tr key={row.id} className="border-t border-[var(--line)]">
                <td className="py-2.5 pr-3">
                  {row.kind}:{row.slug}
                </td>
                <td className="py-2.5 pr-3">{row.email}</td>
                <td className="py-2.5 pr-3">{row.active ? "Yes" : "No"}</td>
                <td className="py-2.5">{row.createdAt.slice(0, 10)}</td>
              </tr>
            ))}
            {alerts.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-4 text-[var(--ink-soft)]">
                  No price alerts yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
