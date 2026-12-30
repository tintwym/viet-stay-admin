"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  createAdminAlert,
  deleteAdminAlert,
  fetchAdminAlerts,
  updateAdminAlert,
  type AppAlert,
  type AppAlertRequest,
} from "@/lib/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminCopy } from "@/lib/ui-copy";

const ALERT_KIND_ITEMS = [
  { value: "holiday", label: "holiday" },
  { value: "travel", label: "travel" },
  { value: "ops", label: "ops" },
];
const ALERT_SEVERITY_ITEMS = [
  { value: "info", label: "info" },
  { value: "warn", label: "warn" },
];

function emptyForm(): AppAlertRequest {
  return {
    kind: "travel",
    title: { en: "", my: "", vi: "" },
    body: { en: "", my: "", vi: "" },
    startDate: "",
    endDate: "",
    severity: "info",
    enabled: true,
  };
}

function fromRow(row: AppAlert): AppAlertRequest {
  return {
    kind: (row.kind === "holiday" || row.kind === "ops" ? row.kind : "travel") as AppAlertRequest["kind"],
    title: { en: row.title.en ?? "", my: row.title.my ?? "", vi: row.title.vi ?? "" },
    body: { en: row.body.en ?? "", my: row.body.my ?? "", vi: row.body.vi ?? "" },
    startDate: row.startDate,
    endDate: row.endDate,
    severity: row.severity === "warn" ? "warn" : "info",
    enabled: row.enabled !== false,
  };
}

