"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  createAdminGuide,
  deleteAdminGuide,
  fetchAdminGuides,
  fetchTourDepartures,
  updateAdminGuide,
  type TourGuide,
  type TourGuideRequest,
} from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const GUIDE_STATUS_OPTIONS = ["active", "inactive", "suspended"] as const;
const GUIDE_STATUS_FILTER_ITEMS = [
  { value: "all", label: "All" },
  ...GUIDE_STATUS_OPTIONS.map((status) => ({ value: status, label: status })),
];
const GUIDE_STATUS_ITEMS = GUIDE_STATUS_OPTIONS.map((status) => ({
  value: status,
  label: status,
}));

function emptyForm(): TourGuideRequest {
  return {
    name: "",
    email: "",
    phone: "",
    languages: [],
    specialization: "",
    experienceYears: 1,
    dailyFeeUsd: 40,
    status: "active",
    notes: "",
  };
}

function fromRow(row: TourGuide): TourGuideRequest {
  return {
    name: row.name,
    email: row.email ?? "",
    phone: row.phone ?? "",
    languages: row.languages ?? [],
    specialization: row.specialization ?? "",
    experienceYears: row.experienceYears ?? 0,
    dailyFeeUsd: row.dailyFeeUsd ?? 0,
    status: row.status,
    notes: row.notes ?? "",
  };
}

export function GuidesPanel({
  readOnly = false,
  onChanged,
}: {
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const [rows, setRows] = useState<TourGuide[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TourGuideRequest>(emptyForm);
  const [languagesText, setLanguagesText] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [assignedByGuide, setAssignedByGuide] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [guides, departures] = await Promise.all([
        fetchAdminGuides(),
        fetchTourDepartures(undefined, true),
      ]);
      setRows(guides);
      const counts: Record<string, number> = {};
      for (const dep of departures) {
        if (!dep.guideId) continue;
        counts[dep.guideId] = (counts[dep.guideId] ?? 0) + 1;
      }
      setAssignedByGuide(counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.guidesLoadFailed);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleRows = useMemo(() => {
    if (statusFilter === "all") return rows;
    return rows.filter((row) => row.status === statusFilter);
  }, [rows, statusFilter]);

  function startEdit(row: TourGuide) {
    setEditingId(row.id);
    setForm(fromRow(row));
    setLanguagesText((row.languages ?? []).join(", "));
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm());
    setLanguagesText("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    setBusy(true);
    setError(null);
    const payload: TourGuideRequest = {
      ...form,
      email: form.email?.trim() || null,
      phone: form.phone?.trim() || null,
      specialization: form.specialization?.trim() || null,
      notes: form.notes?.trim() || null,
      languages: languagesText
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean),
    };
    try {
      if (editingId) await updateAdminGuide(editingId, payload);
      else await createAdminGuide(payload);
      resetForm();
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.guidesSaveFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {adminCopy.guidesTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.guidesHint}</p>
        </div>
        <div className="flex min-w-[10rem] flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
          Status
          <Select
            items={GUIDE_STATUS_FILTER_ITEMS}
            value={statusFilter}
            onValueChange={(value) => {
              if (value == null) return;
              setStatusFilter(value);
            }}
          >
            <SelectTrigger size="sm" aria-label="Filter guides by status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GUIDE_STATUS_FILTER_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {error ? <p className="admin-error-banner mt-3" role="alert">{error}</p> : null}

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] text-[11px] tracking-[0.08em] text-[var(--ink-soft)] uppercase">
            <tr>
              <th className="px-2 py-2 font-medium">Name</th>
              <th className="px-2 py-2 font-medium">Languages</th>
              <th className="px-2 py-2 font-medium">Focus</th>
              <th className="px-2 py-2 font-medium">Assigned</th>
              <th className="px-2 py-2 font-medium">Fee</th>
              <th className="px-2 py-2 font-medium">Status</th>
              <th className="px-2 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.id} className="border-b border-[var(--line)] last:border-b-0">
                <td className="px-2 py-2">
                  <span className="font-medium text-[var(--jade-deep)]">{row.name}</span>
                  {row.email ? (
                    <span className="mt-0.5 block text-xs text-[var(--ink-soft)]">{row.email}</span>
                  ) : null}
                </td>
                <td className="px-2 py-2 text-xs">{(row.languages ?? []).join(", ") || "—"}</td>
                <td className="px-2 py-2">{row.specialization || "—"}</td>
                <td className="px-2 py-2 tabular-nums">
                  {assignedByGuide[row.id] ?? 0}
                </td>
                <td className="px-2 py-2">
                  {row.dailyFeeUsd != null ? `$${row.dailyFeeUsd}` : "—"}
                </td>
                <td className="px-2 py-2 capitalize">{row.status}</td>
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
                          if (!window.confirm(adminCopy.guidesDeleteConfirm(row.name))) return;
                          void deleteAdminGuide(row.id)
                            .then(async () => {
                              await load();
                              onChanged?.();
                            })
                            .catch((err: unknown) => {
                              setError(
                                err instanceof Error ? err.message : adminCopy.guidesDeleteFailed,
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
            {!loading && visibleRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-2 py-6 text-center text-sm text-[var(--ink-soft)]">
                  {adminCopy.guidesEmpty}
                </td>
              </tr>
            ) : null}
            {loading ? (
              <tr>
                <td colSpan={7} className="px-2 py-4 text-center text-sm text-[var(--ink-soft)]">
                  {adminCopy.loading}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {!readOnly ? (
        <form onSubmit={onSubmit} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Name
            <input
              required
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Email
            <input
              type="email"
              value={form.email ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Phone
            <input
              value={form.phone ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Status
            <Select
              items={GUIDE_STATUS_ITEMS}
              value={form.status}
              onValueChange={(value) => {
                if (value == null) return;
                setForm((prev) => ({ ...prev, status: value }));
              }}
            >
              <SelectTrigger aria-label="Guide status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GUIDE_STATUS_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Languages
            <input
              value={languagesText}
              onChange={(e) => setLanguagesText(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
              placeholder="English, Vietnamese"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Specialization
            <input
              value={form.specialization ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, specialization: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Experience (years)
            <input
              type="number"
              min={0}
              value={form.experienceYears ?? 0}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, experienceYears: Number(e.target.value) }))
              }
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Daily fee USD
            <input
              type="number"
              min={0}
              value={form.dailyFeeUsd ?? 0}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, dailyFeeUsd: Number(e.target.value) }))
              }
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2 lg:col-span-4">
            Notes
            <input
              value={form.notes ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
            <button type="submit" disabled={busy} className="admin-btn admin-btn-primary">
              {editingId ? adminCopy.guidesSave : adminCopy.guidesAdd}
            </button>
            {editingId ? (
              <button type="button" className="admin-btn admin-btn-ghost" onClick={resetForm}>
                {adminCopy.cancelEdit}
              </button>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}
