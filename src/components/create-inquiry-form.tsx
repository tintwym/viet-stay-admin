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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminCopy } from "@/lib/ui-copy";

const INTERESTS = ["tour", "homestay", "both", "package"] as const;
const INTEREST_ITEMS = INTERESTS.map((value) => ({ value, label: value }));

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

  const selectionItems = useMemo(
    () =>
      selectionOptions
        ? [{ value: "", label: "—" }, ...selectionOptions]
        : null,
    [selectionOptions],
  );

  const roomItems = useMemo(
    () => [
      { value: "", label: "—" },
      ...rooms.map((room) => ({
        value: room.id,
        label: `${room.name} · ${room.staySlug}`,
      })),
    ],
    [rooms],
  );

  const guideItems = useMemo(
    () => [
      { value: "", label: "—" },
      ...guides.map((guide) => ({
        value: guide.id,
        label: guide.name,
      })),
    ],
    [guides],
  );

  const vehicleItems = useMemo(
    () => [
      { value: "", label: "—" },
      ...vehicles.map((vehicle) => ({
        value: vehicle.id,
        label: vehicle.label,
      })),
    ],
    [vehicles],
  );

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
            <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
              Interest
              <Select
                items={INTEREST_ITEMS}
                value={interest}
                onValueChange={(value) => {
                  if (value == null) return;
                  onInterestChange(value);
                }}
              >
                <SelectTrigger aria-label="Inquiry interest" className="capitalize">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INTEREST_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value} className="capitalize">
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {selectionItems ? (
              <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)] sm:col-span-2">
                Selection
                <Select
                  items={selectionItems}
                  value={selection}
                  onValueChange={(value) => {
                    if (value == null) return;
                    onSelectionChange(value);
                  }}
                >
                  <SelectTrigger aria-label="Inquiry selection">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {selectionItems.map((item) => (
                      <SelectItem key={item.value || "__none__"} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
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
            <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
              Room
              <Select
                items={roomItems}
                value={roomId}
                onValueChange={(value) => {
                  if (value == null) return;
                  setRoomId(value);
                }}
              >
                <SelectTrigger aria-label="Inquiry room">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roomItems.map((item) => (
                    <SelectItem key={item.value || "__none__"} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
              Guide
              <Select
                items={guideItems}
                value={guideId}
                onValueChange={(value) => {
                  if (value == null) return;
                  setGuideId(value);
                }}
              >
                <SelectTrigger aria-label="Inquiry guide">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {guideItems.map((item) => (
                    <SelectItem key={item.value || "__none__"} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-soft)]">
              Vehicle
              <Select
                items={vehicleItems}
                value={vehicleId}
                onValueChange={(value) => {
                  if (value == null) return;
                  setVehicleId(value);
                }}
              >
                <SelectTrigger aria-label="Inquiry vehicle">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {vehicleItems.map((item) => (
                    <SelectItem key={item.value || "__none__"} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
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