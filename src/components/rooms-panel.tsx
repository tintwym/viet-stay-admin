"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  createAdminRoom,
  deleteAdminRoom,
  fetchAdminRooms,
  homestaySlugsFromSelection,
  updateAdminRoom,
  type AdminBooking,
  type Homestay,
  type StayRoom,
  type StayRoomRequest,
  type TravelPackage,
} from "@/lib/api";
import { statusOf } from "@/lib/format";
import { adminCopy } from "@/lib/ui-copy";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const ROOM_STATUS_OPTIONS = ["active", "inactive", "maintenance"] as const;
const ROOM_TYPE_OPTIONS = ["single", "double", "twin", "family", "dormitory", "other"] as const;
const ROOM_STATUS_FILTER_ITEMS = [
  { value: "all", label: "All statuses" },
  ...ROOM_STATUS_OPTIONS.map((status) => ({ value: status, label: status })),
];
const ROOM_STATUS_ITEMS = ROOM_STATUS_OPTIONS.map((status) => ({
  value: status,
  label: status,
}));
const ROOM_TYPE_ITEMS = ROOM_TYPE_OPTIONS.map((type) => ({
  value: type,
  label: type,
}));

function emptyForm(staySlug: string): StayRoomRequest {
  return {
    staySlug,
    name: "",
    roomType: "double",
    capacityAdults: 2,
    capacityChildren: 0,
    facilities: [],
    priceUsd: 40,
    inventoryCount: 1,
    status: "active",
    notes: "",
    imageUrl: "",
  };
}

function fromRow(row: StayRoom): StayRoomRequest {
  return {
    staySlug: row.staySlug,
    name: row.name,
    roomType: row.roomType,
    capacityAdults: row.capacityAdults,
    capacityChildren: row.capacityChildren,
    facilities: row.facilities ?? [],
    priceUsd: row.priceUsd,
    inventoryCount: row.inventoryCount,
    status: row.status,
    notes: row.notes ?? "",
    imageUrl: row.imageUrl ?? "",
  };
}

