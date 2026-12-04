"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  upsertHomestay,
  upsertTour,
  type Homestay,
  type Tour,
} from "@/lib/api";

type Localized = { en: string; my: string };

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
    propertyType: "homestay",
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
  const [photosText, setPhotosText] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [itineraryText, setItineraryText] = useState("[]");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (kind === "tour") {
      const next = (initial as Tour | null) ?? emptyTour();
      setTour(next);
      setInclusionsText(localizedToLines(next.inclusions ?? []));
      setItineraryText(JSON.stringify(next.itinerary ?? [], null, 2));
    } else {
      const next = (initial as Homestay | null) ?? emptyStay();
      setStay(next);
      setAmenitiesText(localizedToLines(next.amenities ?? []));
      setPhotosText((next.photos ?? []).join(", "));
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
          photos: photosText
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean),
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--jade-deep)]/35 p-4 sm:items-center">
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
          <button type="button" className="admin-btn admin-btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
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
              <div className="grid gap-3 sm:grid-cols-3">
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
                <label className="block text-xs font-medium text-[var(--ink-soft)]">
                  Image URL
                  <input
                    required
                    className="admin-input mt-1"
                    value={tour.image}
                    onChange={(event) =>
                      setTour((prev) => ({ ...prev, image: event.target.value }))
                    }
                  />
                </label>
              </div>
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
              <div className="grid gap-3 sm:grid-cols-4">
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
                <label className="block text-xs font-medium text-[var(--ink-soft)]">
                  Property type
                  <input
                    required
                    className="admin-input mt-1"
                    value={stay.propertyType}
                    onChange={(event) =>
                      setStay((prev) => ({ ...prev, propertyType: event.target.value }))
                    }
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
              <label className="block text-xs font-medium text-[var(--ink-soft)]">
                Cover image URL
                <input
                  required
                  className="admin-input mt-1"
                  value={stay.image}
                  onChange={(event) =>
                    setStay((prev) => ({ ...prev, image: event.target.value }))
                  }
                />
              </label>
              <LocalizedFields
                label="Image alt"
                value={stay.imageAlt}
                onChange={(imageAlt) => setStay((prev) => ({ ...prev, imageAlt }))}
              />
              <label className="block text-xs font-medium text-[var(--ink-soft)]">
                Photos (comma-separated URLs)
                <textarea
                  className="admin-input mt-1 h-20 py-2"
                  value={photosText}
                  onChange={(event) => setPhotosText(event.target.value)}
                />
              </label>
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
