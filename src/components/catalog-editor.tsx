"use client";

import { FormEvent, useEffect, useState } from "react";
import { X } from "lucide-react";
import { adminCopy } from "@/lib/ui-copy";
import {
  upsertHomestay,
  upsertTour,
  type Homestay,
  type Tour,
} from "@/lib/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";

const OPS_STATUS_ITEMS = [
  { value: "active", label: "active" },
  { value: "inactive", label: "inactive" },
];
const STAY_TYPE_ITEMS = [
  { value: "homestay", label: "Homestay" },
  { value: "hotel", label: "Hotel" },
];

type Localized = { en: string; my: string };

function assessImageUrl(url: string): { valid: boolean; hint: string | null } {
  const trimmed = url.trim();
  if (!trimmed) return { valid: false, hint: null };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, hint: "URL must use http or https" };
    }
    if (parsed.protocol === "http:") {
      return { valid: true, hint: "HTTPS is preferred for production images" };
    }
    return { valid: true, hint: null };
  } catch {
    return { valid: false, hint: "Enter a valid absolute URL" };
  }
}

function ImageUrlField({
  label,
  required,
  value,
  onChange,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChange: (next: string) => void;
}) {
  const { valid, hint } = assessImageUrl(value);
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const broken = brokenUrl === value;

  const showPreview = value.trim().length > 0 && valid && !broken;

  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-[var(--ink-soft)]">
        {label}
        <input
          required={required}
          type="url"
          inputMode="url"
          placeholder="https://…"
          className={`admin-input mt-1 ${value && !valid ? "border-red-300" : ""}`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      {hint ? (
        <p className={`text-xs ${valid ? "text-[var(--ink-soft)]" : "text-red-700"}`}>{hint}</p>
      ) : null}
      {value.trim() ? (
        <div className="overflow-hidden rounded-lg border border-[var(--line)] bg-[color-mix(in_oklab,var(--paper)_90%,white)]">
          {showPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value.trim()}
              alt=""
              className="aspect-[16/10] w-full object-cover"
              onError={() => setBrokenUrl(value)}
            />
          ) : (
            <div className="flex aspect-[16/10] flex-col items-center justify-center gap-1 px-4 text-center text-xs text-[var(--ink-soft)]">
              <span className="font-medium text-[var(--ink)]">Preview unavailable</span>
              <span>{valid ? "Image failed to load" : "Fix the URL to preview"}</span>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function PhotoThumb({ url }: { url: string }) {
  const { valid } = assessImageUrl(url);
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const broken = brokenUrl === url;

  if (!url.trim() || !valid || broken) {
    return (
      <span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-dashed border-[var(--line)] bg-white text-[9px] text-[var(--ink-soft)]">
        No img
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url.trim()}
      alt=""
      className="size-10 shrink-0 rounded-md border border-[var(--line)] object-cover"
      onError={() => setBrokenUrl(url)}
    />
  );
}

function PhotoUrlList({
  urls,
  onChange,
}: {
  urls: string[];
  onChange: (next: string[]) => void;
}) {
  function updateAt(index: number, value: string) {
    onChange(urls.map((item, i) => (i === index ? value : item)));
  }

  function removeAt(index: number) {
    onChange(urls.filter((_, i) => i !== index));
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= urls.length) return;
    const next = [...urls];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onChange(next);
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--ink-soft)]">Gallery photo URLs</span>
        <button
          type="button"
          className="text-xs font-medium text-[var(--jade)]"
          onClick={() => onChange([...urls, ""])}
        >
          Add photo
        </button>
      </div>
      {urls.length === 0 ? (
        <p className="text-xs text-[var(--ink-soft)]">No extra photos yet.</p>
      ) : (
        <ul className="space-y-2">
          {urls.map((url, index) => {
            const { valid, hint } = assessImageUrl(url);
            return (
              <li
                key={`photo-${index}`}
                className="flex flex-wrap items-start gap-2 rounded-lg border border-[var(--line)] bg-white/60 p-2"
              >
                <PhotoThumb url={url} />
                <div className="min-w-0 flex-1 space-y-1">
                  <input
                    type="url"
                    placeholder="https://…"
                    className={`admin-input text-sm ${url.trim() && !valid ? "border-red-300" : ""}`}
                    value={url}
                    onChange={(event) => updateAt(index, event.target.value)}
                  />
                  {url.trim() && hint ? (
                    <p className={`text-[10px] ${valid ? "text-[var(--ink-soft)]" : "text-red-700"}`}>
                      {hint}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <button
                    type="button"
                    disabled={index === 0}
                    className="admin-btn admin-btn-ghost h-7 px-2 text-[10px] disabled:opacity-40"
                    onClick={() => move(index, -1)}
                    aria-label="Move up"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={index === urls.length - 1}
                    className="admin-btn admin-btn-ghost h-7 px-2 text-[10px] disabled:opacity-40"
                    onClick={() => move(index, 1)}
                    aria-label="Move down"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="text-[10px] font-medium text-red-700"
                    onClick={() => removeAt(index)}
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function emptyLocalized(): Localized {
  return { en: "", my: "" };
}

function linesToLocalized(text: string): Localized[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [en, my] = line.split("||").map((part) => part.trim());
      return { en: en || "", my: my || en || "" };
    });
}

function localizedToLines(items: Localized[]): string {
  return items
    .map((item) => (item.my && item.my !== item.en ? `${item.en}||${item.my}` : item.en))
    .join("\n");
}

function emptyTour(slug = ""): Tour {
  return {
    slug,
    title: emptyLocalized(),
    region: emptyLocalized(),
    summary: emptyLocalized(),
    days: 1,
    priceFromUsd: 0,
    image: "",
    imageAlt: emptyLocalized(),
    inclusions: [],
    itinerary: [],
  };
}

function emptyStay(slug = ""): Homestay {
  return {
    slug,
    title: emptyLocalized(),
    city: emptyLocalized(),
    neighborhood: emptyLocalized(),
    summary: emptyLocalized(),
    nightsHint: 2,
    priceFromUsd: 0,
    maxGuests: 2,
    bedrooms: 1,
    beds: 1,
    bathrooms: 1,
    propertyType: "apartment",
    stayType: "homestay",
    lat: 20.9101,
    lng: 107.1839,
    image: "",
    imageAlt: emptyLocalized(),
    photos: [],
    rating: 4.8,
    reviewCount: 0,
    amenities: [],
    tags: [],
    hostNotes: emptyLocalized(),
    gettingHere: emptyLocalized(),
    featured: false,
    opsStatus: "active",
  };
}

function LocalizedFields({
  label,
  value,
  onChange,
  multiline,
}: {
  label: string;
  value: Localized;
  onChange: (next: Localized) => void;
  multiline?: boolean;
}) {
  const Input = multiline ? "textarea" : "input";
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="block text-xs font-medium text-[var(--ink-soft)]">
        {label} (EN)
        <Input
          required
          className={`admin-input mt-1 ${multiline ? "h-20 py-2" : ""}`}
          value={value.en}
          onChange={(event) => onChange({ ...value, en: event.target.value })}
        />
      </label>
      <label className="block text-xs font-medium text-[var(--ink-soft)]">
        {label} (MY)
        <Input
          className={`admin-input mt-1 ${multiline ? "h-20 py-2" : ""}`}
          value={value.my}
          onChange={(event) => onChange({ ...value, my: event.target.value })}
        />
      </label>
    </div>
  );
}

export function CatalogEditor({
  kind,
  initial,
  onClose,
  onSaved,
}: {
  kind: "tour" | "homestay";
  initial: Tour | Homestay | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = initial != null;
  useBodyScrollLock(true);
  const [tour, setTour] = useState<Tour>(() =>
    kind === "tour" ? ((initial as Tour | null) ?? emptyTour()) : emptyTour(),
  );
  const [stay, setStay] = useState<Homestay>(() =>
    kind === "homestay"
      ? ((initial as Homestay | null) ?? emptyStay())
      : emptyStay(),
  );
  const [inclusionsText, setInclusionsText] = useState("");
  const [amenitiesText, setAmenitiesText] = useState("");
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [tagsText, setTagsText] = useState("");
  const [itineraryText, setItineraryText] = useState("[]");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (kind === "tour") {
      const next = (initial as Tour | null) ?? emptyTour();
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs form state with its inputs
      setTour(next);
      setInclusionsText(localizedToLines(next.inclusions ?? []));
      setItineraryText(JSON.stringify(next.itinerary ?? [], null, 2));
    } else {
      const next = (initial as Homestay | null) ?? emptyStay();
      setStay(next);
      setAmenitiesText(localizedToLines(next.amenities ?? []));
      setPhotoUrls([...(next.photos ?? [])]);
      setTagsText((next.tags ?? []).join(", "));
    }
    setError(null);
  }, [kind, initial]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (kind === "tour") {
        let itinerary: unknown[] = [];
        try {
          const parsed = JSON.parse(itineraryText || "[]") as unknown;
          if (!Array.isArray(parsed)) throw new Error("Itinerary must be a JSON array");
          itinerary = parsed;
        } catch (parseError) {
          throw new Error(
            parseError instanceof Error ? parseError.message : "Invalid itinerary JSON",
          );
        }
        const slug = tour.slug.trim().toLowerCase().replace(/\s+/g, "-");
        await upsertTour({
          ...tour,
          slug,
          inclusions: linesToLocalized(inclusionsText),
          itinerary,
        });
      } else {
        const slug = stay.slug.trim().toLowerCase().replace(/\s+/g, "-");
        await upsertHomestay({
          ...stay,
          slug,
          amenities: linesToLocalized(amenitiesText),
          photos: photoUrls.map((part) => part.trim()).filter(Boolean),
          tags: tagsText
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean),
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--jade-deep)]/35 p-4">
      <div
        className="absolute inset-0"
        onClick={onClose}
        aria-hidden
      />
      <form
        onSubmit={(event) => void onSubmit(event)}
        className="admin-panel relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-4">
          <div>
            <h3 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
              {editing ? "Edit" : "Add"} {kind === "tour" ? "tour" : "homestay"}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
              Saved to catalog DB overlay via PUT.
            </p>
          </div>
          <button
            type="button"
            className="admin-icon-btn shrink-0"
            onClick={onClose}
            aria-label={adminCopy.closeAria}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto overscroll-contain scroll-pb-2 px-5 py-4 pb-5">
          {error ? <p className="text-sm text-red-700">{error}</p> : null}

          <label className="block text-xs font-medium text-[var(--ink-soft)]">
            Slug
            <input
              required
              disabled={editing}
              className="admin-input mt-1 disabled:opacity-60"
              value={kind === "tour" ? tour.slug : stay.slug}
              onChange={(event) =>
                kind === "tour"
                  ? setTour((prev) => ({ ...prev, slug: event.target.value }))
                  : setStay((prev) => ({ ...prev, slug: event.target.value }))
              }
              placeholder="ha-long-bay-escape"
            />
          </label>

          {kind === "tour" ? (
            <>
              <LocalizedFields
                label="Title"
                value={tour.title}
                onChange={(title) => setTour((prev) => ({ ...prev, title }))}
              />
              <LocalizedFields
                label="Region"
                value={tour.region}
                onChange={(region) => setTour((prev) => ({ ...prev, region }))}
              />
              <LocalizedFields
                label="Summary"
                value={tour.summary}
                onChange={(summary) => setTour((prev) => ({ ...prev, summary }))}
                multiline
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-[var(--ink-soft)]">
                  Days
                  <input
                    type="number"
                    min={1}
                    required
                    className="admin-input mt-1"
                    value={tour.days}
                    onChange={(event) =>
                      setTour((prev) => ({ ...prev, days: Number(event.target.value) || 1 }))
                    }
                  />
                </label>
                <label className="block text-xs font-medium text-[var(--ink-soft)]">
                  Price from (USD)
                  <input
                    type="number"
                    min={0}
                    required
                    className="admin-input mt-1"
                    value={tour.priceFromUsd}
                    onChange={(event) =>
                      setTour((prev) => ({
                        ...prev,
                        priceFromUsd: Number(event.target.value) || 0,
                      }))
                    }
                  />
                </label>
              </div>
              <ImageUrlField
                label="Cover image URL"
                required
                value={tour.image}
                onChange={(image) => setTour((prev) => ({ ...prev, image }))}
              />
              <LocalizedFields
                label="Image alt"
                value={tour.imageAlt}
                onChange={(imageAlt) => setTour((prev) => ({ ...prev, imageAlt }))}
              />
              <label className="block text-xs font-medium text-[var(--ink-soft)]">
                Inclusions (one per line; optional `en||my`)
                <textarea
                  className="admin-input mt-1 h-24 py-2"
                  value={inclusionsText}
                  onChange={(event) => setInclusionsText(event.target.value)}
                />
              </label>
              <label className="block text-xs font-medium text-[var(--ink-soft)]">
                Itinerary JSON
                <textarea
                  className="admin-input mt-1 h-32 py-2 font-mono text-xs"
                  value={itineraryText}
                  onChange={(event) => setItineraryText(event.target.value)}
                  spellCheck={false}
                />
              </label>
            </>
          ) : (
            <>
              <LocalizedFields
                label="Title"
                value={stay.title}
                onChange={(title) => setStay((prev) => ({ ...prev, title }))}
              />
              <LocalizedFields
                label="City"
                value={stay.city}
                onChange={(city) => setStay((prev) => ({ ...prev, city }))}
              />
              <LocalizedFields
                label="Neighborhood"
                value={stay.neighborhood}
                onChange={(neighborhood) => setStay((prev) => ({ ...prev, neighborhood }))}
              />
              <LocalizedFields
                label="Summary"
                value={stay.summary}
                onChange={(summary) => setStay((prev) => ({ ...prev, summary }))}
                multiline
              />
              <div className="grid gap-3 sm:grid-cols-3">
                <Num
                  label="Nights hint"
                  value={stay.nightsHint}
                  onChange={(nightsHint) => setStay((prev) => ({ ...prev, nightsHint }))}
                />
                <Num
                  label="Price USD"
                  value={stay.priceFromUsd}
                  onChange={(priceFromUsd) => setStay((prev) => ({ ...prev, priceFromUsd }))}
                />
                <Num
                  label="Max guests"
                  value={stay.maxGuests}
                  onChange={(maxGuests) => setStay((prev) => ({ ...prev, maxGuests }))}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-center gap-2 pt-6 text-xs font-medium text-[var(--ink-soft)]">
                  <input
                    type="checkbox"
                    checked={stay.featured === true}
                    onChange={(event) =>
                      setStay((prev) => ({ ...prev, featured: event.target.checked }))
                    }
                  />
                  Featured on site
                </label>
                <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
                  Ops status
                  <Select
                    items={OPS_STATUS_ITEMS}
                    value={stay.opsStatus === "inactive" ? "inactive" : "active"}
                    onValueChange={(value) => {
                      if (value == null) return;
                      setStay((prev) => ({ ...prev, opsStatus: value }));
                    }}
                  >
                    <SelectTrigger aria-label="Homestay ops status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {OPS_STATUS_ITEMS.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
                  Stay type
                  <Select
                    items={STAY_TYPE_ITEMS}
                    value={stay.stayType === "hotel" ? "hotel" : "homestay"}
                    onValueChange={(value) => {
                      if (value == null) return;
                      setStay((prev) => ({ ...prev, stayType: value }));
                    }}
                  >
                    <SelectTrigger aria-label="Stay type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STAY_TYPE_ITEMS.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <label className="block text-xs font-medium text-[var(--ink-soft)]">
                  Property type
                  <input
                    required
                    className="admin-input mt-1"
                    value={stay.propertyType}
                    onChange={(event) =>
                      setStay((prev) => ({ ...prev, propertyType: event.target.value }))
                    }
                    placeholder="apartment / house / room"
                  />
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Num
                  label="Bedrooms"
                  value={stay.bedrooms}
                  onChange={(bedrooms) => setStay((prev) => ({ ...prev, bedrooms }))}
                />
                <Num
                  label="Beds"
                  value={stay.beds}
                  onChange={(beds) => setStay((prev) => ({ ...prev, beds }))}
                />
                <Num
                  label="Bathrooms"
                  value={stay.bathrooms}
                  onChange={(bathrooms) => setStay((prev) => ({ ...prev, bathrooms }))}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-[var(--ink-soft)]">
                  Lat
                  <input
                    type="number"
                    step="any"
                    required
                    className="admin-input mt-1"
                    value={stay.lat}
                    onChange={(event) =>
                      setStay((prev) => ({ ...prev, lat: Number(event.target.value) }))
                    }
                  />
                </label>
                <label className="block text-xs font-medium text-[var(--ink-soft)]">
                  Lng
                  <input
                    type="number"
                    step="any"
                    required
                    className="admin-input mt-1"
                    value={stay.lng}
                    onChange={(event) =>
                      setStay((prev) => ({ ...prev, lng: Number(event.target.value) }))
                    }
                  />
                </label>
              </div>
              <ImageUrlField
                label="Cover image URL"
                required
                value={stay.image}
                onChange={(image) => setStay((prev) => ({ ...prev, image }))}
              />
              <LocalizedFields
                label="Image alt"
                value={stay.imageAlt}
                onChange={(imageAlt) => setStay((prev) => ({ ...prev, imageAlt }))}
              />
              <PhotoUrlList urls={photoUrls} onChange={setPhotoUrls} />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-[var(--ink-soft)]">
                  Rating
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={5}
                    className="admin-input mt-1"
                    value={stay.rating}
                    onChange={(event) =>
                      setStay((prev) => ({ ...prev, rating: Number(event.target.value) || 0 }))
                    }
                  />
                </label>
                <Num
                  label="Review count"
                  value={stay.reviewCount}
                  onChange={(reviewCount) => setStay((prev) => ({ ...prev, reviewCount }))}
                />
              </div>
              <label className="block text-xs font-medium text-[var(--ink-soft)]">
                Amenities (one per line; optional `en||my`)
                <textarea
                  className="admin-input mt-1 h-24 py-2"
                  value={amenitiesText}
                  onChange={(event) => setAmenitiesText(event.target.value)}
                />
              </label>
              <label className="block text-xs font-medium text-[var(--ink-soft)]">
                Tags (comma-separated)
                <input
                  className="admin-input mt-1"
                  value={tagsText}
                  onChange={(event) => setTagsText(event.target.value)}
                />
              </label>
              <LocalizedFields
                label="Host notes"
                value={stay.hostNotes}
                onChange={(hostNotes) => setStay((prev) => ({ ...prev, hostNotes }))}
                multiline
              />
              <LocalizedFields
                label="Getting here / transfers"
                value={stay.gettingHere ?? emptyLocalized()}
                onChange={(gettingHere) => setStay((prev) => ({ ...prev, gettingHere }))}
                multiline
              />
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--line)] px-5 py-4">
          <button type="button" className="admin-btn admin-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="admin-btn admin-btn-primary"
          >
            {busy ? "Saving…" : editing ? "Save changes" : "Create"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Num({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block text-xs font-medium text-[var(--ink-soft)]">
      {label}
      <input
        type="number"
        min={0}
        required
        className="admin-input mt-1"
        value={value}
        onChange={(event) => onChange(Number(event.target.value) || 0)}
      />
    </label>
  );
}
