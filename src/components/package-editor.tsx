"use client";

import { FormEvent, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { upsertPackage, type TravelPackage } from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";

type Localized = { en: string; my: string };

function emptyLocalized(): Localized {
  return { en: "", my: "" };
}

function emptyPackage(slug = ""): TravelPackage {
  return {
    slug,
    title: emptyLocalized(),
    region: emptyLocalized(),
    summary: emptyLocalized(),
    pullQuote: emptyLocalized(),
    nightsHint: 2,
    daysHint: 3,
    priceFromUsd: 0,
    image: "",
    imageAlt: emptyLocalized(),
    items: [{ kind: "tour", slug: "" }, { kind: "homestay", slug: "" }],
    highlights: [emptyLocalized()],
    inquiryOpen: true,
    opsNote: emptyLocalized(),
  };
}

const PACKAGE_ITEM_KIND_ITEMS = [
  { value: "tour", label: "tour" },
  { value: "homestay", label: "homestay" },
];

function parseLines(text: string): Localized[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [en, my] = line.split("||").map((part) => part.trim());
      return { en: en ?? "", my: my ?? en ?? "" };
    });
}

export function PackageEditor({
  initial,
  tourSlugs = [],
  staySlugs = [],
  existingSlugs = [],
  onClose,
  onSaved,
  onDuplicate,
}: {
  initial: TravelPackage | null;
  tourSlugs?: string[];
  staySlugs?: string[];
  existingSlugs?: string[];
  onClose: () => void;
  onSaved: () => void;
  onDuplicate?: (source: TravelPackage) => void;
}) {
  const editing = Boolean(initial?.slug && existingSlugs.includes(initial.slug));
  useBodyScrollLock(true);
  const [pkg, setPkg] = useState<TravelPackage>(() => initial ?? emptyPackage());
  const [highlightsText, setHighlightsText] = useState(() =>
    (initial?.highlights ?? []).map((h) => `${h.en}||${h.my}`).join("\n"),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function slugOptions(kind: string) {
    return kind === "homestay" ? staySlugs : tourSlugs;
  }

  function unknownSlugs(payload: TravelPackage) {
    return payload.items.filter((item) => {
      const slug = item.slug.trim();
      if (!slug) return false;
      const options = slugOptions(item.kind);
      return options.length > 0 && !options.includes(slug);
    });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const payload: TravelPackage = {
      ...pkg,
      highlights: parseLines(highlightsText),
      items: pkg.items.filter((item) => item.slug.trim().length > 0),
      inquiryOpen: pkg.inquiryOpen !== false,
      opsNote:
        pkg.opsNote && (pkg.opsNote.en.trim() || pkg.opsNote.my.trim()) ? pkg.opsNote : null,
    };
    const bad = unknownSlugs(payload);
    if (bad.length > 0) {
      setError(adminCopy.packageUnknownSlug(bad[0]!.slug));
      setBusy(false);
      return;
    }
    if (
      payload.slug &&
      existingSlugs.includes(payload.slug) &&
      (!initial || initial.slug !== payload.slug)
    ) {
      setError(`Slug “${payload.slug}” is already in use`);
      setBusy(false);
      return;
    }
    try {
      await upsertPackage(payload);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form
        onSubmit={(event) => void onSubmit(event)}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--line)] bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {editing ? "Edit package" : "New package"}
          </h2>
          {editing && initial != null && onDuplicate ? (
            <button
              type="button"
              className="admin-btn admin-btn-ghost h-9 text-xs"
              onClick={() => onDuplicate(initial)}
            >
              {adminCopy.duplicatePackage}
            </button>
          ) : null}
        </div>
        <div className="space-y-4 px-5 py-4">
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          <label className="block text-xs font-medium text-[var(--ink-soft)]">
            Slug
            <input
              required
              className="admin-input mt-1"
              value={pkg.slug}
              disabled={editing}
              onChange={(event) => setPkg((prev) => ({ ...prev, slug: event.target.value }))}
            />
          </label>
          {(["title", "region", "summary", "pullQuote", "imageAlt"] as const).map((field) => (
            <div key={field} className="grid gap-2 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[var(--ink-soft)]">
                {field} (EN)
                <input
                  required={field !== "pullQuote"}
                  className="admin-input mt-1"
                  value={pkg[field].en}
                  onChange={(event) =>
                    setPkg((prev) => ({
                      ...prev,
                      [field]: { ...prev[field], en: event.target.value },
                    }))
                  }
                />
              </label>
              <label className="block text-xs font-medium text-[var(--ink-soft)]">
                {field} (MY)
                <input
                  className="admin-input mt-1"
                  value={pkg[field].my}
                  onChange={(event) =>
                    setPkg((prev) => ({
                      ...prev,
                      [field]: { ...prev[field], my: event.target.value },
                    }))
                  }
                />
              </label>
            </div>
          ))}
          <label className="block text-xs font-medium text-[var(--ink-soft)]">
            Cover image URL
            <input
              required
              type="url"
              className="admin-input mt-1"
              value={pkg.image}
              onChange={(event) => setPkg((prev) => ({ ...prev, image: event.target.value }))}
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-[var(--ink)]">
            <input
              type="checkbox"
              checked={pkg.inquiryOpen !== false}
              onChange={(event) =>
                setPkg((prev) => ({ ...prev, inquiryOpen: event.target.checked }))
              }
            />
            {adminCopy.packageInquiryOpen}
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[var(--ink-soft)]">
              {adminCopy.packageOpsNoteEn}
              <input
                className="admin-input mt-1"
                value={pkg.opsNote?.en ?? ""}
                onChange={(event) =>
                  setPkg((prev) => ({
                    ...prev,
                    opsNote: { en: event.target.value, my: prev.opsNote?.my ?? "" },
                  }))
                }
              />
            </label>
            <label className="block text-xs font-medium text-[var(--ink-soft)]">
              {adminCopy.packageOpsNoteMy}
              <input
                className="admin-input mt-1"
                value={pkg.opsNote?.my ?? ""}
                onChange={(event) =>
                  setPkg((prev) => ({
                    ...prev,
                    opsNote: { en: prev.opsNote?.en ?? "", my: event.target.value },
                  }))
                }
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ["daysHint", "Days hint"],
                ["nightsHint", "Nights hint"],
                ["priceFromUsd", "Price from USD"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block text-xs font-medium text-[var(--ink-soft)]">
                {label}
                <input
                  type="number"
                  min={0}
                  required
                  className="admin-input mt-1"
                  value={pkg[key]}
                  onChange={(event) =>
                    setPkg((prev) => ({ ...prev, [key]: Number(event.target.value) || 0 }))
                  }
                />
              </label>
            ))}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--ink-soft)]">Combo items</p>
            {pkg.items.map((item, index) => {
              const options = slugOptions(item.kind);
              const unknown =
                item.slug.trim() &&
                options.length > 0 &&
                !options.includes(item.slug.trim());
              return (
              <div key={index} className="grid gap-2 sm:grid-cols-[8rem_1fr_auto]">
                <Select
                  items={PACKAGE_ITEM_KIND_ITEMS}
                  value={item.kind}
                  onValueChange={(value) => {
                    if (value == null) return;
                    setPkg((prev) => ({
                      ...prev,
                      items: prev.items.map((row, i) =>
                        i === index ? { ...row, kind: value, slug: "" } : row,
                      ),
                    }));
                  }}
                >
                  <SelectTrigger aria-label="Combo item kind">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PACKAGE_ITEM_KIND_ITEMS.map((kindItem) => (
                      <SelectItem key={kindItem.value} value={kindItem.value}>
                        {kindItem.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {options.length > 0 ? (
                  <Select
                    items={[
                      ...options.map((slug) => ({ value: slug, label: slug })),
                      ...(unknown
                        ? [{ value: item.slug.trim(), label: `${item.slug.trim()} (unknown)` }]
                        : []),
                    ]}
                    value={item.slug.trim() || null}
                    onValueChange={(value) =>
                      setPkg((prev) => ({
                        ...prev,
                        items: prev.items.map((row, i) =>
                          i === index ? { ...row, slug: value ?? "" } : row,
                        ),
                      }))
                    }
                  >
                    <SelectTrigger aria-label="Combo item slug">
                      <SelectValue placeholder="Select slug" />
                    </SelectTrigger>
                    <SelectContent>
                      {options.map((slug) => (
                        <SelectItem key={slug} value={slug} title={slug}>
                          {slug}
                        </SelectItem>
                      ))}
                      {unknown ? (
                        <SelectItem
                          value={item.slug.trim()}
                          title={`${item.slug.trim()} (unknown)`}
                        >
                          {item.slug.trim()} (unknown)
                        </SelectItem>
                      ) : null}
                    </SelectContent>
                  </Select>
                ) : (
                  <input
                    className="admin-input"
                    placeholder="slug"
                    value={item.slug}
                    onChange={(event) =>
                      setPkg((prev) => ({
                        ...prev,
                        items: prev.items.map((row, i) =>
                          i === index ? { ...row, slug: event.target.value } : row,
                        ),
                      }))
                    }
                  />
                )}
                <button
                  type="button"
                  className="text-xs font-medium text-red-700"
                  disabled={pkg.items.length <= 1}
                  onClick={() =>
                    setPkg((prev) => ({
                      ...prev,
                      items: prev.items.filter((_, i) => i !== index),
                    }))
                  }
                >
                  {adminCopy.removePackageItem}
                </button>
                {unknown ? (
                  <p className="sm:col-span-3 text-xs text-red-700">
                    {adminCopy.packageUnknownSlug(item.slug.trim())}
                  </p>
                ) : null}
              </div>
              );
            })}
            <button
              type="button"
              className="text-xs font-medium text-[var(--jade)]"
              onClick={() =>
                setPkg((prev) => ({
                  ...prev,
                  items: [...prev.items, { kind: "tour", slug: "" }],
                }))
              }
            >
              Add item
            </button>
          </div>
          <label className="block text-xs font-medium text-[var(--ink-soft)]">
            Highlights (one per line, en||my)
            <textarea
              className="admin-input mt-1 h-24 py-2"
              value={highlightsText}
              onChange={(event) => setHighlightsText(event.target.value)}
            />
          </label>
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--line)] px-5 py-4">
          <button type="button" className="admin-btn admin-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className="admin-btn admin-btn-primary">
            {busy ? "Saving…" : editing ? "Save changes" : "Create"}
          </button>
        </div>
      </form>
    </div>
  );
}