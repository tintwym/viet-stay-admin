"use client";

import { FormEvent, useMemo, useState } from "react";
import { CatalogEditor } from "@/components/catalog-editor";
import {
  createAdminUser,
  createCalendarBlock,
  deleteCalendarBlock,
  deleteHomestay,
  deleteTour,
  updateCalendarBlock,
  type AdminUser,
  type CalendarBlock,
  type Homestay,
  type Tour,
} from "@/lib/api";

type CatalogDraft =
  | { kind: "tour"; item: Tour | null }
  | { kind: "homestay"; item: Homestay | null }
  | null;

export function OpsPanel({
  blocks,
  tours,
  stays,
  admins,
  onChanged,
}: {
  blocks: CalendarBlock[];
  tours: Tour[];
  stays: Homestay[];
  admins: AdminUser[];
  onChanged: () => void;
}) {
  const stayOptions = useMemo(() => stays.map((stay) => stay.slug), [stays]);
  const [blockForm, setBlockForm] = useState({
    id: null as string | null,
    slug: "",
    start: "",
    end: "",
    reason: "",
  });
  const [adminForm, setAdminForm] = useState({
    email: "",
    password: "",
    role: "ops",
  });
  const [catalogDraft, setCatalogDraft] = useState<CatalogDraft>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function resetBlockForm() {
    setBlockForm({
      id: null,
      slug: stayOptions[0] ?? "",
      start: "",
      end: "",
      reason: "",
    });
  }

  async function onBlock(event: FormEvent) {
    event.preventDefault();
    const slug = blockForm.slug || stayOptions[0] || "";
    if (!slug) {
      setError("Load stays before adding a calendar block");
      return;
    }
    setBusy("block");
    setError(null);
    try {
      if (blockForm.id) {
        await updateCalendarBlock(blockForm.id, {
          slug,
          start: blockForm.start,
          end: blockForm.end,
          reason: blockForm.reason || undefined,
        });
      } else {
        await createCalendarBlock({
          slug,
          start: blockForm.start,
          end: blockForm.end,
          reason: blockForm.reason || undefined,
        });
      }
      resetBlockForm();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Block failed");
    } finally {
      setBusy(null);
    }
  }

  async function onAdmin(event: FormEvent) {
    event.preventDefault();
    setBusy("admin");
    setError(null);
    try {
      await createAdminUser(adminForm);
      setAdminForm({ email: "", password: "", role: "ops" });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Admin create failed");
    } finally {
      setBusy(null);
    }
  }

  async function removeCatalog(kind: "tour" | "homestay", slug: string) {
    const label = kind === "tour" ? "tour" : "homestay";
    if (
      !window.confirm(
        `Delete catalog override for ${label} “${slug}”? Seed entries revert; custom slugs disappear.`,
      )
    ) {
      return;
    }
    setError(null);
    try {
      if (kind === "tour") await deleteTour(slug);
      else await deleteHomestay(slug);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <div className="admin-rise space-y-6">
      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      <section className="admin-panel p-5">
        <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
          Calendar blocks
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-soft)]">
          Manual unavailable ranges for a stay (on top of confirmed inquiries).
        </p>
        <form
          onSubmit={(event) => void onBlock(event)}
          className="mt-4 grid gap-3 md:grid-cols-5"
        >
          <select
            className="admin-input"
            value={blockForm.slug || stayOptions[0] || ""}
            onChange={(event) => setBlockForm((prev) => ({ ...prev, slug: event.target.value }))}
            required
            disabled={stayOptions.length === 0}
          >
            {stayOptions.length === 0 ? (
              <option value="">No stays loaded</option>
            ) : (
              stayOptions.map((slug) => (
                <option key={slug} value={slug}>
                  {slug}
                </option>
              ))
            )}
          </select>
          <input
            type="date"
            required
            className="admin-input"
            value={blockForm.start}
            onChange={(event) => setBlockForm((prev) => ({ ...prev, start: event.target.value }))}
          />
          <input
            type="date"
            required
            className="admin-input"
            value={blockForm.end}
            onChange={(event) => setBlockForm((prev) => ({ ...prev, end: event.target.value }))}
          />
          <input
            className="admin-input"
            placeholder="Reason"
            value={blockForm.reason}
            onChange={(event) => setBlockForm((prev) => ({ ...prev, reason: event.target.value }))}
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy === "block"}
              className="admin-btn admin-btn-primary flex-1"
            >
              {blockForm.id ? "Update block" : "Add block"}
            </button>
            {blockForm.id ? (
              <button
                type="button"
                className="admin-btn admin-btn-ghost"
                onClick={resetBlockForm}
              >
                Cancel
              </button>
            ) : null}
          </div>
        </form>
        <ul className="mt-4 divide-y divide-[var(--line)]">
          {blocks.map((block) => (
            <li key={block.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span>
                {block.slug}: {block.start} → {block.end}
                {block.reason ? ` · ${block.reason}` : ""}
              </span>
              <div className="flex shrink-0 gap-3">
                <button
                  type="button"
                  className="text-xs font-medium text-[var(--jade)]"
                  onClick={() =>
                    setBlockForm({
                      id: block.id,
                      slug: block.slug,
                      start: block.start,
                      end: block.end,
                      reason: block.reason ?? "",
                    })
                  }
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="text-xs font-medium text-red-700"
                  onClick={() =>
                    void deleteCalendarBlock(block.id).then(onChanged).catch((err: unknown) => {
                      setError(err instanceof Error ? err.message : "Delete failed");
                    })
                  }
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
          {blocks.length === 0 ? (
            <li className="py-3 text-sm text-[var(--ink-soft)]">No manual blocks yet.</li>
          ) : null}
        </ul>
      </section>

      <section className="admin-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
              Catalog
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">
              Create, edit, or clear DB overrides for tours and homestays.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="admin-btn admin-btn-primary"
              onClick={() => setCatalogDraft({ kind: "tour", item: null })}
            >
              Add tour
            </button>
            <button
              type="button"
              className="admin-btn admin-btn-ghost"
              onClick={() => setCatalogDraft({ kind: "homestay", item: null })}
            >
              Add stay
            </button>
          </div>
        </div>
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <CatalogList
            title="Tours"
            rows={tours.map((tour) => ({
              key: tour.slug,
              label: tour.title.en,
              meta: `$${tour.priceFromUsd} · ${tour.days}d`,
              onEdit: () => setCatalogDraft({ kind: "tour", item: tour }),
              onDelete: () => void removeCatalog("tour", tour.slug),
            }))}
          />
          <CatalogList
            title="Homestays"
            rows={stays.map((stay) => ({
              key: stay.slug,
              label: stay.title.en,
              meta: `$${stay.priceFromUsd} · ${stay.maxGuests} guests`,
              onEdit: () => setCatalogDraft({ kind: "homestay", item: stay }),
              onDelete: () => void removeCatalog("homestay", stay.slug),
            }))}
          />
        </div>
      </section>

      <section className="admin-panel p-5">
        <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
          Admin users
        </h2>
        <form
          onSubmit={(event) => void onAdmin(event)}
          className="mt-4 grid gap-3 md:grid-cols-4"
        >
          <input
            type="email"
            required
            placeholder="Email"
            className="admin-input"
            value={adminForm.email}
            onChange={(event) => setAdminForm((prev) => ({ ...prev, email: event.target.value }))}
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Password"
            className="admin-input"
            value={adminForm.password}
            onChange={(event) =>
              setAdminForm((prev) => ({ ...prev, password: event.target.value }))
            }
          />
          <select
            className="admin-input"
            value={adminForm.role}
            onChange={(event) => setAdminForm((prev) => ({ ...prev, role: event.target.value }))}
          >
            <option value="owner">owner</option>
            <option value="ops">ops</option>
            <option value="viewer">viewer</option>
          </select>
          <button
            type="submit"
            disabled={busy === "admin"}
            className="admin-btn admin-btn-primary"
          >
            Add admin
          </button>
        </form>
        <ul className="mt-4 divide-y divide-[var(--line)] text-sm">
          {admins.map((admin) => (
            <li key={admin.id} className="flex justify-between py-2">
              <span>{admin.email}</span>
              <span className="text-[var(--ink-soft)]">{admin.role}</span>
            </li>
          ))}
          {admins.length === 0 ? (
            <li className="py-3 text-[var(--ink-soft)]">
              Using shared ADMIN_PASSWORD bootstrap until users are added.
            </li>
          ) : null}
        </ul>
      </section>

      {catalogDraft ? (
        <CatalogEditor
          kind={catalogDraft.kind}
          initial={catalogDraft.item}
          onClose={() => setCatalogDraft(null)}
          onSaved={onChanged}
        />
      ) : null}
    </div>
  );
}

function CatalogList({
  title,
  rows,
}: {
  title: string;
  rows: {
    key: string;
    label: string;
    meta: string;
    onEdit: () => void;
    onDelete: () => void;
  }[];
}) {
  return (
    <div>
      <h3 className="admin-meta">{title}</h3>
      <ul className="mt-3 divide-y divide-[var(--line)]">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-[var(--ink)]">{row.label}</p>
              <p className="truncate text-xs text-[var(--ink-soft)]">
                {row.key} · {row.meta}
              </p>
            </div>
            <button
              type="button"
              className="text-xs font-medium text-[var(--jade)]"
              onClick={row.onEdit}
            >
              Edit
            </button>
            <button
              type="button"
              className="text-xs font-medium text-red-700"
              onClick={row.onDelete}
            >
              Delete
            </button>
          </li>
        ))}
        {rows.length === 0 ? (
          <li className="py-3 text-sm text-[var(--ink-soft)]">None loaded.</li>
        ) : null}
      </ul>
    </div>
  );
}
