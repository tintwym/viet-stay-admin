"use client";

import { useState } from "react";
import { AlertTriangle, Armchair, Bus, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Route, UserRound, Wallet } from "lucide-react";
import { createAdminGuide, createAdminTransport, createTourDeparture, deleteAdminGuide, deleteAdminTransport, deleteTourDeparture, updateAdminGuide, updateAdminTransport, updateTourDeparture } from "@/lib/api";
import { addDays, api, call, diffDays, fmtDate, label, list, monthName, num, sum, type Doc, type Rec } from "@/lib/ws/core";
import { scheduleConflicts } from "@/lib/ws/model";
import { useWs, type Ws } from "./context";
import { payoutsRes } from "./finance-res";
import { opts } from "./form";
import { openForm, pick, removeSplit, ResourceView, saveSplit, stored, type Action, type Resource } from "./resource";
import { bookingOpts, BookingsCard, DocsCard, HistoryCard, int, intOrNull, ModulePage, orNull, prompt, rangeFields, SchedulesCard, serviceOpts, statusAction, str, toOpts } from "./shared";
import { Badge, Card, cx, Facts, MiniTable, Stat, Stars, Stats } from "./ui";

const SCHED_EXT = ["service", "departureDate", "returnDate", "departureTime", "returnTime", "capacity", "guideId", "vehicleId", "notes", "meetingPoint"];

export async function saveSchedule(ws: Ws, v: Doc, r: Rec | null) {
  const svc = ws.m.services.get(v.service);
  if (!svc) throw new Error("Choose a trip");
  const returnDate = v.returnDate || addDays(v.departureDate, Math.max(0, num(svc.days, 1) - 1));
  if (returnDate < v.departureDate) throw new Error("Return date must be on or after the departure date");
  const ext: Doc = { ...pick({ ...v, returnDate }, SCHED_EXT), capacity: int(v.capacity, 1), status: v.statusMode || "auto", name: svc.name };
  // The backend moves linked bookings along, so guests left on the old date must not be notified.
  if (r && r.departureDate !== v.departureDate) Object.assign(ext, { movedFrom: r.departureDate, previousDate: "" });
  if (v.service.startsWith("tour:")) {
    const body = { tourSlug: v.service.slice(5), departureDate: v.departureDate, capacity: ext.capacity, notes: str(v.notes), seatsBookedOverride: intOrNull(v.override), guideId: orNull(v.guideId), vehicleId: orNull(v.vehicleId) };
    const saved = r ? await updateTourDeparture(r.id, body) : await createTourDeparture(body);
    await api.patch("schedules", saved.id, ext);
  } else if (r) await api.patch("schedules", r.id, ext);
  else await api.create("schedules", ext);
}

/** Active bookings the backend moves when this schedule changes date. */
export function movingBookings(ws: Ws, r: Rec) {
  const shared = r.statusMode === "cancelled" || ws.m.schedules.some((o) => o.id !== r.id && o.service === r.service && o.departureDate === r.departureDate && o.statusMode !== "cancelled");
  return list<string>(r.bookingIds).map((id) => ws.m.bookingById.get(id))
    .filter((b) => b && (b.status === "pending" || b.status === "confirmed") && (!shared || b.scheduleId === r.id)).length;
}
export const movedFrom = (r?: Rec) => (r?.movedFrom && r.movedFrom !== r.departureDate ? String(r.movedFrom) : "");

export const setSchedule = (ws: Ws, r: Rec, patch: Doc) => saveSchedule(ws, { ...r, override: r.core?.seatsBookedOverride ?? "", ...patch }, r);

function ConflictNote({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div><b>Schedule conflict</b><ul>{items.map((i) => <li key={i}>{i}</li>)}</ul></div>
    </div>
  );
}

