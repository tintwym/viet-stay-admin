"use client";

import { BedDouble, Building2, CheckCircle2, Clock, Home, Map as MapIcon, Star, Wrench } from "lucide-react";
import { CatalogEditor } from "@/components/catalog-editor";
import { OpsPanel } from "@/components/ops-panel";
import { PackageEditor } from "@/components/package-editor";
import {
  createAdminRoom, deleteAdminRoom, deleteHomestay, deletePackage, deleteTour, getGuestSiteUrl, updateAdminRoom,
  upsertHomestay, upsertPackage, upsertTour, type Homestay, type Tour, type TravelPackage,
} from "@/lib/api";
import { api, en, fmtDate, label, list, loc, locList, num, slugify, sum, type Doc, type L, type Rec } from "@/lib/ws/core";
import { roomPrice, tourDays, type TourDay } from "@/lib/ws/model";
import { useWs, type Ws } from "./context";
import { MapView, opts, plain, VideoList, type Field } from "./form";
import { pick, removeSplit, ResourceView, saveSplit, stored, type Action, type Resource } from "./resource";
import { approvalActions, BookingsCard, DocsCard, HistoryCard, int, ListingCard, ModulePage, NotesCard, orNull, providerOpts, rangeFields, SchedulesCard, serviceOpts, statusAction, str, toOpts } from "./shared";
import { Badge, Card, Chips, Facts, Gallery, MiniTable, Stat, Stars, Stats } from "./ui";

const FACILITIES = ["Wi-Fi", "Parking", "Swimming pool", "Kitchen", "Air conditioning", "Breakfast", "Washer", "Garden", "Elevator", "Airport shuttle"];
const ROOM_FACILITIES = ["Air conditioning", "Private bathroom", "Hot water", "TV", "Balcony", "Minibar", "Safe", "Work desk", "Wi-Fi"];
export const TRIP_CATEGORIES = ["Adventure", "Cultural", "Food", "Nature", "Sightseeing", "Beach", "Trekking"];
export const STAY_CATEGORIES = ["house", "villa", "apartment", "room", "bungalow", "farmstay"];
export const ROOM_TYPES = ["single", "double", "twin", "family", "dormitory", "suite", "deluxe"];
const APPROVALS = ["approved", "pending", "changes_requested", "rejected"];
const VERIFY = ["pending", "verified", "rejected"];

/** Slugs handed out against one snapshot, so rows of the same import batch cannot collide. */
const claimed = new WeakMap<object, Set<string>>();

export function newSlug(ws: Ws, kind: string, name: string) {
  const taken = claimed.get(ws.m.services) ?? new Set<string>();
  claimed.set(ws.m.services, taken);
  const base = slugify(name) || `listing-${Date.now()}`;
  let slug = base;
  for (let i = 2; ws.m.services.has(`${kind}:${slug}`) || taken.has(`${kind}:${slug}`); i++) slug = `${base}-${i}`;
  taken.add(`${kind}:${slug}`);
  return slug;
}

// ---------------------------------------------------------------- places

/** [names, latitude, longitude, tour region filter]. The first name is the display name. */
const PLACES: [string[], number, number, string][] = [
  [["Da Nang", "Danang"], 16.0544, 108.2022, "da-nang"],
  [["Hanoi", "Ha Noi"], 21.0285, 105.8542, "north"],
  [["Ho Chi Minh City", "Ho Chi Minh", "Saigon", "Sai Gon", "HCMC", "TPHCM", "TP HCM"], 10.7769, 106.7009, ""],
  [["Hoi An"], 15.8801, 108.338, "central"],
  [["Hue"], 16.4637, 107.5909, "central"],
  [["Sapa", "Sa Pa"], 22.3364, 103.8438, "north"],
  [["Ha Long", "Halong"], 20.9599, 107.0425, "north"],
  [["Ninh Binh"], 20.2506, 105.9745, "north"],
  [["Tam Coc"], 20.2157, 105.937, "north"],
  [["Mai Chau"], 20.6601, 105.0835, "north"],
  [["Pu Luong"], 20.4536, 105.1717, "north"],
  [["Ha Giang"], 22.8233, 104.9836, "north"],
  [["Dong Van"], 23.2776, 105.3627, "north"],
  [["Cao Bang"], 22.6657, 106.2577, "north"],
  [["Moc Chau"], 20.8447, 104.6406, "north"],
  [["Mu Cang Chai"], 21.8517, 104.0897, "north"],
  [["Cat Ba"], 20.7278, 107.0482, "north"],
  [["Hai Phong", "Haiphong"], 20.8449, 106.6881, "north"],
  [["Bac Ha"], 22.5386, 104.2908, "north"],
  [["Ba Be"], 22.4167, 105.6167, "north"],
  [["Dien Bien Phu"], 21.386, 103.023, "north"],
  [["Tam Dao"], 21.4567, 105.6447, "north"],
  [["Phong Nha"], 17.5904, 106.2834, "central"],
  [["Dong Hoi"], 17.4689, 106.6223, "central"],
  [["Lang Co"], 16.2333, 108.0833, "central"],
  [["Tam Ky"], 15.5736, 108.474, "central"],
  [["Quy Nhon", "Qui Nhon"], 13.782, 109.2197, "central"],
  [["Tuy Hoa"], 13.0955, 109.3209, "central"],
  [["Nha Trang"], 12.2388, 109.1967, "central"],
  [["Da Lat", "Dalat"], 11.9404, 108.4583, ""],
  [["Mui Ne"], 10.9333, 108.2833, ""],
  [["Phan Thiet"], 10.9289, 108.1021, ""],
  [["Vung Tau"], 10.346, 107.0843, ""],
  [["Con Dao"], 8.6833, 106.6, ""],
  [["Phu Quoc"], 10.2167, 103.9597, ""],
  [["Can Tho"], 10.0452, 105.7469, "mekong"],
  [["Ben Tre"], 10.2434, 106.3756, "mekong"],
  [["My Tho"], 10.36, 106.36, "mekong"],
  [["Cai Be"], 10.3386, 106.0322, "mekong"],
  [["Vinh Long"], 10.2537, 105.9722, "mekong"],
  [["Chau Doc"], 10.7, 105.1167, "mekong"],
];

