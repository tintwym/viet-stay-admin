"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  createAdminExpense,
  deleteAdminExpense,
  fetchAdminExpenses,
  updateAdminExpense,
  type FinanceExpense,
  type FinanceExpenseRequest,
} from "@/lib/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminCopy } from "@/lib/ui-copy";

const EXPENSE_CATEGORY_ITEMS = [
  "ops",
  "guide",
  "transport",
  "property",
  "marketing",
  "other",
].map((category) => ({ value: category, label: category }));
const EXPENSE_STATUS_ITEMS = ["pending", "paid", "void"].map((status) => ({
  value: status,
  label: status,
}));

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function emptyForm(): FinanceExpenseRequest {
  return {
    category: "ops",
    amountUsd: 0,
    description: "",
    incurredOn: todayIso(),
    status: "pending",
    notes: "",
  };
}

function fromRow(row: FinanceExpense): FinanceExpenseRequest {
  return {
    category: row.category,
    amountUsd: row.amountUsd,
    description: row.description,
    incurredOn: row.incurredOn,
    status: row.status,
    notes: row.notes ?? "",
  };
}

export function ExpensesPanel({
  readOnly = false,
  onChanged,
}: {
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const [rows, setRows] = useState<FinanceExpense[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FinanceExpenseRequest>(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchAdminExpenses());
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.expensesLoadFailed);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const paidTotal = useMemo(
    () =>
      rows
        .filter((row) => row.status === "paid")
        .reduce((sum, row) => sum + (row.amountUsd || 0), 0),
    [rows],
  );

  function startEdit(row: FinanceExpense) {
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
    const payload: FinanceExpenseRequest = {
      ...form,
      notes: form.notes?.trim() || null,
      description: form.description.trim(),
    };
    try {
      if (editingId) await updateAdminExpense(editingId, payload);
      else await createAdminExpense(payload);
      resetForm();
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.expensesSaveFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {adminCopy.expensesTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.expensesHint}</p>
        </div>
        <p className="rounded-full bg-[color-mix(in_oklab,var(--jade)_12%,white)] px-3 py-1.5 text-xs font-medium text-[var(--jade-deep)]">
          Paid total · ${paidTotal.toFixed(0)}
        </p>
      </div>

      {error ? <p className="admin-error-banner mt-3" role="alert">{error}</p> : null}

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] text-[11px] tracking-[0.08em] text-[var(--ink-soft)] uppercase">
            <tr>
              <th className="px-2 py-2 font-medium">Date</th>
              <th className="px-2 py-2 font-medium">Category</th>
              <th className="px-2 py-2 font-medium">Description</th>
              <th className="px-2 py-2 font-medium">Amount</th>
              <th className="px-2 py-2 font-medium">Status</th>
              <th className="px-2 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-[var(--line)] last:border-b-0">
                <td className="whitespace-nowrap px-2 py-2 font-mono text-xs">{row.incurredOn}</td>
                <td className="px-2 py-2 capitalize">{row.category}</td>
                <td className="max-w-[16rem] px-2 py-2">
                  <span className="line-clamp-2">{row.description}</span>
                </td>
                <td className="px-2 py-2">${row.amountUsd}</td>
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
                          if (!window.confirm(adminCopy.expensesDeleteConfirm(row.description))) {
                            return;
                          }
                          void deleteAdminExpense(row.id)
                            .then(async () => {
                              await load();
                              onChanged?.();
                            })
                            .catch((err: unknown) => {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : adminCopy.expensesDeleteFailed,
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
                  {adminCopy.expensesEmpty}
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
        <form onSubmit={onSubmit} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Category
            <Select
              items={EXPENSE_CATEGORY_ITEMS}
              value={form.category}
              onValueChange={(value) => {
                if (value == null) return;
                setForm((prev) => ({ ...prev, category: value }));
              }}
            >
              <SelectTrigger aria-label="Expense category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EXPENSE_CATEGORY_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Amount USD
            <input
              type="number"
              min={0}
              step="0.01"
              value={form.amountUsd}
              onChange={(e) => setForm((prev) => ({ ...prev, amountUsd: Number(e.target.value) }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Date
            <input
              type="date"
              required
              value={form.incurredOn}
              onChange={(e) => setForm((prev) => ({ ...prev, incurredOn: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Status
            <Select
              items={EXPENSE_STATUS_ITEMS}
              value={form.status}
              onValueChange={(value) => {
                if (value == null) return;
                setForm((prev) => ({ ...prev, status: value }));
              }}
            >
              <SelectTrigger aria-label="Expense status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EXPENSE_STATUS_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
            Description
            <input
              required
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
            Notes
            <input
              value={form.notes ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
            <button type="submit" disabled={busy} className="admin-btn admin-btn-primary">
              {editingId ? adminCopy.expensesSave : adminCopy.expensesAdd}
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