function schedulesRes(ws: Ws): Resource {
  const { m } = ws;
  const rows = m.schedules.map((s) => ({ ...s, override: s.core?.seatsBookedOverride ?? "" }));
  return {
    name: "Schedule", module: "schedules", rows, title: (r) => r.name,
    empty: "Create a departure schedule for a trip package",
    subtitle: (r) => <><Badge value={r.status} /><span>{fmtDate(r.departureDate)} – {fmtDate(r.returnDate)}</span></>,
    statuses: ["scheduled", "full", "ongoing", "completed", "cancelled"],
    filters: [{ key: "name", label: "Trip" }, { key: "guide", label: "Guide" }],
    cols: [
      { key: "name", label: "Trip", type: "media", sub: (r) => r.destination },
      { key: "departureDate", label: "Departure", type: "date", render: (r) => <div className="whitespace-nowrap">{fmtDate(r.departureDate)}<div className="text-xs text-muted">{r.departureTime}</div></div> },
      { key: "returnDate", label: "Return", type: "date" },
      { key: "seatsLeft", label: "Seats left", get: (r) => `${r.seatsLeft} / ${r.capacity}` },
      { key: "guide", label: "Guide" },
      { key: "vehicle", label: "Vehicle" },
      { key: "status", label: "Status", type: "status", render: (r) => <span className="inline-flex items-center gap-1.5"><Badge value={r.status} />{r.conflicts.length ? <AlertTriangle aria-label="Conflict" className="size-4 text-amber-500" /> : null}</span> },
    ],
    defaults: { capacity: 10, statusMode: "auto", departureTime: "08:00" },
    derive: (v, p) => {
      if (p.service === undefined && p.departureDate === undefined) return v;
      const svc = m.services.get(v.service);
      const next = { ...v };
      if (svc && v.departureDate) next.returnDate = addDays(v.departureDate, Math.max(0, num(svc.days, 1) - 1));
      if (svc && p.service && num(svc.maxParticipants)) next.capacity = num(svc.maxParticipants);
      if (svc && p.service && svc.meetingPoint) next.meetingPoint = svc.meetingPoint;
      return next;
    },
    fields: (r) => [
      { key: "service", label: "Trip package", type: "select", required: true, wide: true, disabled: !!r, options: serviceOpts(m, "trip") },
      { key: "departureDate", label: "Departure date", type: "date", required: true, hint: r && movingBookings(ws, r) ? `Changing the date moves ${movingBookings(ws, r)} linked booking(s) with it.` : undefined },
      { key: "departureTime", label: "Departure time", type: "time" },
      { key: "returnDate", label: "Return date", type: "date" },
      { key: "returnTime", label: "Return time", type: "time" },
      { key: "capacity", label: "Participant capacity", type: "number", min: 1, max: 500, required: true },
      { key: "statusMode", label: "Trip status", type: "select", required: true, options: ["auto", "scheduled", "full", "ongoing", "completed", "cancelled"] },
      { key: "guideId", label: "Assigned guide", type: "select", options: toOpts(m.guides.filter((g) => g.status === "active" || g.id === r?.guideId)) },
      { key: "vehicleId", label: "Assigned vehicle", type: "select", options: toOpts(m.vehicles.filter((v) => ["available", "assigned"].includes(v.status) || v.id === r?.vehicleId), (v) => `${v.name} (${v.capacity} seats)`) },
      { key: "conflict", label: "", type: "custom", render: (v) => <ConflictNote items={scheduleConflicts({ ...v, status: v.statusMode }, m.schedules, m.ext, m.transfers)} /> },
      { key: "meetingPoint", label: "Meeting point" },
      { key: "override", label: "Manual seats booked", type: "number", min: 0, hint: "Leave empty to count bookings automatically.", show: (v) => String(v.service).startsWith("tour:") },
      { key: "notes", label: "Notes", type: "textarea", max: 2 },
    ],
    save: (v, r) => saveSchedule(ws, v, r),
    remove: (r) => (r.core ? removeSplit("schedules", r, () => deleteTourDeparture(r.id)) : api.remove("schedules", r.id)),
    actions: [
      { label: "Notify customers", tone: "primary", dialog: true, run: (r) => prompt(ws, "Notify customers", [{ key: "note", label: "What changed?", type: "textarea", required: true }], {}, async (v) => {
        const sent = await call<Rec[]>(`/schedules/${r.id}/notify`, "POST", v);
        if (!sent.length) throw new Error("No active bookings are linked to this schedule");
      }, { submit: "Send", ok: "Customers notified", intro: <p className="text-sm text-muted">{r.bookingIds.length} booking(s) are linked to this schedule.{movedFrom(r) ? ` This departure moved from ${fmtDate(movedFrom(r))} to ${fmtDate(r.departureDate)}, and linked bookings moved with it.` : ""}</p> }) },
      { label: "Add booking", dialog: true, show: () => ws.can("bookings"), run: (r) => ws.go({ module: "bookings", create: true, preset: { selection: r.service, scheduleId: r.id, checkIn: r.departureDate, checkOut: r.returnDate > r.departureDate ? r.returnDate : addDays(r.departureDate, 1), guideId: r.guideId, vehicleId: r.vehicleId } }) },
      { label: "Mark completed", bulk: true, show: (r) => r.status !== "completed", run: (r) => api.patch("schedules", r.id, { status: "completed" }) },
      { label: "Cancel trip", bulk: true, tone: "danger", show: (r) => r.status !== "cancelled", confirm: "Cancel this departure? It will be hidden from the website.", run: (r) => api.patch("schedules", r.id, { status: "cancelled" }) },
      { label: "Restore", show: (r) => r.statusMode === "cancelled", run: (r) => api.patch("schedules", r.id, { status: "auto" }) },
    ],
    top: (r) => <><ConflictNote items={r.conflicts} /><Stats cols={3}><Stat label="Capacity" value={r.capacity} /><Stat label="Booked" value={r.booked} /><Stat label="Seats left" value={r.seatsLeft} /></Stats></>,
    detail: (r) => <><BookingsCard title="Participants" rows={r.bookingIds.map((id: string) => m.bookingById.get(id)).filter(Boolean)} /><HistoryCard ids={[r.id]} /></>,
  };
}

