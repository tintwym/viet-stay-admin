"use client";

import { FormEvent, useState } from "react";
import { upsertPackage, type TravelPackage } from "@/lib/api";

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
  };
}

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
  onClose,
  onSaved,
}: {
  initial: TravelPackage | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = initial != null;
  const [pkg, setPkg] = useState<TravelPackage>(() => initial ?? emptyPackage());
  const [highlightsText, setHighlightsText] = useState(() =>
    (initial?.highlights ?? []).map((h) => `${h.en}||${h.my}`).join("\n"),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const payload: TravelPackage = {
      ...pkg,
      highlights: parseLines(highlightsText),
      items: pkg.items.filter((item) => item.slug.trim().length > 0),
    };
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <form
        onSubmit={(event) => void onSubmit(event)}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--line)] bg-white shadow-xl"
      >
        <div className="border-b border-[var(--line)] px-5 py-4">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {editing ? "Edit package" : "New package"}
          </h2>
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
            {pkg.items.map((item, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[8rem_1fr]">
                <select
                  className="admin-input"
                  value={item.kind}
                  onChange={(event) =>
                    setPkg((prev) => ({
                      ...prev,
                      items: prev.items.map((row, i) =>
                        i === index ? { ...row, kind: event.target.value } : row,
                      ),
                    }))
                  }
                >
                  <option value="tour">tour</option>
                  <option value="homestay">homestay</option>
                </select>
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
              </div>
            ))}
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