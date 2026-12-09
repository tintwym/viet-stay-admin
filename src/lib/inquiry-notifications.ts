import type { AdminBooking } from "@/lib/api";

const STORAGE_KEY = "anviet-admin-inquiry-seen";

type SeenState = {
  lastVisitAt: string;
  seenIds: string[];
};

function readState(): SeenState {
  if (typeof window === "undefined") {
    return { lastVisitAt: new Date(0).toISOString(), seenIds: [] };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { lastVisitAt: new Date(0).toISOString(), seenIds: [] };
    const parsed = JSON.parse(raw) as SeenState;
    return {
      lastVisitAt: parsed.lastVisitAt ?? new Date(0).toISOString(),
      seenIds: Array.isArray(parsed.seenIds) ? parsed.seenIds : [],
    };
  } catch {
    return { lastVisitAt: new Date(0).toISOString(), seenIds: [] };
  }
}

function writeState(state: SeenState) {
  if (typeof window === "undefined") return;
  const trimmed: SeenState = {
    lastVisitAt: state.lastVisitAt,
    seenIds: state.seenIds.slice(-500),
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
}

export function markInquirySeen(id: string) {
  const state = readState();
  if (!state.seenIds.includes(id)) {
    state.seenIds.push(id);
    writeState(state);
  }
}

export function markAllInquiriesSeen(bookings: AdminBooking[]) {
  const now = new Date().toISOString();
  const ids = bookings.map((item) => item.id);
  const state = readState();
  const merged = new Set([...state.seenIds, ...ids]);
  writeState({ lastVisitAt: now, seenIds: [...merged] });
}

export function unseenInquiries(bookings: AdminBooking[]): AdminBooking[] {
  const state = readState();
  const lastVisit = Date.parse(state.lastVisitAt);
  const seen = new Set(state.seenIds);
  return bookings
    .filter((item) => {
      if (seen.has(item.id)) return false;
      const created = Date.parse(item.createdAt);
      return Number.isFinite(created) && created > lastVisit;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function unseenInquiryCount(bookings: AdminBooking[]) {
  return unseenInquiries(bookings).length;
}