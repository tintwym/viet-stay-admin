"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  createAdminTransport,
  deleteAdminTransport,
  fetchAdminTransport,
  fetchTourDepartures,
  updateAdminTransport,
  type TransportVehicle,
  type TransportVehicleRequest,
} from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const TRANSPORT_STATUS_OPTIONS = [
  "available",
  "assigned",
  "maintenance",
  "inactive",
] as const;
const TRANSPORT_STATUS_FILTER_ITEMS = [
  { value: "all", label: "All" },
  ...TRANSPORT_STATUS_OPTIONS.map((status) => ({ value: status, label: status })),
];
const TRANSPORT_STATUS_ITEMS = TRANSPORT_STATUS_OPTIONS.map((status) => ({
  value: status,
  label: status,
}));

function emptyForm(): TransportVehicleRequest {
  return {
    label: "",
    vehicleType: "van",
    plateNumber: "",
    model: "",
    capacity: 7,
    driverName: "",
    driverPhone: "",
    transferPriceUsd: 25,
    status: "available",
    notes: "",
  };
}

function fromRow(row: TransportVehicle): TransportVehicleRequest {
  return {
    label: row.label,
    vehicleType: row.vehicleType,
    plateNumber: row.plateNumber ?? "",
    model: row.model ?? "",
    capacity: row.capacity,
    driverName: row.driverName ?? "",
    driverPhone: row.driverPhone ?? "",
    transferPriceUsd: row.transferPriceUsd ?? 0,
    status: row.status,
    notes: row.notes ?? "",
  };
}

export function TransportPanel({
  readOnly = false,
  onChanged,
}: {
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const [rows, setRows] = useState<TransportVehicle[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TransportVehicleRequest>(emptyForm);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [assignedByVehicle, setAssignedByVehicle] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [vehicles, departures] = await Promise.all([
        fetchAdminTransport(),
        fetchTourDepartures(undefined, true),
      ]);
      setRows(vehicles);
      const counts: Record<string, number> = {};
      for (const dep of departures) {
        if (!dep.vehicleId) continue;
        counts[dep.vehicleId] = (counts[dep.vehicleId] ?? 0) + 1;
      }
      setAssignedByVehicle(counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.transportLoadFailed);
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

  function startEdit(row: TransportVehicle) {
    setEditingId(row.id);
    setForm(fromRow(row));
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm());
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    setBusy(true);
    setError(null);
    const payload: TransportVehicleRequest = {
      ...form,
      plateNumber: form.plateNumber?.trim() || null,
      model: form.model?.trim() || null,
      driverName: form.driverName?.trim() || null,
      driverPhone: form.driverPhone?.trim() || null,
      notes: form.notes?.trim() || null,
    };
    try {
      if (editingId) await updateAdminTransport(editingId, payload);
      else await createAdminTransport(payload);
      resetForm();
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.transportSaveFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {adminCopy.transportTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.transportHint}</p>
        </div>
        <div className="flex min-w-[10rem] flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
          Status
          <Select
            items={TRANSPORT_STATUS_FILTER_ITEMS}
            value={statusFilter}
            onValueChange={(value) => {
              if (value == null) return;
              setStatusFilter(value);
            }}
          >
            <SelectTrigger size="sm" aria-label="Filter transport by status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TRANSPORT_STATUS_FILTER_ITEMS.map((item) => (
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
              <th className="px-2 py-2 font-medium">Vehicle</th>
              <th className="px-2 py-2 font-medium">Type</th>
              <th className="px-2 py-2 font-medium">Seats</th>
              <th className="px-2 py-2 font-medium">Assigned</th>
              <th className="px-2 py-2 font-medium">Driver</th>
              <th className="px-2 py-2 font-medium">Transfer</th>
              <th className="px-2 py-2 font-medium">Status</th>
              <th className="px-2 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.id} className="border-b border-[var(--line)] last:border-b-0">
                <td className="px-2 py-2">
                  <span className="font-medium text-[var(--jade-deep)]">{row.label}</span>
                  {row.plateNumber ? (
                    <span className="mt-0.5 block font-mono text-xs text-[var(--ink-soft)]">
                      {row.plateNumber}
                    </span>
                  ) : null}
                </td>
                <td className="px-2 py-2 capitalize">{row.vehicleType}</td>
                <td className="px-2 py-2">{row.capacity}</td>
                <td className="px-2 py-2 tabular-nums">
                  {assignedByVehicle[row.id] ?? 0}
                </td>
                <td className="px-2 py-2">{row.driverName || "—"}</td>
                <td className="px-2 py-2">
                  {row.transferPriceUsd != null ? `$${row.transferPriceUsd}` : "—"}
                </td>
                <td className="px-2 py-2 capitalize">{row.status.replaceAll("_", " ")}</td>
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
                          if (!window.confirm(adminCopy.transportDeleteConfirm(row.label))) return;
                          void deleteAdminTransport(row.id)
                            .then(async () => {
                              await load();
                              onChanged?.();
                            })
                            .catch((err: unknown) => {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : adminCopy.transportDeleteFailed,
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
                <td colSpan={8} className="px-2 py-6 text-center text-sm text-[var(--ink-soft)]">
                  {adminCopy.transportEmpty}
                </td>
              </tr>
            ) : null}
            {loading ? (
              <tr>
                <td colSpan={8} className="px-2 py-4 text-center text-sm text-[var(--ink-soft)]">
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
            Label
            <input
              required
              value={form.label}
              onChange={(e) => setForm((prev) => ({ ...prev, label: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Type
            <input
              required
              value={form.vehicleType}
              onChange={(e) => setForm((prev) => ({ ...prev, vehicleType: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
              placeholder="van, sedan, bus"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Plate
            <input
              value={form.plateNumber ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, plateNumber: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Model
            <input
              value={form.model ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, model: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Capacity
            <input
              type="number"
              min={1}
              value={form.capacity}
              onChange={(e) => setForm((prev) => ({ ...prev, capacity: Number(e.target.value) }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Driver
            <input
              value={form.driverName ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, driverName: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Driver phone
            <input
              value={form.driverPhone ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, driverPhone: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Transfer USD
            <input
              type="number"
              min={0}
              value={form.transferPriceUsd ?? 0}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, transferPriceUsd: Number(e.target.value) }))
              }
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Status
            <Select
              items={TRANSPORT_STATUS_ITEMS}
              value={form.status}
              onValueChange={(value) => {
                if (value == null) return;
                setForm((prev) => ({ ...prev, status: value }));
              }}
            >
              <SelectTrigger aria-label="Vehicle status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TRANSPORT_STATUS_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2 lg:col-span-3">
            Notes
            <input
              value={form.notes ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
            <button type="submit" disabled={busy} className="admin-btn admin-btn-primary">
              {editingId ? adminCopy.transportSave : adminCopy.transportAdd}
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