export function ScheduleCalendar() {
  const ws = useWs();
  const [month, setMonth] = useState(ws.m.now.slice(0, 7));
  const first = month + "-01";
  const offset = (new Date(first + "T00:00:00Z").getUTCDay() + 6) % 7;
  const start = addDays(first, -offset);
  const shift = (n: number) => { const d = new Date(first + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); setMonth(d.toISOString().slice(0, 7)); };
  const color: Record<string, string> = { scheduled: "bg-sky-100 text-sky-800", full: "bg-violet-100 text-violet-800", ongoing: "bg-emerald-100 text-emerald-800", completed: "bg-stone-100 text-stone-600", cancelled: "bg-red-50 text-red-600 line-through" };
  return (
    <Card title={monthName(month)} action={<div className="flex gap-1">
      <button className="ws-icon-btn" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft className="size-4" /></button>
      <button className="ws-btn ws-btn-sm" onClick={() => setMonth(ws.m.now.slice(0, 7))}>Today</button>
      <button className="ws-icon-btn" aria-label="Next month" onClick={() => shift(1)}><ChevronRight className="size-4" /></button>
    </div>}>
      <div className="grid grid-cols-7 overflow-hidden rounded-lg border-t border-l border-line">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="border-r border-b border-line bg-[#f7f9f5] py-2 text-center text-xs font-bold text-muted">{d}</div>)}
        {Array.from({ length: 42 }, (_, i) => addDays(start, i)).map((d) => (
          <div key={d} className={cx("min-h-28 min-w-0 space-y-1 border-r border-b border-line p-1.5", d.slice(0, 7) !== month && "bg-[#fafbf9] text-muted/50")}
            onDoubleClick={() => ws.can("schedules") && openForm(ws, schedulesRes(ws), null, { departureDate: d })}>
            <span className={cx("inline-flex size-6 items-center justify-center rounded-full text-xs font-semibold", d === ws.m.now && "bg-brand text-white")}>{Number(d.slice(8))}</span>
            {ws.m.schedules.filter((s) => s.departureDate <= d && s.returnDate >= d).map((s) => (
              <button key={s.id} title={s.name} onClick={() => ws.go({ module: "schedules", id: s.id })} className={cx("block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-semibold", color[s.status])}>
                {s.conflicts.length ? "⚠ " : ""}{s.departureTime ? s.departureTime + " " : ""}{s.name}
              </button>
            ))}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Double-click a day to add a schedule.</p>
    </Card>
  );
}

export function SchedulesPage() {
  const ws = useWs();
  const { m } = ws;
  const up = m.schedules.filter((s) => s.departureDate >= m.now && s.status !== "cancelled");
  return (
    <ModulePage title="Trip Schedule Management" subtitle="Plan departures, capacity, guides, and vehicles."
      top={<Stats>
        <Stat icon={CalendarDays} label="Upcoming trips" value={up.length} />
        <Stat icon={Armchair} tone="blue" label="Available seats" value={sum(up, (s) => s.seatsLeft)} />
        <Stat icon={Route} tone="gold" label="Ongoing" value={m.schedules.filter((s) => s.status === "ongoing").length} />
        <Stat icon={AlertTriangle} tone="red" label="Conflicts" value={up.filter((s) => s.conflicts.length).length} />
      </Stats>}
      tabs={[
        { id: "all", label: "Schedules", render: () => <ResourceView res={schedulesRes(ws)} /> },
        { id: "calendar", label: "Calendar", render: () => <ScheduleCalendar /> },
      ]} />
  );
}

function assignAction(ws: Ws, key: "guideId" | "vehicleId"): Action {
  return {
    label: "Assign to trip", tone: "primary", dialog: true, show: () => ws.can("schedules"),
    run: (r) => {
      const open = ws.m.schedules.filter((s) => s.departureDate >= ws.m.now && s.status !== "cancelled" && s[key] !== r.id);
      prompt(ws, `Assign ${r.name}`, [
        { key: "sid", label: "Trip schedule", type: "select", required: true, wide: true, options: toOpts(open, (s) => `${s.departureDate} · ${s.name}${s[key] ? " (assigned)" : ""}`) },
        { key: "c", label: "", type: "custom", render: (v) => { const s = open.find((x) => x.id === v.sid); return s ? <ConflictNote items={scheduleConflicts({ ...s, [key]: r.id }, ws.m.schedules, ws.m.ext, ws.m.transfers)} /> : open.length ? null : <p className="text-sm text-muted">There are no upcoming schedules.</p>; } },
      ], {}, (v) => setSchedule(ws, open.find((s) => s.id === v.sid)!, { [key]: r.id }), { submit: "Assign", ok: "Assigned" });
    },
  };
}

function PayoutsCard({ ws, type, r }: { ws: Ws; type: string; r: Rec }) {
  const res = payoutsRes(ws, type);
  return (
    <Card title="Payments" action={ws.can(res.module) ? <button className="ws-btn ws-btn-sm" onClick={() => openForm(ws, res, null, { payeeId: r.id, amount: r.fee || "" })}>Add payment</button> : null}>
      <MiniTable head={["Date", "Description", "Amount", "Status"]} empty="No payments recorded" rows={ws.m.payouts.filter((p) => p.payeeId === r.id).map((p) => ({ id: p.id, cells: [fmtDate(p.date), p.description || "—", ws.money(p.amount), <Badge key="s" value={p.status} />] }))} />
    </Card>
  );
}

const guideBody = (v: Doc) => ({ name: str(v.name), email: orNull(v.email), phone: orNull(v.phone), languages: list<string>(v.languages), specialization: orNull(list<string>(v.specializations).join(", ").slice(0, 120)), experienceYears: intOrNull(v.experienceYears), dailyFeeUsd: intOrNull(v.fee), status: v.status, notes: orNull(v.notes) });

export function guidesRes(ws: Ws): Resource {
  const { m } = ws;
  const set = (text: string, status: string): Action => ({ label: text, bulk: true, show: (r) => r.status !== status, run: (r) => updateAdminGuide(r.id, guideBody({ ...r, status })) });
  return {
    name: "Guide", module: "guides", rows: m.guides, title: (r) => r.name, importable: true,
    statuses: ["active", "inactive", "suspended"],
    filters: [{ key: "verification", label: "Verification", options: ["pending", "verified", "rejected"] }],
    cols: [
      { key: "name", label: "Guide", type: "person", sub: (r) => r.phone || r.email },
      { key: "languages", label: "Languages" },
      { key: "specializations", label: "Specialization" },
      { key: "completed", label: "Completed" },
      { key: "rating", label: "Rating", type: "rating" },
      { key: "fee", label: "Daily fee", type: "money" },
      { key: "verification", label: "Verification", type: "status" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { status: "active", verification: "pending", languages: ["Vietnamese", "English"] },
    fields: [
      { section: "Profile", key: "name", label: "Full name", required: true },
      { key: "phone", label: "Phone", type: "tel" },
      { key: "email", label: "Email", type: "email" },
      { key: "experienceYears", label: "Years of experience", type: "number", min: 0, max: 60 },
      { key: "fee", label: "Daily fee", type: "money" },
      { key: "status", label: "Status", type: "select", required: true, options: ["active", "inactive", "suspended"] },
      { key: "address", label: "Address", wide: true },
      { key: "languages", label: "Languages", type: "tags", options: ["Vietnamese", "English", "Chinese", "Korean", "Japanese", "French", "Burmese"] },
      { key: "specializations", label: "Specialization", type: "tags", options: ["Adventure", "Cultural", "Trekking", "Food tours", "Nature", "History"] },
      { key: "photo", label: "Profile photo", type: "image", wide: true },
      { key: "notes", label: "Notes", type: "textarea", max: 2 },
      { section: "Verification & license", key: "verification", label: "Identity verification", type: "select", required: true, options: ["pending", "verified", "rejected"] },
      { key: "idNumber", label: "ID number" },
      { key: "licenseNumber", label: "Guide license number" },
      { key: "licenseExpiry", label: "License expiry", type: "date" },
      { key: "documents", label: "Licenses & credentials", type: "docs" },
      { section: "Availability", key: "available", label: "Available working dates", type: "rows", addLabel: "Add available period", fields: rangeFields("Note"), hint: "Leave empty if the guide is generally available." },
      { key: "unavailable", label: "Days off", type: "rows", addLabel: "Add time off", fields: rangeFields() },
    ],
    save: (v, r) => saveSplit("guides", r, v, ["address", "specializations", "photo", "verification", "idNumber", "licenseNumber", "licenseExpiry", "documents", "available", "unavailable"], () => (r ? updateAdminGuide(r.id, guideBody(v)) : createAdminGuide(guideBody(v)))),
    remove: (r) => removeSplit("guides", r, () => deleteAdminGuide(r.id)),
    actions: [assignAction(ws, "guideId"), statusAction("guides", "Verify identity", "verification", "verified"), set("Activate", "active"), set("Deactivate", "inactive"), set("Suspend", "suspended")],
    top: (r) => <Stats cols={4}><Stat label="Assigned" value={r.assigned} /><Stat label="Completed" value={r.completed} /><Stat label="Rating" value={<Stars value={r.rating} />} /><Stat label="Paid out" value={ws.compact(r.paidOut)} /></Stats>,
    detail: (r) => <><SchedulesCard rows={m.schedules.filter((s) => s.guideId === r.id)} /><PayoutsCard ws={ws} type="guide" r={r} /><BookingsCard title="Assigned bookings" rows={m.bookings.filter((b) => b.guideId === r.id)} /><HistoryCard ids={[r.id]} /></>,
  };
}

export function GuidesPage() {
  const ws = useWs();
  const g = ws.m.guides;
  return (
    <ModulePage title="Tour Guide Management" subtitle="Manage guides, credentials, assignments, and fees." image="/images/mekong.jpg"
      top={<Stats>
        <Stat icon={UserRound} label="Guides" value={g.length} />
        <Stat icon={CheckCircle2} tone="blue" label="Active" value={g.filter((x) => x.status === "active").length} />
        <Stat icon={Route} tone="gold" label="Completed trips" value={sum(g, (x) => x.completed)} />
        <Stat icon={Wallet} tone="violet" label="Fees pending" value={ws.money(sum(g, (x) => x.owed))} />
      </Stats>}
      tabs={[
        { id: "all", label: "Guides", render: () => <ResourceView res={guidesRes(ws)} /> },
        { id: "payouts", label: "Guide payments", render: () => <ResourceView res={payoutsRes(ws, "guide")} /> },
      ]} />
  );
}

// ---------------------------------------------------------------- transport

const V_STATUS = opts([["available", "Available"], ["assigned", "Assigned"], ["maintenance", "Under maintenance"], ["inactive", "Inactive"]]);
const vehicleBody = (v: Doc) => ({ label: str(v.name), vehicleType: str(v.vehicleType), plateNumber: orNull(v.plateNumber), model: orNull(v.model), capacity: int(v.capacity, 4), driverName: orNull(v.driverName), driverPhone: orNull(v.driverPhone), transferPriceUsd: intOrNull(v.price), status: v.status, notes: orNull(v.notes) });

export function vehiclesRes(ws: Ws): Resource {
  const { m } = ws;
  const set = (text: string, status: string): Action => ({ label: text, bulk: true, show: (r) => r.status !== status, run: (r) => updateAdminTransport(r.id, vehicleBody({ ...r, status })) });
  return {
    name: "Vehicle", module: "transport", rows: m.vehicles, title: (r) => r.name, importable: true,
    statuses: ["available", "assigned", "maintenance", "inactive"],
    filters: [{ key: "vehicleType", label: "Type" }],
    cols: [
      { key: "name", label: "Vehicle", type: "media", sub: (r) => [r.vehicleType, r.model].filter(Boolean).join(" · ") },
      { key: "plateNumber", label: "Plate" },
      { key: "capacity", label: "Seats" },
      { key: "driverName", label: "Driver" },
      { key: "price", label: "Transfer price", type: "money" },
      { key: "insuranceExpiry", label: "Insurance expiry", type: "date", render: (r) => <span className={r.expiring ? "font-semibold text-red-600" : ""}>{r.insuranceExpiry ? fmtDate(r.insuranceExpiry) : "—"}</span> },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { status: "available", vehicleType: "Van", capacity: 16 },
    derive: (v, p) => { const d = p.driverId && m.drivers.find((x) => x.id === p.driverId); return d ? { ...v, driverName: d.name, driverPhone: d.phone ?? "" } : v; },
    fields: [
      { section: "Vehicle", key: "name", label: "Vehicle name", required: true },
      { key: "vehicleType", label: "Vehicle type", type: "combo", required: true, options: ["Car", "SUV", "Van", "Limousine", "Minibus", "Bus", "Motorbike", "Boat"] },
      { key: "plateNumber", label: "Registration number" },
      { key: "model", label: "Model" },
      { key: "capacity", label: "Passenger capacity", type: "number", min: 1, max: 60, required: true },
      { key: "status", label: "Status", type: "select", required: true, options: V_STATUS },
      { key: "driverId", label: "Assigned driver", type: "select", options: toOpts(m.drivers) },
      { key: "driverName", label: "Driver name" },
      { key: "driverPhone", label: "Driver phone", type: "tel" },
      { key: "price", label: "Transfer price", type: "money" },
      { key: "rentalPrice", label: "Rental price / day", type: "money" },
      { key: "images", label: "Vehicle photos", type: "images" },
      { key: "notes", label: "Notes", type: "textarea", max: 2 },
      { section: "Availability", key: "unavailable", label: "Unavailable dates", type: "rows", addLabel: "Block dates", fields: rangeFields() },
      { section: "Maintenance", key: "maintenance", label: "Maintenance records", type: "rows", addLabel: "Add record", fields: [{ key: "date", label: "Date", type: "date" }, { key: "work", label: "Work done" }, { key: "cost", label: "Cost", type: "money" }, { key: "next", label: "Next service", type: "date" }] },
      { section: "Insurance & documents", key: "insurer", label: "Insurance provider" },
      { key: "insuranceExpiry", label: "Insurance expiry", type: "date" },
      { key: "registrationExpiry", label: "Registration expiry", type: "date" },
      { key: "documents", label: "Vehicle documents", type: "docs" },
    ],
    save: (v, r) => saveSplit("vehicles", r, v, ["driverId", "rentalPrice", "images", "unavailable", "maintenance", "insurer", "insuranceExpiry", "registrationExpiry", "documents"], () => (r ? updateAdminTransport(r.id, vehicleBody(v)) : createAdminTransport(vehicleBody(v)))),
    remove: (r) => removeSplit("vehicles", r, () => deleteAdminTransport(r.id)),
    actions: [assignAction(ws, "vehicleId"), set("Mark available", "available"), set("Maintenance", "maintenance"), set("Deactivate", "inactive")],
    top: (r) => r.expiring ? <ConflictNote items={[diffDays(m.now, r.insuranceExpiry) < 0 ? "Insurance has expired" : `Insurance expires in ${diffDays(m.now, r.insuranceExpiry)} days`]} /> : null,
    detail: (r) => <><SchedulesCard rows={m.schedules.filter((s) => s.vehicleId === r.id)} /><HistoryCard ids={[r.id]} /></>,
  };
}

export function driversRes(ws: Ws): Resource {
  const { m } = ws;
  return {
    name: "Driver", module: "transport", rows: m.drivers, title: (r) => r.name, importable: true,
    statuses: ["active", "inactive"],
    cols: [
      { key: "name", label: "Driver", type: "person", sub: (r) => r.phone },
      { key: "licenseNumber", label: "License" },
      { key: "licenseExpiry", label: "License expiry", type: "date" },
      { key: "veh", label: "Vehicles", get: (r) => m.vehicles.filter((v) => v.driverId === r.id).map((v) => v.name).join(", ") },
      { key: "fee", label: "Daily fee", type: "money" },
      { key: "status", label: "Status", type: "status" },
    ],
    defaults: { status: "active" },
    fields: [
      { key: "name", label: "Full name", required: true }, { key: "phone", label: "Phone", type: "tel", required: true },
      { key: "licenseNumber", label: "License number" }, { key: "licenseExpiry", label: "License expiry", type: "date" },
      { key: "fee", label: "Daily fee", type: "money" }, { key: "status", label: "Status", type: "select", required: true, options: ["active", "inactive"] },
      { key: "photo", label: "Photo", type: "image", wide: true },
    ],
    ...stored("drivers"),
    actions: [statusAction("drivers", "Activate", "status", "active"), statusAction("drivers", "Deactivate", "status", "inactive")],
    detail: (r) => <><PayoutsCard ws={ws} type="driver" r={r} /><DocsCard collection="drivers" id={r.id} module="transport" /></>,
  };
}

export function transfersRes(ws: Ws): Resource {
  const { m } = ws;
  return {
    name: "Transfer", module: "transport", rows: m.transfers, title: (r) => `${r.from} → ${r.to}`,
    statuses: ["scheduled", "completed", "cancelled"],
    filters: [{ key: "kind", label: "Type", options: ["airport", "hotel", "station", "other"] }],
    cols: [
      { key: "date", label: "Date", type: "date" }, { key: "time", label: "Time" },
      { key: "kind", label: "Type", get: (r) => label(r.kind) },
      { key: "from", label: "Route", get: (r) => `${r.from} → ${r.to}` },
      { key: "customer", label: "Customer" }, { key: "vehicle", label: "Vehicle" }, { key: "driver", label: "Driver" },
      { key: "price", label: "Price", type: "money" }, { key: "status", label: "Status", type: "status" },
    ],
    defaults: { kind: "airport", status: "scheduled", passengers: 1 },
    derive: (v, p) => {
      const b = p.bookingId && m.bookingById.get(p.bookingId);
      if (b) return { ...v, customer: b.name, phone: b.phone, date: v.date || b.checkIn, passengers: b.guests };
      const veh = p.vehicleId && m.vehicles.find((x) => x.id === p.vehicleId);
      if (veh) return { ...v, driverId: v.driverId || veh.driverId || "", price: v.price || veh.price };
      return v;
    },
    fields: [
      { key: "kind", label: "Transfer type", type: "select", required: true, options: ["airport", "hotel", "station", "other"] },
      { key: "bookingId", label: "Related booking", type: "select", options: bookingOpts(m) },
      { key: "from", label: "Pickup", required: true }, { key: "to", label: "Drop-off", required: true },
      { key: "date", label: "Date", type: "date", required: true }, { key: "time", label: "Time", type: "time" },
      { key: "customer", label: "Customer name", required: true }, { key: "phone", label: "Phone", type: "tel" },
      { key: "passengers", label: "Passengers", type: "number", min: 1 }, { key: "flight", label: "Flight / train number" },
      { key: "vehicleId", label: "Vehicle", type: "select", options: toOpts(m.vehicles) }, { key: "driverId", label: "Driver", type: "select", options: toOpts(m.drivers) },
      { key: "price", label: "Price", type: "money" }, { key: "status", label: "Status", type: "select", required: true, options: ["scheduled", "completed", "cancelled"] },
      { key: "notes", label: "Notes", type: "textarea", max: 2 },
    ],
    ...stored("transfers"),
    actions: [statusAction("transfers", "Complete", "status", "completed", { tone: "primary", show: (r) => r.status === "scheduled" }), statusAction("transfers", "Cancel", "status", "cancelled", { tone: "danger", show: (r) => r.status === "scheduled" })],
    detail: (r) => r.bookingId ? <Card><Facts items={[["Booking", m.bookingById.get(r.bookingId)?.ref ?? r.bookingId]]} /></Card> : null,
  };
}

export function TransportPage() {
  const ws = useWs();
  const { m } = ws;
  return (
    <ModulePage title="Transportation Management" subtitle="Manage vehicles, drivers, and transfers."
      top={<Stats>
        <Stat icon={Bus} label="Vehicles" value={m.vehicles.length} />
        <Stat icon={CheckCircle2} tone="blue" label="Available" value={m.vehicles.filter((v) => v.status === "available").length} />
        <Stat icon={UserRound} tone="gold" label="Drivers" value={m.drivers.length} />
        <Stat icon={Route} tone="violet" label="Upcoming transfers" value={m.transfers.filter((t) => t.status === "scheduled" && t.date >= m.now).length} />
      </Stats>}
      tabs={[
        { id: "all", label: "Vehicles", render: () => <ResourceView res={vehiclesRes(ws)} /> },
        { id: "drivers", label: "Drivers", render: () => <ResourceView res={driversRes(ws)} /> },
        { id: "transfers", label: "Transfers", render: () => <ResourceView res={transfersRes(ws)} /> },
        { id: "payouts", label: "Driver payments", render: () => <ResourceView res={payoutsRes(ws, "driver")} /> },
      ]} />
  );
}
