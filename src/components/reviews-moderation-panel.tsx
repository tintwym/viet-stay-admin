"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  createStayReview,
  deleteStayReview,
  setStayReviewPublished,
  updateStayReview,
  type AdminStayReview,
  type Homestay,
  type StayReviewUpsert,
} from "@/lib/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminCopy } from "@/lib/ui-copy";

const emptyForm = (slug: string): StayReviewUpsert => ({
  slug,
  name: "",
  country: "",
  date: new Date().toISOString().slice(0, 7),
  rating: 5,
  text: { en: "", my: "" },
  published: false,
});

const PUBLISHED_FILTER_ITEMS = [
  { value: "all", label: "All" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Draft" },
];

export function ReviewsModerationPanel({
  stays,
  reviews,
  readOnly = false,
  onChanged,
}: {
  stays: Homestay[];
  reviews: AdminStayReview[];
  readOnly?: boolean;
  onChanged: () => void;
}) {
  const [slugFilter, setSlugFilter] = useState<string>("all");
  const [publishedFilter, setPublishedFilter] = useState<"all" | "published" | "draft">("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<StayReviewUpsert>(() => emptyForm(stays[0]?.slug ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stayLabels = useMemo(
    () => Object.fromEntries(stays.map((stay) => [stay.slug, stay.title.en])),
    [stays],
  );
  const stayPickItems = useMemo(
    () => [
      { value: "all", label: adminCopy.reviewsAllStays },
      ...stays.map((stay) => ({ value: stay.slug, label: stay.title.en })),
    ],
    [stays],
  );
  const stayFormItems = useMemo(() => {
    if (stays.length === 0) return [{ value: "__none__", label: "No stays loaded" }];
    return stays.map((stay) => ({ value: stay.slug, label: stay.title.en }));
  }, [stays]);

  const visible = useMemo(() => {
    let list = reviews;
    if (slugFilter !== "all") list = list.filter((row) => row.slug === slugFilter);
    if (publishedFilter === "published") list = list.filter((row) => row.published);
    if (publishedFilter === "draft") list = list.filter((row) => !row.published);
    return list;
  }, [reviews, slugFilter, publishedFilter]);

  function beginCreate() {
    setEditingId(null);
    setForm(emptyForm(slugFilter !== "all" ? slugFilter : stays[0]?.slug || ""));
    setError(null);
  }

  function beginEdit(row: AdminStayReview) {
    if (!row.mutable) return;
    setEditingId(row.id);
    setForm({
      slug: row.slug,
      name: row.name,
      country: row.country,
      date: row.date,
      rating: row.rating,
      text: { en: row.text.en, my: row.text.my },
      published: row.published,
    });
    setError(null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    setBusy(true);
    setError(null);
    try {
      if (editingId) {
        await updateStayReview(editingId, form);
      } else {
        await createStayReview(form);
      }
      beginCreate();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save review");
    } finally {
      setBusy(false);
    }
  }

  async function onTogglePublished(row: AdminStayReview) {
    if (readOnly || !row.mutable) return;
    setBusy(true);
    setError(null);
    try {
      await setStayReviewPublished(row.id, !row.published);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update publish state");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(row: AdminStayReview) {
    if (readOnly || !row.mutable) return;
    if (!window.confirm(adminCopy.reviewsDeleteConfirm)) return;
    setBusy(true);
    setError(null);
    try {
      await deleteStayReview(row.id);
      if (editingId === row.id) beginCreate();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete review");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {adminCopy.reviewsModerationTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.reviewsModerationHint}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-[10rem] flex-col gap-1 text-xs text-[var(--ink-soft)]">
            Published
            <Select
              items={PUBLISHED_FILTER_ITEMS}
              value={publishedFilter}
              onValueChange={(value) => {
                if (value == null) return;
                setPublishedFilter(value as "all" | "published" | "draft");
              }}
            >
              <SelectTrigger size="sm" aria-label="Filter reviews by published">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PUBLISHED_FILTER_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-[12rem] flex-col gap-1 text-xs text-[var(--ink-soft)]">
            {adminCopy.reviewsPickStay}
            <Select
              items={stayPickItems}
              value={slugFilter}
              onValueChange={(value) => {
                if (value == null) return;
                setSlugFilter(value);
              }}
            >
              <SelectTrigger size="sm" aria-label="Filter reviews by stay">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {stayPickItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <button
            type="button"
            className="admin-btn admin-btn-primary"
            disabled={readOnly || busy || stays.length === 0}
            onClick={beginCreate}
          >
            {adminCopy.reviewsAdd}
          </button>
        </div>
      </div>

      {error ? (
        <p className="admin-error-banner" role="alert">
          {error}
        </p>
      ) : null}

      <fieldset
        disabled={readOnly || busy || stays.length === 0}
        title={readOnly ? adminCopy.viewerControlHint : undefined}
        className="mt-4 grid gap-3 border-0 p-0 lg:grid-cols-2"
      >
        <form onSubmit={(event) => void onSubmit(event)} className="contents">
          <label className="flex flex-col gap-1 text-xs text-[var(--ink-soft)]">
            {adminCopy.reviewsStayLabel}
            <Select
              required={stays.length > 0}
              items={stayFormItems}
              value={
                stays.length === 0
                  ? "__none__"
                  : form.slug || stays[0]?.slug || null
              }
              disabled={stays.length === 0}
              onValueChange={(value) => {
                if (value == null || value === "__none__") return;
                setForm((prev) => ({ ...prev, slug: value }));
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {stayFormItems.map((item) => (
                  <SelectItem
                    key={item.value}
                    value={item.value}
                    title={item.label}
                    disabled={item.value === "__none__"}
                  >
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--ink-soft)]">
            {adminCopy.reviewsAuthor}
            <input
              className="admin-input"
              required
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--ink-soft)]">
            {adminCopy.reviewsCountry}
            <input
              className="admin-input"
              required
              value={form.country}
              onChange={(event) => setForm((prev) => ({ ...prev, country: event.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--ink-soft)]">
            {adminCopy.reviewsMonth}
            <input
              className="admin-input"
              required
              pattern="\d{4}-\d{2}"
              value={form.date}
              onChange={(event) => setForm((prev) => ({ ...prev, date: event.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--ink-soft)]">
            {adminCopy.reviewsRating}
            <input
              type="number"
              min={1}
              max={5}
              className="admin-input"
              required
              value={form.rating}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, rating: Number(event.target.value) || 5 }))
              }
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-[var(--ink)] lg:col-span-2">
            <input
              type="checkbox"
              checked={form.published}
              onChange={(event) => setForm((prev) => ({ ...prev, published: event.target.checked }))}
            />
            {adminCopy.reviewsPublished}
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--ink-soft)] lg:col-span-2">
            {adminCopy.reviewsBodyEn}
            <textarea
              className="admin-input min-h-[4.5rem]"
              value={form.text.en}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, text: { ...prev.text, en: event.target.value } }))
              }
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--ink-soft)] lg:col-span-2">
            {adminCopy.reviewsBodyMy}
            <textarea
              className="admin-input min-h-[4.5rem]"
              value={form.text.my}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, text: { ...prev.text, my: event.target.value } }))
              }
            />
          </label>
          <div className="flex flex-wrap gap-2 lg:col-span-2">
            <button type="submit" className="admin-btn admin-btn-primary">
              {adminCopy.reviewsSave}
            </button>
            {editingId ? (
              <button type="button" className="admin-btn admin-btn-ghost" onClick={beginCreate}>
                {adminCopy.cancelEdit}
              </button>
            ) : null}
          </div>
        </form>
      </fieldset>

      <ul className="mt-6 divide-y divide-[var(--line)]">
        {visible.map((row) => (
          <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--ink)]">
                {row.name}
                <span className="font-normal text-[var(--ink-soft)]">
                  {" "}
                  · {row.country} · {row.date}
                </span>
              </p>
              <p className="text-xs text-[var(--ink-soft)]">
                {stayLabels[row.slug] ?? row.slug} · {row.rating}/5
              </p>
              <p className="mt-1 line-clamp-2 text-sm text-[var(--ink-soft)]">{row.text.en || row.text.my}</p>
              <span className="mt-2 inline-flex flex-wrap gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    row.published
                      ? "bg-[color-mix(in_oklab,var(--jade)_15%,white)] text-[var(--jade-deep)]"
                      : "bg-[var(--mist)] text-[var(--ink-soft)]"
                  }`}
                >
                  {row.published ? adminCopy.reviewsPublished : adminCopy.reviewsDraft}
                </span>
                {row.source === "sample" ? (
                  <span className="rounded-full bg-[var(--mist)] px-2 py-0.5 text-xs text-[var(--ink-soft)]">
                    {adminCopy.reviewsSampleBadge}
                  </span>
                ) : null}
              </span>
            </div>
            {row.mutable ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost text-xs"
                  disabled={readOnly || busy}
                  onClick={() => beginEdit(row)}
                >
                  {adminCopy.edit}
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost text-xs"
                  disabled={readOnly || busy}
                  onClick={() => void onTogglePublished(row)}
                >
                  {row.published ? adminCopy.unpublish : adminCopy.publish}
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost text-xs text-[var(--status-new-fg)]"
                  disabled={readOnly || busy}
                  onClick={() => void onDelete(row)}
                >
                  {adminCopy.delete}
                </button>
              </div>
            ) : null}
          </li>
        ))}
        {visible.length === 0 ? (
          <li className="py-4 text-sm text-[var(--ink-soft)]">{adminCopy.reviewsNoRows}</li>
        ) : null}
      </ul>
    </section>
  );
}