const words = (s: unknown) => ` ${slugify(str(s)).replace(/-/g, " ")} `;
const mentions = (text: string, name: string) => text.includes(words(name));

/** Center of a well-known Vietnamese place named in the text, taking the one mentioned first. */
export function cityCenter(...texts: unknown[]) {
  for (const t of texts) {
    const text = words(t);
    let best: { name: string; lat: number; lng: number; at: number } | null = null;
    for (const [names, lat, lng] of PLACES) {
      for (const n of names) {
        const at = text.indexOf(words(n));
        if (at >= 0 && (!best || at < best.at)) best = { name: names[0], lat, lng, at };
      }
    }
    if (best) return best;
  }
  return null;
}
const isCityCenter = (v: Doc) => PLACES.some(([, lat, lng]) => lat === num(v.lat) && lng === num(v.lng));
const blank = (v: unknown) => v === "" || v == null;

export const HUBS: [string, string][] = [["da-nang", "Da Nang"], ["north", "North"], ["central", "Central"], ["mekong", "Mekong"]];
const HUB_WORDS: [string, string[]][] = [
  ["da-nang", ["Ba Na", "Son Tra", "My Khe", "Marble Mountain", "Marble Mountains", "Hai Van", "My Son"]],
  ["mekong", ["Mekong", "Cuu Long"]],
  ["north", ["North", "Northern", "Mien Bac"]],
  ["central", ["Central", "Mien Trung", "Quang Binh", "Quang Nam"]],
];

/** Website region filter for a destination, or "" when it is not recognized. */
export function guessHub(destination: unknown) {
  const text = words(destination);
  const hits = PLACES.filter(([names]) => names.some((n) => mentions(text, n))).map((p) => p[3]);
  for (const [hub, names] of HUB_WORDS) if (names.some((n) => mentions(text, n))) hits.push(hub);
  // "Da Nang & Hoi An" is a Da Nang trip on the website.
  return hits.includes("da-nang") ? "da-nang" : hits.find(Boolean) ?? "";
}

const translated = (l?: L | null) => !!l && [l.my, l.vi].some((t) => !!str(t) && str(t) !== str(l.en));
/** True when editing English text that has its own Burmese or Vietnamese translation. */
export const editsTranslated = (...pairs: [L | null | undefined, unknown][]) => pairs.some(([l, next]) => translated(l) && str(next) !== str(l!.en));
export const editsTranslatedList = (prev: L[] | null | undefined, next: string[]) => (prev ?? []).some((l) => translated(l) && !next.includes(str(l.en)));
export const TRANSLATION_HINT = "This text has Burmese or Vietnamese translations. Update them in the translations editor";

const translationField = (edited: (v: Doc) => boolean): Field => ({
  key: "translationHint", label: "", type: "custom", show: edited,
  render: () => <p className="text-xs text-amber-700">{TRANSLATION_HINT} (the Translations action on this record).</p>,
});

function listingActions(ws: Ws, collection: string, live: string): Action[] {
  return [
    ...approvalActions(ws, collection, { status: live }),
    statusAction(collection, "Activate", "status", live, { ok: "Activated" }),
    statusAction(collection, "Deactivate", "status", "inactive", { ok: "Deactivated" }),
    { label: "Feature", bulk: true, show: (r) => !r.featured, run: (r) => api.patch(collection, r.id, { featured: true }), ok: "Featured on the website" },
    { label: "Unfeature", bulk: true, show: (r) => !!r.featured, run: (r) => api.patch(collection, r.id, { featured: false }), ok: "Removed from featured" },
  ];
}

function ApprovalNote({ r }: { r: Rec }) {
  if (!r.approvalNote || r.approval === "approved") return null;
  return <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><b>{label(r.approval)}:</b> {r.approvalNote}</div>;
}

// ---------------------------------------------------------------- providers

