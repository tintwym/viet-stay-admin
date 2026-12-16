"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  createAdminSupportTicket,
  deleteAdminSupportTicket,
  fetchAdminSupportTickets,
  updateAdminSupportTicket,
  type SupportTicket,
  type SupportTicketRequest,
} from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const STATUS_OPTIONS = ["open", "in_progress", "resolved", "closed"] as const;
const CATEGORY_OPTIONS = ["booking", "payment", "account", "general"] as const;
const PRIORITY_OPTIONS = ["low", "normal", "high", "urgent"] as const;

const STATUS_FILTER_ITEMS = [
  { value: "all", label: "All" },
  ...STATUS_OPTIONS.map((status) => ({
    value: status,
    label: status.replaceAll("_", " "),
  })),
];

const STATUS_FORM_ITEMS = STATUS_OPTIONS.map((status) => ({
  value: status,
  label: status.replaceAll("_", " "),
}));

const CATEGORY_ITEMS = CATEGORY_OPTIONS.map((category) => ({
  value: category,
  label: category,
}));

const PRIORITY_ITEMS = PRIORITY_OPTIONS.map((priority) => ({
  value: priority,
  label: priority,
}));

function emptyForm(): SupportTicketRequest {
  return {
    subject: "",
    guestName: "",
    guestEmail: "",
    bookingId: "",
    category: "general",
    priority: "normal",
    status: "open",
    body: "",
    adminNotes: "",
  };
}

function fromRow(row: SupportTicket): SupportTicketRequest {
  return {
    subject: row.subject,
    guestName: row.guestName ?? "",
    guestEmail: row.guestEmail ?? "",
    bookingId: row.bookingId ?? "",
    category: row.category,
    priority: row.priority,
    status: row.status,
    body: row.body,
    adminNotes: row.adminNotes ?? "",
  };
}

const PRIORITY_RANK: Record<string, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3,
};

const STATUS_RANK: Record<string, number> = {
  open: 0,
  in_progress: 1,
  resolved: 2,
  closed: 3,
};

export function SupportTicketsPanel({
  readOnly = false,
  onChanged,
  onOpenInquiry,
}: {
  readOnly?: boolean;
  onChanged?: () => void;
  onOpenInquiry?: (id: string) => void;
}) {
  const [rows, setRows] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SupportTicketRequest>(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(
        await fetchAdminSupportTickets(statusFilter === "all" ? undefined : statusFilter),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.supportLoadFailed);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      const p =
        (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
      if (p !== 0) return p;
      const s = (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9);
      if (s !== 0) return s;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [rows]);

  function startEdit(row: SupportTicket) {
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
    const payload: SupportTicketRequest = {
      ...form,
      guestName: form.guestName?.trim() || null,
      guestEmail: form.guestEmail?.trim() || null,
      bookingId: form.bookingId?.trim() || null,
      adminNotes: form.adminNotes?.trim() || null,
      subject: form.subject.trim(),
      body: form.body.trim(),
    };
    try {
      if (editingId) await updateAdminSupportTicket(editingId, payload);
      else await createAdminSupportTicket(payload);
      resetForm();
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.supportSaveFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {adminCopy.supportTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.supportHint}</p>
        </div>
        <div className="flex min-w-[10rem] flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
          Status
          <Select
            items={STATUS_FILTER_ITEMS}
            value={statusFilter}
            onValueChange={(value) => {
              if (value == null) return;
              setStatusFilter(value);
            }}
          >
            <SelectTrigger size="sm" aria-label="Filter by status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_FILTER_ITEMS.map((item) => (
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
              <th className="px-2 py-2 font-medium">Subject</th>
              <th className="px-2 py-2 font-medium">Guest</th>
              <th className="px-2 py-2 font-medium">Category</th>
              <th className="px-2 py-2 font-medium">Priority</th>
              <th className="px-2 py-2 font-medium">Status</th>
              <th className="px-2 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row) => (
              <tr key={row.id} className="border-b border-[var(--line)] last:border-b-0">
                <td className="max-w-[14rem] px-2 py-2">
                  <span className="line-clamp-2 font-medium text-[var(--jade-deep)]">
                    {row.subject}
                  </span>
                  {row.bookingId ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] text-[var(--ink-soft)]">
                        {row.bookingId}
                      </span>
                      {onOpenInquiry ? (
                        <button
                          type="button"
                          className="text-xs font-medium text-[var(--jade)] hover:text-[var(--jade-deep)]"
                          onClick={() => onOpenInquiry(row.bookingId!)}
                        >
                          Open inquiry
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </td>
                <td className="px-2 py-2 text-xs">
                  <span className="block">{row.guestName || "—"}</span>
                  <span className="text-[var(--ink-soft)]">{row.guestEmail || ""}</span>
                </td>
                <td className="px-2 py-2 capitalize">{row.category}</td>
                <td className="px-2 py-2 capitalize">{row.priority}</td>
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
                          if (!window.confirm(adminCopy.supportDeleteConfirm(row.subject))) return;
                          void deleteAdminSupportTicket(row.id)
                            .then(async () => {
                              await load();
                              onChanged?.();
                            })
                            .catch((err: unknown) => {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : adminCopy.supportDeleteFailed,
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
                  {adminCopy.supportEmpty}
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
          <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
            Subject
            <input
              required
              value={form.subject}
              onChange={(e) => setForm((prev) => ({ ...prev, subject: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Category
            <Select
              items={CATEGORY_ITEMS}
              value={form.category}
              onValueChange={(value) => {
                if (value == null) return;
                setForm((prev) => ({ ...prev, category: value }));
              }}
            >
              <SelectTrigger aria-label="Ticket category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORY_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Priority
            <Select
              items={PRIORITY_ITEMS}
              value={form.priority}
              onValueChange={(value) => {
                if (value == null) return;
                setForm((prev) => ({ ...prev, priority: value }));
              }}
            >
              <SelectTrigger aria-label="Ticket priority">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORITY_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
            Status
            <Select
              items={STATUS_FORM_ITEMS}
              value={form.status}
              onValueChange={(value) => {
                if (value == null) return;
                setForm((prev) => ({ ...prev, status: value }));
              }}
            >
              <SelectTrigger aria-label="Ticket status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_FORM_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Guest name
            <input
              value={form.guestName ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, guestName: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Guest email
            <input
              type="email"
              value={form.guestEmail ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, guestEmail: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)]">
            Booking ID
            <input
              value={form.bookingId ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, bookingId: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
              placeholder="bk_…"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2 lg:col-span-4">
            Message
            <textarea
              required
              rows={3}
              value={form.body}
              onChange={(e) => setForm((prev) => ({ ...prev, body: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2 lg:col-span-4">
            Admin notes
            <input
              value={form.adminNotes ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, adminNotes: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
            <button type="submit" disabled={busy} className="admin-btn admin-btn-primary">
              {editingId ? adminCopy.supportSave : adminCopy.supportAdd}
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