export function AlertsPanel({
  readOnly = false,
  onChanged,
}: {
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const [rows, setRows] = useState<AppAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AppAlertRequest>(emptyForm);

  const fetchRows = useCallback(
    () =>
      fetchAdminAlerts()
        .then(setRows)
        .catch((err) => setError(err instanceof Error ? err.message : adminCopy.alertsLoadFailed))
        .finally(() => setLoading(false)),
    [],
  );

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    return fetchRows();
  }, [fetchRows]);

  useEffect(() => {
    void fetchRows();
  }, [fetchRows]);

  function startEdit(row: AppAlert) {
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
    try {
      if (editingId) {
        await updateAdminAlert(editingId, form);
      } else {
        await createAdminAlert(form);
      }
      resetForm();
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.alertsSaveFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {adminCopy.alertsTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.alertsHint}</p>
        </div>
      </div>

      {error ? <p className="admin-error-banner mt-3" role="alert">{error}</p> : null}

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] text-[11px] tracking-[0.08em] text-[var(--ink-soft)] uppercase">
            <tr>
              <th className="px-2 py-2 font-medium">{adminCopy.alertsColDates}</th>
              <th className="px-2 py-2 font-medium">{adminCopy.alertsColKind}</th>
              <th className="px-2 py-2 font-medium">{adminCopy.alertsColTitle}</th>
              <th className="px-2 py-2 font-medium">{adminCopy.alertsColStatus}</th>
              <th className="px-2 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-[var(--line)] last:border-b-0">
                <td className="whitespace-nowrap px-2 py-2 font-mono text-xs">
                  {row.startDate}
                  {row.endDate !== row.startDate ? ` → ${row.endDate}` : ""}
                </td>
                <td className="px-2 py-2 capitalize">{row.kind}</td>
                <td className="max-w-[min(16rem,40vw)] px-2 py-2">
                  <span className="line-clamp-2 break-words font-medium text-[var(--jade-deep)]">
                    {row.title.en}
                  </span>
                  <span className="mt-0.5 line-clamp-1 block text-xs text-[var(--ink-soft)]">
                    {row.title.my}
                  </span>
                </td>
                <td className="px-2 py-2 text-xs">
                  {row.enabled === false ? (
                    <span className="rounded bg-[var(--status-closed-bg)] px-1.5 py-0.5 text-[var(--status-closed-fg)]">
                      {adminCopy.alertsHidden}
                    </span>
                  ) : (
                    <span className="rounded bg-[var(--status-confirmed-bg)] px-1.5 py-0.5 text-[var(--status-confirmed-fg)]">
                      {adminCopy.alertsLive}
                    </span>
                  )}
                  <span className="ml-1 text-[var(--ink-soft)]">· {row.severity}</span>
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
                          if (!window.confirm(adminCopy.alertsDeleteConfirm(row.title.en))) return;
                          void deleteAdminAlert(row.id)
                            .then(async () => {
                              await load();
                              onChanged?.();
                            })
                            .catch((err: unknown) => {
                              setError(
                                err instanceof Error ? err.message : adminCopy.alertsDeleteFailed,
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
                <td colSpan={5} className="px-2 py-6 text-center text-sm text-[var(--ink-soft)]">
                  {adminCopy.alertsEmpty}
                </td>
              </tr>
            ) : null}
            {loading ? (
              <tr>
                <td colSpan={5} className="px-2 py-4 text-center text-sm text-[var(--ink-soft)]">
                  {adminCopy.loading}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {!readOnly ? (
        <fieldset
          disabled={busy}
          className="mt-6 grid gap-3 border-0 border-t border-[var(--line)] pt-5 p-0 sm:grid-cols-2"
        >
          <form onSubmit={(event) => void onSubmit(event)} className="contents">
            <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
              {adminCopy.alertsKindLabel}
              <Select
                items={ALERT_KIND_ITEMS}
                value={form.kind}
                onValueChange={(value) => {
                  if (value == null) return;
                  setForm((prev) => ({
                    ...prev,
                    kind: value as AppAlertRequest["kind"],
                    severity: value === "holiday" ? "warn" : prev.severity,
                  }));
                }}
              >
                <SelectTrigger aria-label="Alert kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ALERT_KIND_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
              {adminCopy.alertsSeverityLabel}
              <Select
                items={ALERT_SEVERITY_ITEMS}
                value={form.severity}
                onValueChange={(value) => {
                  if (value == null) return;
                  setForm((prev) => ({
                    ...prev,
                    severity: value as AppAlertRequest["severity"],
                  }));
                }}
              >
                <SelectTrigger aria-label="Alert severity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ALERT_SEVERITY_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="block text-xs font-medium text-[var(--ink-soft)]">
              {adminCopy.alertsStartLabel}
              <input
                required
                type="date"
                className="admin-input mt-1"
                value={form.startDate}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    startDate: event.target.value,
                    endDate: prev.endDate || event.target.value,
                  }))
                }
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink-soft)]">
              {adminCopy.alertsEndLabel}
              <input
                required
                type="date"
                className="admin-input mt-1"
                value={form.endDate}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, endDate: event.target.value }))
                }
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink-soft)]">
              {adminCopy.alertsTitleEn}
              <input
                required
                className="admin-input mt-1"
                value={form.title.en}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    title: { ...prev.title, en: event.target.value },
                  }))
                }
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink-soft)]">
              {adminCopy.alertsTitleMy}
              <input
                required
                className="admin-input mt-1"
                value={form.title.my}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    title: { ...prev.title, my: event.target.value },
                  }))
                }
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink-soft)]">
              {adminCopy.alertsTitleVi}
              <input
                className="admin-input mt-1"
                value={form.title.vi ?? ""}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    title: { ...prev.title, vi: event.target.value },
                  }))
                }
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
              {adminCopy.alertsBodyEn}
              <textarea
                required
                className="admin-input mt-1 min-h-[4.5rem]"
                value={form.body.en}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    body: { ...prev.body, en: event.target.value },
                  }))
                }
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
              {adminCopy.alertsBodyMy}
              <textarea
                required
                className="admin-input mt-1 min-h-[4.5rem]"
                value={form.body.my}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    body: { ...prev.body, my: event.target.value },
                  }))
                }
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
              {adminCopy.alertsBodyVi}
              <textarea
                className="admin-input mt-1 min-h-[4.5rem]"
                value={form.body.vi ?? ""}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    body: { ...prev.body, vi: event.target.value },
                  }))
                }
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-[var(--ink-soft)] sm:col-span-2">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, enabled: event.target.checked }))
                }
              />
              {adminCopy.alertsEnabledLabel}
            </label>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button type="submit" className="admin-btn admin-btn-primary">
                {editingId ? adminCopy.alertsSave : adminCopy.alertsAdd}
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
