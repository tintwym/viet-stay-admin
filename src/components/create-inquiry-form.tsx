"use client";

import { FormEvent, useMemo, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import {
  createAdminBooking,
  fetchAdminGuides,
  fetchAdminRoomsForSelection,
  fetchAdminTransport,
  type AdminBooking,
  type StayRoom,
  type TourGuide,
  type TransportVehicle,
  type TravelPackage,
} from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";

const INTERESTS = ["tour", "homestay", "both", "package"] as const;

function selectionMatchesInterest(value: string, interest: string) {
  if (interest === "both") return true;
  if (interest === "tour") return value.startsWith("tour:");
  if (interest === "homestay") return value.startsWith("homestay:");
  if (interest === "package") return value.startsWith("package:");
  return true;
}

export function CreateInquiryForm({
  readOnly = false,
  labels,
  packages = [],
  onCreated,
}: {
  readOnly?: boolean;
  labels?: Record<string, string>;
  packages?: TravelPackage[];
  onCreated: (booking: AdminBooking) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [interest, setInterest] = useState<string>("homestay");
  const [selection, setSelection] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState(2);
  const [message, setMessage] = useState("");
  const [roomId, setRoomId] = useState("");
  const [guideId, setGuideId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [rooms, setRooms] = useState<StayRoom[]>([]);
  const [guides, setGuides] = useState<TourGuide[]>([]);
  const [vehicles, setVehicles] = useState<TransportVehicle[]>([]);
  const [opsLoaded, setOpsLoaded] = useState(false);

  const selectionOptions = useMemo(() => {
    if (!labels || Object.keys(labels).length === 0) return null;
    return Object.entries(labels)
      .filter(([value]) => selectionMatchesInterest(value, interest))
      .map(([value, label]) => ({ value, label }));
  }, [labels, interest]);

  function clearAssignmentIds() {
    setRoomId("");
    setGuideId("");
    setVehicleId("");
  }

  function loadOpsResources(nextSelection: string) {
    void Promise.all([
      fetchAdminRoomsForSelection(nextSelection || null, packages),
      fetchAdminGuides(),
      fetchAdminTransport(),
    ])
      .then(([r, g, v]) => {
        setRooms(r);
        setGuides(g);
        setVehicles(v);
        setOpsLoaded(true);
      })
      .catch(() => {
        setRooms([]);
        setOpsLoaded(true);
      });
  }

  function onSelectionChange(next: string) {
    setSelection(next);
    clearAssignmentIds();
    loadOpsResources(next);
  }

  function onInterestChange(next: string) {
    setInterest(next);
    if (selection && !selectionMatchesInterest(selection, next)) {
      setSelection("");
      clearAssignmentIds();
      setRooms([]);
    }
  }

  function toggleOpen() {
    if (readOnly) return;
    setOpen((prev) => {
      const next = !prev;
      if (next && !opsLoaded) loadOpsResources(selection);
      return next;
    });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    setBusy(true);
    setError(null);
    try {
      const booking = await createAdminBooking({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        interest,
        selection: selection.trim() || null,
        checkIn,
        checkOut,
        guests,
        message: message.trim() || null,
        roomId: roomId || null,
        guideId: guideId || null,
        vehicleId: vehicleId || null,
      });
      setName("");
      setEmail("");
      setPhone("");
      setSelection("");
      setCheckIn("");
      setCheckOut("");
      setGuests(2);
      setMessage("");
      setRoomId("");
      setGuideId("");
      setVehicleId("");
      setOpen(false);
      onCreated(booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create inquiry");
    } finally {
      setBusy(false);
    }
  }

  if (readOnly) return null;

  return (
    <section className="admin-panel overflow-hidden">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        onClick={toggleOpen}
        aria-expanded={open}
        aria-controls="create-inquiry-panel"
      >
        <span>
          <span className="font-[family-name:var(--font-display),serif] text-lg text-[var(--jade-deep)]">
            Create inquiry
          </span>
          <span className="mt-0.5 block text-xs text-[var(--ink-soft)]">
            Add a booking manually from the admin console.
          </span>
        </span>
        {open ? (
          <ChevronUp className="size-4 shrink-0 text-[var(--ink-soft)]" aria-hidden />
        ) : (
          <ChevronDown className="size-4 shrink-0 text-[var(--ink-soft)]" aria-hidden />
        )}
      </button>
      {open ? (
        <form
          id="create-inquiry-panel"
          onSubmit={(e) => void onSubmit(e)}
          className="border-t border-[var(--line)] px-4 py-4"
        >
          {error ? (
            <p className="admin-error-banner mb-3" role="alert">
              {error}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-medium text-[var(--ink-soft)]">
              Name
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="admin-input mt-1"
              />
            </label>
            <label className="text-xs font-medium text-[var(--ink-soft)]">
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="admin-input mt-1"
              />
            </label>
            <label className="text-xs font-medium text-[var(--ink-soft)]">
              Phone
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="admin-input mt-1"
              />
            </label>
            <label className="text-xs font-medium text-[var(--ink-soft)]">
              Interest
              <select
                value={interest}
                onChange={(e) => onInterestChange(e.target.value)}
                className="admin-input mt-1 capitalize"
              >
                {INTERESTS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            {selectionOptions ? (
              <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
                Selection
                <select
                  value={selection}
                  onChange={(e) => onSelectionChange(e.target.value)}
                  className="admin-input mt-1"
                >
                  <option value="">—</option>
                  {selectionOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
                Selection
                <input
                  value={selection}
                  onChange={(e) => onSelectionChange(e.target.value)}
                  placeholder="homestay:slug or tour:slug"
                  className="admin-input mt-1"
                />
              </label>
            )}
            <label className="text-xs font-medium text-[var(--ink-soft)]">
              Check-in
              <input
                type="date"
                required
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
                className="admin-input mt-1"
              />
            </label>
            <label className="text-xs font-medium text-[var(--ink-soft)]">
              Check-out
              <input
                type="date"
                required
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                className="admin-input mt-1"
              />
            </label>
            <label className="text-xs font-medium text-[var(--ink-soft)]">
              Guests
              <input
                type="number"
                min={1}
                required
                value={guests}
                onChange={(e) => setGuests(Number(e.target.value))}
                className="admin-input mt-1"
              />
            </label>
            <label className="text-xs font-medium text-[var(--ink-soft)] sm:col-span-2 lg:col-span-3">
              Message
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={2}
                className="admin-input mt-1 resize-y"
              />
            </label>
            <label className="text-xs font-medium text-[var(--ink-soft)]">
              Room
              <select
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="admin-input mt-1"
              >
                <option value="">—</option>
                {rooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name} · {room.staySlug}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-[var(--ink-soft)]">
              Guide
              <select
                value={guideId}
                onChange={(e) => setGuideId(e.target.value)}
                className="admin-input mt-1"
              >
                <option value="">—</option>
                {guides.map((guide) => (
                  <option key={guide.id} value={guide.id}>
                    {guide.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-[var(--ink-soft)]">
              Vehicle
              <select
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="admin-input mt-1"
              >
                <option value="">—</option>
                {vehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="admin-btn admin-btn-primary mt-4"
          >
            {busy ? adminCopy.loading : "Create inquiry"}
          </button>
        </form>
      ) : null}
    </section>
  );
}