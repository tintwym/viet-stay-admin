"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  createTourDeparture,
  deleteTourDeparture,
  fetchTourDepartures,
  updateTourDeparture,
  type Tour,
  type TourDepartureAdmin,
  type TourDepartureRequest,
} from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";

function emptyForm(tourSlug: string): TourDepartureRequest {
  return {
    tourSlug,
    departureDate: "",
    capacity: 12,
    notes: "",
    seatsBookedOverride: null,
  };
}

export function TourDeparturesPanel({
  tours,
  readOnly = false,
  onChanged,
}: {
  tours: Tour[];
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const [tourSlug, setTourSlug] = useState(() => tours[0]?.slug ?? "");
  const [includePast, setIncludePast] = useState(false);
  const [rows, setRows] = useState<TourDepartureAdmin[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TourDepartureRequest>(() => emptyForm(tours[0]?.slug ?? ""));

  const tourOptions = useMemo(
    () =>
      tours.map((tour) => ({
        slug: tour.slug,
        label: tour.title?.en?.trim() || tour.slug,
      })),
    [tours],
  );

  const load = useCallback(async () => {
    if (!tourSlug) {
      setRows([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTourDepartures(tourSlug, includePast);
      setRows(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.tourDeparturesLoadFailed);
    } finally {
      setLoading(false);
    }
  }, [tourSlug, includePast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!tourSlug && tourOptions[0]) {
      setTourSlug(tourOptions[0]!.slug);
    }
  }, [tourOptions, tourSlug]);

  function startEdit(row: TourDepartureAdmin) {
    setEditingId(row.id);
    setForm({
      tourSlug: row.tourSlug,
      departureDate: row.departureDate,
      capacity: row.capacity,
      notes: row.notes ?? "",
      seatsBookedOverride: row.seatsBookedOverride,
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm(tourSlug));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    setBusy(true);
    setError(null);
    const payload: TourDepartureRequest = {
      ...form,
      tourSlug,
      notes: form.notes?.trim() || undefined,
      seatsBookedOverride:
        form.seatsBookedOverride == null ? null : Number(form.seatsBookedOverride),
    };
    try {
      if (editingId) {
        await updateTourDeparture(editingId, payload);
      } else {
        await createTourDeparture(payload);
      }
      resetForm();
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.tourDeparturesSaveFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {adminCopy.tourDeparturesTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.tourDeparturesHint}</p>
        </div>
        <label className="flex items-center gap-2 text-sm text-[var(--ink-soft)]">
          <input
            type="checkbox"
            checked={includePast}
            onChange={(event) => setIncludePast(event.target.checked)}
          />
          {adminCopy.tourDeparturesIncludePast}
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="block text-xs font-medium text-[var(--ink-soft)]">
          {adminCopy.tourDeparturesPickTour}
          <select
            className="admin-input mt-1 min-w-[14rem]"
            value={tourSlug}
            onChange={(event) => {
              const next = event.target.value;
              setTourSlug(next);
              resetForm();
              setForm(emptyForm(next));
            }}
          >
            {tourOptions.map((tour) => (
              <option key={tour.slug} value={tour.slug}>
                {tour.label} · {tour.slug}
              </option>
            ))}
          </select>
        </label>
      </div>

      {tours.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--ink-soft)]">
          Load tours in Catalog first, then refresh.
        </p>
      ) : null}

      {error ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="admin-error-banner" role="alert">
            {error}
          </p>
          <button type="button" className="admin-btn admin-btn-ghost h-8 px-3 text-xs" onClick={() => void load()}>
            Retry
          </button>
        </div>
      ) : null}

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] text-[11px] tracking-[0.08em] text-[var(--ink-soft)] uppercase">
            <tr>
              <th className="px-2 py-2 font-medium">{adminCopy.tourDepartureColDate}</th>
              <th className="px-2 py-2 font-medium">{adminCopy.tourDepartureColCapacity}</th>
              <th className="px-2 py-2 font-medium">{adminCopy.tourDepartureColBooked}</th>
              <th className="px-2 py-2 font-medium">{adminCopy.tourDepartureColLeft}</th>
              <th className="px-2 py-2 font-medium">{adminCopy.tourDepartureColNotes}</th>
              <th className="px-2 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-[var(--line)] last:border-b-0">
                <td className="whitespace-nowrap px-2 py-2 font-mono text-xs">{row.departureDate}</td>
                <td className="px-2 py-2 tabular-nums">{row.capacity}</td>
                <td className="px-2 py-2 tabular-nums">
                  {row.seatsBooked}
                  {row.seatsBookedOverride != null ? (
                    <span className="ml-1 text-xs text-[var(--ink-soft)]">
                      ({adminCopy.tourDepartureManualBadge})
                    </span>
                  ) : (
                    <span className="ml-1 text-xs text-[var(--ink-soft)]">
                      ({adminCopy.tourDepartureInqBadge(row.seatsFromInquiries)})
                    </span>
                  )}
                </td>
                <td className="px-2 py-2 tabular-nums font-medium text-[var(--jade-deep)]">
                  {adminCopy.tourDeparturesSeatsLeft(row.seatsLeft, row.capacity)}
                </td>
                <td
                  className="max-w-[min(12rem,28vw)] px-2 py-2 text-xs text-[var(--ink-soft)]"
                  title={row.notes ?? undefined}
                >
                  <span className="line-clamp-2 break-words">{row.notes ?? "—"}</span>
                </td>
                <td className="px-2 py-2 text-right">
                  {!readOnly ? (
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        className="admin-btn admin-btn-ghost h-8 px-2 text-xs"
                        onClick={() => startEdit(row)}
                      >
                        {adminCopy.edit}
                      </button>
                      <button
                        type="button"
                        className="admin-btn admin-btn-ghost h-8 px-2 text-xs text-red-700"
                        onClick={() => {
                          if (!window.confirm(adminCopy.tourDepartureDeleteConfirm(row.departureDate)))
                            return;
                          void deleteTourDeparture(row.id)
                            .then(async () => {
                              await load();
                              onChanged?.();
                            })
                            .catch((err: unknown) => {
                              setError(
                                err instanceof Error ? err.message : adminCopy.tourDeparturesDeleteFailed,
                              );
                            });
                        }}
                      >
                        {adminCopy.remove}
                      </button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-2 py-6 text-center text-sm text-[var(--ink-soft)]">
                  {adminCopy.tourDeparturesEmpty}
                </td>
              </tr>
            ) : null}
            {loading ? (
              <tr>
                <td colSpan={6} className="px-2 py-4 text-center text-sm text-[var(--ink-soft)]">
                  {adminCopy.loading}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {!readOnly ? (
        <fieldset
          disabled={!tourSlug || busy}
          className="mt-6 grid gap-3 border-0 border-t border-[var(--line)] pt-5 p-0 sm:grid-cols-2 lg:grid-cols-4"
        >
          <form onSubmit={(event) => void onSubmit(event)} className="contents">
            <label className="block text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
              {adminCopy.tourDepartureDateLabel}
              <input
                required
                type="date"
                className="admin-input mt-1"
                value={form.departureDate}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, departureDate: event.target.value }))
                }
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink-soft)]">
              {adminCopy.tourDepartureCapacityLabel}
              <input
                required
                type="number"
                min={1}
                max={500}
                className="admin-input mt-1"
                value={form.capacity}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, capacity: Number(event.target.value) || 1 }))
                }
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink-soft)]">
              {adminCopy.tourDepartureManualBookedLabel}
              <input
                type="number"
                min={0}
                className="admin-input mt-1"
                value={form.seatsBookedOverride ?? ""}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    seatsBookedOverride:
                      event.target.value === "" ? null : Number(event.target.value),
                  }))
                }
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink-soft)] sm:col-span-2 lg:col-span-4">
              {adminCopy.tourDepartureNotesLabel}
              <textarea
                className="admin-input mt-1 min-h-[4rem]"
                value={form.notes ?? ""}
                onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
              />
            </label>
            <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
              <button type="submit" className="admin-btn admin-btn-primary">
                {editingId ? adminCopy.tourDeparturesSave : adminCopy.tourDeparturesAdd}
              </button>
              {editingId ? (
                <button type="button" className="admin-btn admin-btn-ghost" onClick={resetForm}>
                  {adminCopy.cancelEdit}
                </button>
              ) : null}
            </div>
          </form>
        </fieldset>
      ) : null}
    </section>
  );
}