export function RoomsPanel({
  stays,
  bookings,
  packages = [],
  readOnly = false,
  onChanged,
}: {
  stays: Homestay[];
  bookings?: AdminBooking[];
  packages?: TravelPackage[];
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const defaultSlug = stays[0]?.slug ?? "";
  const [rows, setRows] = useState<StayRoom[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filterSlug, setFilterSlug] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<
    "all" | "active" | "inactive" | "maintenance"
  >("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<StayRoomRequest>(() => emptyForm(defaultSlug));
  const [facilitiesText, setFacilitiesText] = useState("");

  const confirmedCountByStaySlug = useMemo(() => {
    const map = new Map<string, number>();
    if (!bookings?.length) return map;
    for (const booking of bookings) {
      if (statusOf(booking) !== "confirmed") continue;
      const slugs = homestaySlugsFromSelection(booking.selection, packages);
      for (const slug of slugs) {
        map.set(slug, (map.get(slug) ?? 0) + 1);
      }
    }
    return map;
  }, [bookings, packages]);

  const visibleRows = useMemo(() => {
    if (filterStatus === "all") return rows;
    return rows.filter((row) => row.status === filterStatus);
  }, [rows, filterStatus]);

  const stayFilterItems = useMemo(
    () => [
      { value: "all", label: "All stays" },
      ...stays.map((stay) => ({ value: stay.slug, label: stay.title.en })),
    ],
    [stays],
  );

  const stayFormItems = useMemo(() => {
    if (stays.length === 0) return [{ value: "__none__", label: "No stays loaded" }];
    return stays.map((stay) => ({ value: stay.slug, label: stay.title.en }));
  }, [stays]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchAdminRooms(filterSlug === "all" ? undefined : filterSlug));
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.roomsLoadFailed);
    } finally {
      setLoading(false);
    }
  }, [filterSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!editingId && defaultSlug && !form.staySlug) {
      setForm(emptyForm(defaultSlug));
    }
  }, [defaultSlug, editingId, form.staySlug]);

  function startEdit(row: StayRoom) {
    setEditingId(row.id);
    setForm(fromRow(row));
    setFacilitiesText((row.facilities ?? []).join(", "));
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm(filterSlug !== "all" ? filterSlug : defaultSlug));
    setFacilitiesText("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (readOnly || !form.staySlug) return;
    setBusy(true);
    setError(null);
    const trimmedImage = form.imageUrl?.trim();
    const payload: StayRoomRequest = {
      ...form,
      facilities: facilitiesText
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean),
      notes: form.notes?.trim() || null,
      imageUrl: trimmedImage || null,
    };
    try {
      if (editingId) await updateAdminRoom(editingId, payload);
      else await createAdminRoom(payload);
      resetForm();
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.roomsSaveFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {adminCopy.roomsTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.roomsHint}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="flex min-w-[12rem] flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Stay
            <Select
              items={stayFilterItems}
              value={filterSlug}
              onValueChange={(value) => {
                if (value == null) return;
                setFilterSlug(value);
              }}
            >
              <SelectTrigger size="sm" aria-label="Filter rooms by stay">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {stayFilterItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-[10rem] flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Status
            <Select
              items={ROOM_STATUS_FILTER_ITEMS}
              value={filterStatus}
              onValueChange={(value) => {
                if (value == null) return;
                setFilterStatus(value as "all" | "active" | "inactive" | "maintenance");
              }}
            >
              <SelectTrigger size="sm" aria-label="Filter rooms by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROOM_STATUS_FILTER_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {error ? <p className="admin-error-banner mt-3" role="alert">{error}</p> : null}

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] text-[11px] tracking-[0.08em] text-[var(--ink-soft)] uppercase">
            <tr>
              <th className="px-2 py-2 font-medium">Stay</th>
              <th className="px-2 py-2 font-medium">Room</th>
              <th className="px-2 py-2 font-medium">Type</th>
              <th className="px-2 py-2 font-medium">Capacity</th>
              <th className="px-2 py-2 font-medium">Price</th>
              <th className="px-2 py-2 font-medium">Qty</th>
              <th className="px-2 py-2 font-medium">Status</th>
              <th className="px-2 py-2 font-medium">Stay demand</th>
              <th className="px-2 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => {
              const confirmed = confirmedCountByStaySlug.get(row.staySlug) ?? 0;
              return (
                <tr key={row.id} className="border-b border-[var(--line)] last:border-b-0">
                  <td className="px-2 py-2 font-mono text-xs">{row.staySlug}</td>
                  <td className="px-2 py-2 font-medium text-[var(--jade-deep)]">{row.name}</td>
                  <td className="px-2 py-2 capitalize">{row.roomType}</td>
                  <td className="px-2 py-2">
                    {row.capacityAdults}A
                    {row.capacityChildren > 0 ? ` · ${row.capacityChildren}C` : ""}
                  </td>
                  <td className="px-2 py-2">${row.priceUsd}</td>
                  <td className="px-2 py-2">{row.inventoryCount}</td>
                  <td className="px-2 py-2 capitalize">{row.status}</td>
                  <td className="px-2 py-2 text-xs text-[var(--ink-soft)]">
                    {bookings
                      ? `${confirmed} confirmed on stay`
                      : "—"}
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
                            if (!window.confirm(adminCopy.roomsDeleteConfirm(row.name))) return;
                            void deleteAdminRoom(row.id)
                              .then(async () => {
                                await load();
                                onChanged?.();
                              })
                              .catch((err: unknown) => {
                                setError(
                                  err instanceof Error ? err.message : adminCopy.roomsDeleteFailed,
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
              );
            })}
            {!loading && visibleRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-2 py-6 text-center text-sm text-[var(--ink-soft)]">
                  {adminCopy.roomsEmpty}
                </td>
              </tr>
            ) : null}
            {loading ? (
              <tr>
                <td colSpan={9} className="px-2 py-4 text-center text-sm text-[var(--ink-soft)]">
                  {adminCopy.loading}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {!readOnly ? (
        <form onSubmit={onSubmit} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Stay
            <Select
              items={stayFormItems}
              value={
                stays.length === 0
                  ? "__none__"
                  : form.staySlug || stays[0]?.slug || null
              }
              disabled={stays.length === 0}
              onValueChange={(value) => {
                if (value == null || value === "__none__") return;
                setForm((prev) => ({ ...prev, staySlug: value }));
              }}
              required={stays.length > 0}
            >
              <SelectTrigger aria-label="Room stay">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {stayFormItems.map((item) => (
                  <SelectItem
                    key={item.value}
                    value={item.value}
                    disabled={item.value === "__none__"}
                  >
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Name
            <input
              required
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className="admin-input mt-1 w-full"
            />
          </label>
          <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Type
            <Select
              items={ROOM_TYPE_ITEMS}
              value={form.roomType}
              onValueChange={(value) => {
                if (value == null) return;
                setForm((prev) => ({ ...prev, roomType: value }));
              }}
            >
              <SelectTrigger aria-label="Room type" className="capitalize">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROOM_TYPE_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value} className="capitalize">
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Status
            <Select
              items={ROOM_STATUS_ITEMS}
              value={form.status}
              onValueChange={(value) => {
                if (value == null) return;
                setForm((prev) => ({ ...prev, status: value }));
              }}
            >
              <SelectTrigger aria-label="Room status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROOM_STATUS_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
            Image URL
            <input
              type="url"
              inputMode="url"
              placeholder="https://…"
              value={form.imageUrl ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, imageUrl: e.target.value }))}
              className="admin-input mt-1 w-full"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Adults
            <input
              type="number"
              min={1}
              value={form.capacityAdults}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, capacityAdults: Number(e.target.value) }))
              }
              className="admin-input mt-1 w-full"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Children
            <input
              type="number"
              min={0}
              value={form.capacityChildren}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, capacityChildren: Number(e.target.value) }))
              }
              className="admin-input mt-1 w-full"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Price USD
            <input
              type="number"
              min={0}
              value={form.priceUsd}
              onChange={(e) => setForm((prev) => ({ ...prev, priceUsd: Number(e.target.value) }))}
              className="admin-input mt-1 w-full"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Inventory
            <input
              type="number"
              min={0}
              value={form.inventoryCount}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, inventoryCount: Number(e.target.value) }))
              }
              className="admin-input mt-1 w-full"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
            Facilities (comma-separated)
            <input
              value={facilitiesText}
              onChange={(e) => setFacilitiesText(e.target.value)}
              className="admin-input mt-1 w-full"
              placeholder="AC, private bath, balcony"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
            Notes
            <input
              value={form.notes ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              className="admin-input mt-1 w-full"
            />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
            <button type="submit" disabled={busy || stays.length === 0} className="admin-btn admin-btn-primary">
              {editingId ? adminCopy.roomsSave : adminCopy.roomsAdd}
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