export function providersRes(ws: Ws, module = "homestays"): Resource {
  const { m } = ws;
  return {
    name: "Provider", module, rows: m.providers, title: (r) => r.name, importable: true,
    empty: "Add homeowners and tour operators to assign listings and track payouts",
    subtitle: (r) => <><Badge value={r.status} /><Badge value={r.approval} /><span>{label(r.type)}</span></>,
    statuses: ["active", "inactive", "suspended"],
    filters: [{ key: "type", label: "Type", options: ["host", "operator", "both"] }, { key: "approval", label: "Approval", options: APPROVALS }],
    cols: [
      { key: "name", label: "Provider", type: "person", img: (r) => r.image, sub: (r) => r.email },
      { key: "type", label: "Type", get: (r) => label(r.type) },
      { key: "phone", label: "Phone" },
      { key: "location", label: "Location" },
      { key: "services", label: "Services" },
      { key: "sales", label: "Sales", type: "money" },
      { key: "approval", label: "Approval", type: "status" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { type: module === "packages" ? "operator" : "host", status: "active", approval: "pending", verification: "pending" },
    fields: [
      { key: "name", label: "Business name", required: true },
      { key: "type", label: "Provider type", type: "select", required: true, options: ["host", "operator", "both"] },
      { key: "contact", label: "Contact person" },
      { key: "phone", label: "Phone", type: "tel" },
      { key: "email", label: "Email", type: "email" },
      { key: "location", label: "Province / City", type: "combo", options: m.destinations },
      { key: "commission", label: "Custom commission %", type: "number", min: 0, max: 100, hint: "Leave empty to use the default rate." },
      { key: "bankAccount", label: "Bank account for payouts" },
      { key: "verification", label: "Verification", type: "select", required: true, options: VERIFY },
      { key: "approval", label: "Approval", type: "select", required: true, options: APPROVALS },
      { key: "status", label: "Account status", type: "select", required: true, options: ["active", "inactive", "suspended"] },
      { key: "image", label: "Logo", type: "image", wide: true },
      { key: "documents", label: "Business documents", type: "docs" },
    ],
    save: (v, r) => {
      const body = pick(v, ["name", "type", "contact", "phone", "email", "location", "commission", "bankAccount", "verification", "approval", "status", "image", "documents"]);
      return stored("providers").save(body, r);
    },
    remove: stored("providers").remove,
    canRemove: (r) => r.services === 0,
    actions: [...approvalActions(ws, "providers"), statusAction("providers", "Activate", "status", "active"), statusAction("providers", "Suspend", "status", "suspended", { tone: "danger" })],
    top: (r) => <ApprovalNote r={r} />,
    detail: (r) => (
      <>
        <Card title="Performance"><Facts items={[["Services", r.services], ["Bookings", r.bookings], ["Sales", ws.money(r.sales)], ["Earned", ws.money(r.earned)], ["Paid out", ws.money(r.paidOut)], ["Rating", <Stars key="r" value={r.rating} />]]} /></Card>
        <BookingsCard rows={m.bookings.filter((b) => b.providerId === r.id)} />
        <HistoryCard ids={[r.id]} />
      </>
    ),
  };
}

// ---------------------------------------------------------------- homestays

const STAY_EXT = ["address", "contactName", "contactPhone", "contactEmail", "province", "providerId", "verification", "approval", "status", "featured", "checkInTime", "checkOutTime", "smokingAllowed", "petsAllowed", "houseRules", "propertyType"];

export function homestaysRes(ws: Ws): Resource {
  const { m } = ws;
  const types = m.categories("homestay", STAY_CATEGORIES);
  const fields: Field[] = [
    { section: "Information", key: "name", label: "Property name", required: true, wide: true },
    { key: "description", label: "Description", type: "textarea", required: true },
    translationField((v) => !!v.core && editsTranslated([v.core.title, v.name], [v.core.summary, v.description], [v.core.city, v.city], [v.core.neighborhood, v.district || v.city], [v.core.hostNotes, v.hostNotes])),
    { key: "propertyType", label: "Property type", type: "select", required: true, options: types },
    { key: "stayType", label: "Listing category", type: "select", required: true, options: ["homestay", "hotel"] },
    { key: "price", label: "Price per night", type: "money", required: true },
    { key: "maxGuests", label: "Max guests", type: "number", min: 1, required: true },
    { key: "bedrooms", label: "Bedrooms", type: "number", min: 0 },
    { key: "beds", label: "Beds", type: "number", min: 0 },
    { key: "bathrooms", label: "Bathrooms", type: "number", min: 0 },
    { key: "providerId", label: "Owner / provider", type: "select", options: providerOpts(m), placeholder: "An Việt (in-house)" },
    { key: "contactName", label: "Contact person" },
    { key: "contactPhone", label: "Contact phone", type: "tel" },
    { key: "contactEmail", label: "Contact email", type: "email" },
    { key: "hostNotes", label: "Host notes", type: "textarea", max: 2 },
    { section: "Photos & facilities", key: "images", label: "Property photos", type: "images" },
    { key: "facilities", label: "Facilities", type: "tags", options: FACILITIES },
    { key: "tags", label: "Search tags", type: "tags", options: ["beach", "wifi", "ac", "kitchen", "family", "pool"] },
    { section: "Location", key: "address", label: "Street address", wide: true },
    { key: "province", label: "Province" },
    { key: "city", label: "City", type: "combo", required: true, options: m.destinations },
    { key: "district", label: "District / area" },
    { key: "map", label: "Map location", type: "map", requiredIf: (v) => !v.id, hint: "Filled with the city center for well-known cities. Enter coordinates for other places." },
    { key: "gettingHere", label: "Getting here", type: "textarea", max: 2 },
    { section: "House rules", key: "checkInTime", label: "Check-in time", type: "time" },
    { key: "checkOutTime", label: "Check-out time", type: "time" },
    { key: "smokingAllowed", label: "Smoking allowed", type: "check" },
    { key: "petsAllowed", label: "Pets allowed", type: "check" },
    { key: "houseRules", label: "Other house rules", type: "textarea", max: 4 },
    { section: "Status", key: "status", label: "Property status", type: "select", required: true, options: ["active", "inactive", "pending", "suspended"] },
    { key: "approval", label: "Approval", type: "select", required: true, options: APPROVALS },
    { key: "verification", label: "Ownership verification", type: "select", required: true, options: VERIFY },
    { key: "featured", label: "Featured on the website", type: "check" },
    { key: "documents", label: "Ownership documents", type: "docs" },
  ];
  return {
    name: "Homestay", module: "homestays", rows: m.homestays, title: (r) => r.name, importable: true, facts: false, fields,
    subtitle: (r) => <><Badge value={r.status} /><Badge value={r.approval} /><span>{[r.district, r.city].filter(Boolean).join(", ")}</span></>,
    statuses: ["active", "pending", "inactive", "suspended"],
    filters: [{ key: "city", label: "City" }, { key: "propertyType", label: "Type", options: types }, { key: "provider", label: "Owner" }],
    card: (r) => <ListingCard r={r} meta={`${[r.district, r.city].filter(Boolean).join(", ")} · ${label(r.propertyType)}`} price={ws.money(r.price)} unit="/ night" />,
    cols: [
      { key: "name", label: "Property", type: "media", sub: (r) => [r.district, r.city].filter(Boolean).join(", ") },
      { key: "propertyType", label: "Type", get: (r) => label(r.propertyType) },
      { key: "provider", label: "Owner" },
      { key: "price", label: "Per night", type: "money" },
      { key: "totalRooms", label: "Rooms" },
      { key: "rating", label: "Rating", type: "rating" },
      { key: "approval", label: "Approval", type: "status" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { propertyType: "house", stayType: "homestay", maxGuests: 2, bedrooms: 1, beds: 1, bathrooms: 1, city: "Da Nang", checkInTime: "14:00", checkOutTime: "12:00", status: "active", approval: m.settings.requireApproval ? "pending" : "approved", verification: "pending", featured: false },
    formDefaults: { lat: 16.0544, lng: 108.2022 },
    importFields: [{ key: "lat", label: "Latitude", type: "number" }, { key: "lng", label: "Longitude", type: "number" }],
    derive: (v, p) => {
      if (v.id || (p.city === undefined && p.province === undefined)) return v;
      if (!(blank(v.lat) && blank(v.lng)) && !isCityCenter(v)) return v;
      const at = cityCenter(v.city, v.province);
      return { ...v, lat: at?.lat ?? "", lng: at?.lng ?? "" };
    },
    save: async (v, r) => {
      const c: Partial<Homestay> = r?.core ?? {};
      let at = { lat: num(v.lat), lng: num(v.lng) };
      if (!r && (blank(v.lat) || blank(v.lng))) {
        const center = blank(v.lat) && blank(v.lng) ? cityCenter(v.city, v.province) : null;
        if (!center) throw new Error(`No known location for "${str(v.city)}". Add this property from the Homestays page with its latitude and longitude.`);
        at = center;
      }
      if (!r && (Math.abs(at.lat) > 90 || Math.abs(at.lng) > 180)) throw new Error("Latitude must be within ±90 and longitude within ±180");
      const slug = r?.id ?? newSlug(ws, "homestay", v.name);
      const images = list<string>(v.images);
      const image = images[0] ?? "/images/hoi-an-house.jpg";
      const t = str(v.propertyType).toLowerCase();
      const core = {
        ...c, slug, title: loc(v.name, c.title), city: loc(v.city, c.city), neighborhood: loc(v.district || v.city, c.neighborhood), summary: loc(v.description, c.summary),
        nightsHint: c.nightsHint ?? 2, priceFromUsd: int(v.price), maxGuests: int(v.maxGuests, 2), bedrooms: int(v.bedrooms, 1), beds: int(v.beds, 1), bathrooms: int(v.bathrooms, 1),
        propertyType: ["house", "room", "apartment"].includes(t) ? t : "house", stayType: v.stayType || "homestay",
        lat: at.lat, lng: at.lng, image, imageAlt: c.imageAlt ?? loc(v.name), photos: images.length ? images : [image],
        rating: c.rating ?? 0, reviewCount: c.reviewCount ?? 0, amenities: locList(list(v.facilities), c.amenities), tags: list(v.tags),
        hostNotes: loc(v.hostNotes ?? "", c.hostNotes), gettingHere: v.gettingHere ? loc(v.gettingHere, c.gettingHere) : c.gettingHere ?? null,
        featured: !!v.featured, opsStatus: v.status === "active" ? "active" : "inactive",
      } as Homestay;
      await upsertHomestay(core);
      await api.patch("homestays", slug, { ...pick(v, [...STAY_EXT, "documents"]), name: core.title.en });
      return slug;
    },
    remove: (r) => removeSplit("homestays", r, () => deleteHomestay(r.id)),
    canRemove: (r) => !r.seeded,
    actions: [
      ...listingActions(ws, "homestays", "active"),
      { label: "Add room", dialog: true, show: () => ws.can("rooms"), run: (r) => ws.go({ module: "rooms", create: true, preset: { staySlug: r.id } }) },
      { label: "Translations", dialog: true, run: (r) => ws.modal((close) => <CatalogEditor kind="homestay" initial={r.core} onClose={close} onSaved={() => { close(); void ws.reload(); }} />) },
      { label: "View on site", always: true, dialog: true, run: (r) => void window.open(`${getGuestSiteUrl()}/homestays/${r.id}`, "_blank") },
    ],
    detail: (r) => (
      <>
        <ApprovalNote r={r} />
        <Gallery images={r.images} />
        <Card title="Property information">
          <p className="mb-4 text-sm">{r.description}</p>
          <Facts items={[["Type", label(r.propertyType)], ["Price per night", ws.money(r.price)], ["Owner", r.provider], ["Max guests", r.maxGuests], ["Bedrooms / beds", `${r.bedrooms} / ${r.beds}`], ["Bathrooms", r.bathrooms], ["Contact", r.contactName], ["Phone", r.contactPhone], ["Email", r.contactEmail], ["Verification", <Badge key="v" value={r.verification} />], ["Rating", <Stars key="r" value={r.rating} />], ["Property ID", r.id]]} />
          <div className="mt-4"><Chips items={r.facilities} /></div>
        </Card>
        <Card title="Location"><p className="mb-3 text-sm">{[r.address, r.district, r.city, r.province].filter(Boolean).join(", ")}</p><MapView lat={r.lat} lng={r.lng} /></Card>
        <Card title="House rules">
          <Facts items={[["Check-in", r.checkInTime], ["Check-out", r.checkOutTime], ["Smoking / pets", `${r.smokingAllowed ? "Smoking allowed" : "No smoking"} · ${r.petsAllowed ? "Pets allowed" : "No pets"}`]]} />
          {r.houseRules ? <p className="mt-3 text-sm whitespace-pre-line">{r.houseRules}</p> : null}
        </Card>
        <Card title="Rooms"><MiniTable head={["Room", "Type", "Price", "Inventory", "Status"]} empty="No rooms added" onRow={(id) => ws.go({ module: "rooms", id })} rows={m.rooms.filter((x) => x.staySlug === r.id).map((x) => ({ id: x.id, cells: [x.name, x.category, ws.money(x.price), x.inventoryCount, <Badge key="s" value={x.status} />] }))} /></Card>
        <BookingsCard rows={m.bookings.filter((b) => b.selection === r.key)} />
        <DocsCard collection="homestays" id={r.id} module="homestays" title="Ownership documents" />
        <HistoryCard ids={[r.id]} />
      </>
    ),
  };
}

export function HomestaysPage() {
  const ws = useWs();
  const h = ws.m.homestays;
  return (
    <ModulePage title="Homestay Management" subtitle="Manage properties, owners, and approvals across the platform." image="/images/sapa-homestay.jpg"
      top={<Stats>
        <Stat icon={Home} label="Properties" value={h.length} />
        <Stat icon={CheckCircle2} tone="blue" label="Active" value={h.filter((x) => x.status === "active").length} />
        <Stat icon={Clock} tone="gold" label="Awaiting approval" value={h.filter((x) => x.approval === "pending").length} />
        <Stat icon={Building2} tone="violet" label="Providers" value={ws.m.providers.length} />
      </Stats>}
      tabs={[
        { id: "all", label: "Homestays", render: () => <ResourceView res={homestaysRes(ws)} /> },
        { id: "providers", label: "Owners & providers", count: ws.m.providers.filter((p) => p.approval === "pending").length, render: () => <ResourceView res={providersRes(ws)} /> },
      ]} />
  );
}

// ---------------------------------------------------------------- rooms

const roomBody = (v: Doc) => ({
  staySlug: v.staySlug, name: str(v.name), roomType: ROOM_TYPES.includes(v.roomType) ? v.roomType : "other",
  capacityAdults: int(v.capacityAdults, 1), capacityChildren: int(v.capacityChildren), facilities: list<string>(v.facilities),
  priceUsd: int(v.price), inventoryCount: int(v.inventoryCount, 1),
  status: v.active === "inactive" ? "inactive" : v.condition === "available" || !v.condition ? "active" : v.condition,
  notes: orNull(v.notes), imageUrl: list<string>(v.images)[0] ?? null,
});

export function roomsRes(ws: Ws): Resource {
  const { m } = ws;
  const custom = m.recs("categories").filter((c) => c.kind === "room" && c.status !== "inactive").map((c) => String(c.name));
  const rows = m.rooms.map((r) => ({ ...r, roomType: r.roomType === "other" && r.customType ? r.customType : r.roomType }));
  const set = (text: string, status: string): Action => ({ label: text, bulk: true, show: (r) => r.status !== status, run: (r) => updateAdminRoom(r.id, { ...roomBody(r), status }) });
  return {
    name: "Room", module: "rooms", rows, title: (r) => r.name, importable: true,
    empty: "Add rooms to track inventory, pricing, and availability",
    subtitle: (r) => <><Badge value={r.status} /><span>{r.property}</span></>,
    statuses: ["active", "maintenance", "unavailable", "inactive"],
    filters: [{ key: "property", label: "Property" }, { key: "category", label: "Type" }],
    cols: [
      { key: "name", label: "Room", type: "media", img: (r) => r.image || m.stayById.get(r.staySlug)?.image, sub: (r) => r.property },
      { key: "category", label: "Type" },
      { key: "cap", label: "Capacity", get: (r) => `${r.capacityAdults} adults${r.capacityChildren ? `, ${r.capacityChildren} children` : ""}` },
      { key: "price", label: "Standard price", type: "money" },
      { key: "today", label: "Tonight", type: "money", get: (r) => roomPrice(r, m.now) },
      { key: "inventoryCount", label: "Inventory" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { roomType: "double", capacityAdults: 2, capacityChildren: 0, inventoryCount: 1, active: "active", condition: "available", bedType: "Queen" },
    fields: [
      { section: "Room", key: "staySlug", label: "Property", type: "select", required: true, options: toOpts(m.homestays) },
      { key: "name", label: "Room name", required: true },
      { key: "roomType", label: "Room type", type: "select", required: true, options: [...ROOM_TYPES, ...plain(custom), "other"] },
      { key: "inventoryCount", label: "Rooms available (inventory)", type: "number", min: 0, max: 500, required: true },
      { key: "capacityAdults", label: "Max adults", type: "number", min: 1, max: 20, required: true },
      { key: "capacityChildren", label: "Max children", type: "number", min: 0, max: 20 },
      { key: "bedType", label: "Bed type", type: "combo", options: ["Single", "Double", "Queen", "King", "Twin", "Bunk"] },
      { key: "bathroom", label: "Bathroom", type: "select", options: ["private", "shared"] },
      { key: "facilities", label: "Facilities", type: "tags", options: ROOM_FACILITIES },
      { key: "images", label: "Room photos", type: "images" },
      { section: "Pricing", key: "price", label: "Standard price / night", type: "money", required: true },
      { key: "weekendPrice", label: "Weekend price (Fri & Sat)", type: "money" },
      { key: "pricing", label: "Seasonal, holiday & peak pricing", type: "rows", addLabel: "Add price period", fields: [
        { key: "kind", label: "Type", type: "select", options: ["seasonal", "holiday", "peak"] }, { key: "name", label: "Name" }, { key: "price", label: "Price / night", type: "money" },
        { key: "from", label: "From", type: "date" }, { key: "to", label: "To", type: "date" }] },
      { section: "Availability", key: "active", label: "Room status", type: "select", required: true, options: ["active", "inactive"] },
      { key: "condition", label: "Maintenance status", type: "select", required: true, options: opts([["available", "Available"], ["maintenance", "Under maintenance"], ["unavailable", "Unavailable"]]) },
      { key: "unavailable", label: "Unavailable dates", type: "rows", addLabel: "Block dates", fields: rangeFields() },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    save: (v, r) => {
      const isCustom = !ROOM_TYPES.includes(v.roomType) && v.roomType !== "other";
      return saveSplit("rooms", r, { ...v, customType: isCustom ? v.roomType : "", category: isCustom ? v.roomType : "" }, ["images", "bedType", "bathroom", "weekendPrice", "pricing", "unavailable", "customType", "category"], () => (r ? updateAdminRoom(r.id, roomBody(v)) : createAdminRoom(roomBody(v))));
    },
    remove: (r) => removeSplit("rooms", r, () => deleteAdminRoom(r.id)),
    actions: [set("Mark available", "active"), set("Maintenance", "maintenance"), set("Mark unavailable", "unavailable"), set("Deactivate", "inactive")],
    detail: (r) => <BookingsCard rows={m.bookings.filter((b) => b.roomId === r.id)} />,
  };
}

export function RoomsPage() {
  const ws = useWs();
  const { m } = ws;
  const count = (s: string) => sum(m.rooms.filter((r) => r.status === s), (r) => r.inventoryCount);
  return (
    <ModulePage title="Room Management" subtitle="Manage room inventory, pricing, and availability in each property." image="/images/stays/han-river-1.jpg"
      top={<Stats>
        <Stat icon={BedDouble} label="Total rooms" value={sum(m.rooms, (r) => r.inventoryCount)} hint={`${m.rooms.length} room types`} />
        <Stat icon={CheckCircle2} tone="blue" label="Available" value={count("active")} />
        <Stat icon={Wrench} tone="gold" label="Under maintenance" value={count("maintenance")} />
        <Stat icon={Clock} tone="red" label="Unavailable / inactive" value={count("unavailable") + count("inactive")} />
      </Stats>}
      tabs={[
        { id: "all", label: "Rooms", render: () => <ResourceView res={roomsRes(ws)} /> },
        { id: "calendar", label: "Availability calendar", render: () => (
          <OpsPanel blocks={m.s.blocks} bookings={m.s.bookings} stays={m.s.homestays} packages={m.s.packages} labels={m.labels}
            readOnly={!ws.can("rooms")} onChanged={() => void ws.reload()} onOpenInquiry={(id) => ws.go({ module: "bookings", id })} />
        ) },
      ]} />
  );
}

// ---------------------------------------------------------------- trips

const TRIP_EXT = ["category", "locations", "providerId", "nights", "childPrice", "groupPrice", "groupSize", "exclusions", "minParticipants", "maxParticipants", "meetingPoint", "cancellationPolicy", "videos", "status", "approval", "featured"];

const dayText = (d: TourDay) => (d.blocks ?? []).map((b) => [en(b.title), en(b.detail)].filter(Boolean).join(": ")).join("\n");

/** Pairs rows with their original days by content first, so removing or moving a day keeps translations. */
function matchDays(rows: Doc[], prev: TourDay[]): (TourDay | undefined)[] {
  const olds = prev.map((d) => ({ title: str(en(d.title)), text: str(dayText(d)) }));
  const used = new Set<number>();
  const out: (TourDay | undefined)[] = rows.map(() => undefined);
  const take = (i: number, j: number) => { used.add(j); out[i] = prev[j]; };
  const pass = (same: (d: Doc, o: { title: string; text: string }) => boolean) => rows.forEach((d, i) => {
    if (out[i]) return;
    const ok = (j: number) => j < olds.length && !used.has(j) && same(d, olds[j]);
    const j = ok(i) ? i : olds.findIndex((_, n) => ok(n));
    if (j >= 0) take(i, j);
  });
  pass((d, o) => str(d.title) === o.title && str(d.detail) === o.text);
  pass((d, o) => !!o.text && str(d.detail) === o.text);
  pass((d, o) => str(d.title) === o.title);
  rows.forEach((_, i) => { if (!out[i] && i < prev.length && !used.has(i)) take(i, i); });
  return out;
}

function toTourDays(rows: Doc[], prev: TourDay[]): TourDay[] {
  const kept = rows.filter((d) => str(d.title));
  const matched = matchDays(kept, prev);
  return kept.map((d, i) => {
    const old = matched[i];
    const oldText = old ? dayText(old) : null;
    const title = loc(d.title, old?.title);
    if (old && oldText === str(d.detail)) return { ...old, day: i + 1, title };
    const lines = str(d.detail).split("\n").filter((l) => l.trim());
    const parts = ["morning", "afternoon", "evening"];
    const blocks = (lines.length ? lines : [str(d.title)]).map((l, n) => {
      const at = l.indexOf(": ");
      return { part: parts[Math.min(n, 2)], title: loc(at > 0 ? l.slice(0, at) : l), detail: loc(at > 0 ? l.slice(at + 2) : "") };
    });
    return { day: i + 1, title, blocks };
  });
}

export function tripsRes(ws: Ws): Resource {
  const { m } = ws;
  const cats = m.categories("trip", TRIP_CATEGORIES);
  const isPkg = (v: Doc) => v.kind === "package";
  return {
    name: "Trip package", module: "packages", rows: m.trips, title: (r) => r.name, importable: true, facts: false,
    subtitle: (r) => <><Badge value={r.status} /><Badge value={r.approval} /><span>{r.destination} · {r.days}D{r.nights}N</span></>,
    statuses: ["published", "draft", "inactive", "suspended"],
    filters: [{ key: "category", label: "Category" }, { key: "destination", label: "Destination" }, { key: "kind", label: "Format", options: opts([["tour", "Tour"], ["package", "Combo package"]]) }],
    card: (r) => <ListingCard r={r} meta={`${r.destination} · ${r.days}D${r.nights}N · ${r.category}`} price={ws.money(r.price)} unit="/ person" />,
    cols: [
      { key: "name", label: "Package", type: "media", sub: (r) => r.destination },
      { key: "category", label: "Category" },
      { key: "days", label: "Duration", get: (r) => `${r.days}D${r.nights}N` },
      { key: "price", label: "Adult price", type: "money" },
      { key: "provider", label: "Operator" },
      { key: "bookings", label: "Bookings" },
      { key: "approval", label: "Approval", type: "status" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { kind: "tour", category: "Sightseeing", days: 1, nights: 0, minParticipants: 1, maxParticipants: 12, status: "published", approval: m.settings.requireApproval ? "pending" : "approved", featured: false, bookable: true },
    derive: (v, p) => {
      if (v.id) return v;
      if (p.days !== undefined) return { ...v, nights: Math.max(0, num(p.days) - 1) };
      if (p.hub !== undefined) return { ...v, hubPicked: !!p.hub };
      return p.destination !== undefined && !v.hubPicked ? { ...v, hub: guessHub(p.destination) } : v;
    },
    fields: (r) => [
      { section: "Information", key: "name", label: "Package name", required: true, wide: true },
      { key: "kind", label: "Format", type: "select", required: true, disabled: !!r, options: opts([["tour", "Tour"], ["package", "Combo package (tour + stay)"]]) },
      { key: "category", label: "Category", type: "select", required: true, options: plain(cats) },
      { key: "description", label: "Description", type: "textarea", required: true },
      { key: "destination", label: "Destination", type: "combo", required: true, options: m.destinations },
      translationField((v) => !!r && (editsTranslated([r.core.title, v.name], [r.core.summary, v.description], [r.core.region, v.destination]) || editsTranslatedList(r.core.highlights, list(v.highlights)))),
      { key: "hub", label: "Region filter", type: "select", show: (v) => !isPkg(v), options: opts(HUBS) },
      { key: "locations", label: "Locations visited", type: "tags" },
      { key: "days", label: "Days", type: "number", min: 1, required: true },
      { key: "nights", label: "Nights", type: "number", min: 0 },
      { key: "providerId", label: "Tour operator", type: "select", options: providerOpts(m), placeholder: "An Việt (in-house)" },
      { key: "bookable", label: "Open for booking", type: "check", show: isPkg },
      { key: "items", label: "Included tours and stays", type: "multi", show: isPkg, options: serviceOpts(m).filter((o: any) => !o.value.startsWith("package:")) },
      { key: "highlights", label: "Highlights", type: "lines" },
      { section: "Pricing", key: "price", label: "Adult price", type: "money", required: true },
      { key: "childPrice", label: "Child price", type: "money" },
      { key: "groupPrice", label: "Group price per person", type: "money" },
      { key: "groupSize", label: "Group price applies from (people)", type: "number", min: 2 },
      { key: "minParticipants", label: "Minimum participants", type: "number", min: 1 },
      { key: "maxParticipants", label: "Maximum participants", type: "number", min: 1 },
      { section: "Itinerary", key: "meetingPoint", label: "Meeting point", wide: true },
      { key: "itinerary", label: "Daily itinerary", type: "rows", addLabel: "Add day", fields: [{ key: "title", label: "Day title", wide: true }, { key: "detail", label: "Activities", type: "textarea", placeholder: "One per line, e.g. Pickup: Hotel pickup at 8:00" }] },
      { section: "Inclusions", key: "inclusions", label: "Inclusions", type: "tags", options: ["Meals", "Accommodation", "Entrance tickets", "Activities", "Transport", "Tour guide"] },
      { key: "exclusions", label: "Exclusions", type: "tags", options: ["Personal expenses", "Optional activities", "Tips", "Travel insurance"] },
      { key: "cancellationPolicy", label: "Cancellation policy", type: "textarea", max: 4 },
      { section: "Media", key: "images", label: "Photos", type: "images" },
      { key: "videos", label: "Videos", type: "videos" },
      { section: "Status", key: "status", label: "Package status", type: "select", required: true, options: ["draft", "published", "inactive", "suspended"] },
      { key: "approval", label: "Approval", type: "select", required: true, options: APPROVALS },
      { key: "featured", label: "Featured on the website", type: "check" },
    ],
    save: async (v, r) => {
      if (num(v.maxParticipants) && num(v.minParticipants) > num(v.maxParticipants)) throw new Error("Minimum participants cannot exceed the maximum");
      const kind = r?.kind ?? v.kind ?? "tour";
      const slug = r?.slug ?? newSlug(ws, kind, v.name);
      const images = list<string>(v.images);
      const image = images[0] ?? "/images/ha-long.jpg";
      const c: any = r?.core ?? {};
      const base = { ...c, slug, title: loc(v.name, c.title), region: loc(v.destination, c.region), summary: loc(v.description, c.summary), priceFromUsd: int(v.price), image, imageAlt: c.imageAlt ?? loc(v.name) };
      const ext: Doc = { ...pick(v, TRIP_EXT), name: base.title.en, images: images.slice(1) };
      if (kind === "tour") {
        await upsertTour({ ...base, days: int(v.days, 1), inclusions: locList(list(v.inclusions), c.inclusions), itinerary: v.itinerary ? toTourDays(v.itinerary, r ? tourDays(c) : []) : [], baseCity: (r ? v.hub ?? c.baseCity : v.hub || guessHub(v.destination)) || null } as Tour);
        ext.highlights = list(v.highlights);
      } else {
        await upsertPackage({ ...base, pullQuote: c.pullQuote ?? loc(v.description), daysHint: int(v.days, 1), nightsHint: int(v.nights), highlights: locList(list(v.highlights), c.highlights), inquiryOpen: v.bookable !== false,
          items: list<string>(v.items).map((k) => ({ kind: k.split(":")[0], slug: k.split(":")[1] })) } as TravelPackage);
        ext.inclusions = list(v.inclusions);
        ext.itinerary = list(v.itinerary);
      }
      await api.patch("trips", `${kind}:${slug}`, ext);
      return `${kind}:${slug}`;
    },
    remove: (r) => removeSplit("trips", r, () => (r.kind === "tour" ? deleteTour(r.slug) : deletePackage(r.slug))),
    canRemove: (r) => !r.seeded,
    actions: [
      ...listingActions(ws, "trips", "published"),
      { label: "Add schedule", dialog: true, show: () => ws.can("schedules"), run: (r) => ws.go({ module: "schedules", create: true, preset: { service: r.key, capacity: num(r.maxParticipants) || 10 } }) },
      { label: "Translations", dialog: true, run: (r) => ws.modal((close) => {
        const saved = () => { close(); void ws.reload(); };
        return r.kind === "tour" ? <CatalogEditor kind="tour" initial={r.core} onClose={close} onSaved={saved} />
          : <PackageEditor initial={r.core} tourSlugs={m.s.tours.map((t) => t.slug)} staySlugs={m.s.homestays.map((h) => h.slug)} existingSlugs={m.s.packages.map((p) => p.slug)} onClose={close} onSaved={saved} />;
      }) },
      { label: "View on site", always: true, dialog: true, run: (r) => void window.open(`${getGuestSiteUrl()}/${r.kind === "tour" ? "tours" : "packages"}/${r.slug}`, "_blank") },
    ],
    detail: (r) => (
      <>
        <ApprovalNote r={r} />
        <Gallery images={r.images} />
        <VideoList urls={r.videos} />
        <Card title="Package information">
          <p className="mb-4 text-sm">{r.description}</p>
          <Facts items={[["Category", r.category], ["Destination", r.destination], ["Operator", r.provider], ["Adult price", ws.money(r.price)], ["Child price", r.childPrice ? ws.money(r.childPrice) : ""], ["Group price", r.groupPrice ? `${ws.money(r.groupPrice)} (${r.groupSize || 2}+)` : ""], ["Participants", r.minParticipants || r.maxParticipants ? `${r.minParticipants || 1} – ${r.maxParticipants || "∞"}` : ""], ["Meeting point", r.meetingPoint], ["Rating", <Stars key="r" value={r.rating} />]]} />
          {([["Locations", r.locations], ["Includes", list<string>(r.items).map(m.serviceName)], ["Highlights", r.highlights], ["Inclusions", r.inclusions], ["Exclusions", r.exclusions]] as [string, string[]][]).filter(([, x]) => x?.length).map(([k, x]) => (
            <div key={k} className="mt-4"><div className="mb-1.5 text-xs font-medium text-muted">{k}</div><Chips items={x} /></div>
          ))}
          {r.cancellationPolicy ? <div className="mt-4"><div className="mb-1 text-xs font-medium text-muted">Cancellation policy</div><p className="text-sm whitespace-pre-line">{r.cancellationPolicy}</p></div> : null}
        </Card>
        {list(r.itinerary).length ? (
          <Card title="Itinerary">
            <ol className="space-y-3">{list<Doc>(r.itinerary).map((d, i) => (
              <li key={i} className="flex gap-3 text-sm"><span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand">D{i + 1}</span><div><b>{d.title}</b><p className="whitespace-pre-line text-muted">{d.detail}</p></div></li>
            ))}</ol>
          </Card>
        ) : null}
        <SchedulesCard title="Schedules" rows={m.schedules.filter((s) => s.service === r.key)} />
        <BookingsCard rows={m.bookings.filter((b) => b.selection === r.key)} />
        <NotesCard collection="trips" id={r.id} module="packages" />
        <HistoryCard ids={[r.id, r.slug]} />
      </>
    ),
  };
}

export function PackagesPage() {
  const ws = useWs();
  const t = ws.m.trips;
  const res = tripsRes(ws);
  res.rows = res.rows.map((r) => ({ ...r, hub: r.core.baseCity ?? "" }));
  const next = ws.m.schedules.find((s) => s.departureDate >= ws.m.now && s.status !== "cancelled");
  return (
    <ModulePage title="Trip Package Management" subtitle="Create and manage the tours and travel packages offered on the website." image="/images/ha-long.jpg"
      top={<Stats>
        <Stat icon={MapIcon} label="Trip packages" value={t.length} />
        <Stat icon={CheckCircle2} tone="blue" label="Published" value={t.filter((x) => x.status === "published").length} hint={next ? `Next trip ${fmtDate(next.departureDate)}` : undefined} />
        <Stat icon={Clock} tone="gold" label="Awaiting approval" value={t.filter((x) => x.approval === "pending").length} />
        <Stat icon={Star} tone="violet" label="Featured" value={t.filter((x) => x.featured).length} />
      </Stats>}
      tabs={[
        { id: "all", label: "Packages", render: () => <ResourceView res={res} /> },
        { id: "providers", label: "Tour operators", render: () => <ResourceView res={providersRes(ws, "packages")} /> },
      ]} />
  );
}
