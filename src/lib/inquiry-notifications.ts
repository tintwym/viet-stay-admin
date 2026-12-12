import type { AdminBooking } from "@/lib/api";

const STORAGE_KEY = "anviet-admin-inquiry-seen";

type SeenState = {
  lastVisitAt: string;
  seenIds: string[];
};

/** Stable SSR/prerender sentinel — never call `new Date()` while prerendering. */
const SSR_STATE: SeenState = {
  lastVisitAt: "1970-01-01T00:00:00.000Z",
  seenIds: [],
};

function writeState(state: SeenState) {
  if (typeof window === "undefined") return;
  const trimmed: SeenState = {
    lastVisitAt: state.lastVisitAt,
    seenIds: state.seenIds.slice(-500),
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
}

function nowIso() {
  return new Date().toISOString();
}

/**
 * First visit seeds lastVisitAt to now so the bell does not flood with
 * every historical inquiry. Subsequent visits use persisted state.
 */
function readState(): SeenState {
  if (typeof window === "undefined") {
    return SSR_STATE;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded: SeenState = { lastVisitAt: nowIso(), seenIds: [] };
      writeState(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw) as SeenState;
    return {
      lastVisitAt: parsed.lastVisitAt ?? nowIso(),
      seenIds: Array.isArray(parsed.seenIds) ? parsed.seenIds : [],
    };
  } catch {
    const seeded: SeenState = { lastVisitAt: nowIso(), seenIds: [] };
    writeState(seeded);
    return seeded;
  }
}

export function markInquirySeen(id: string) {
  if (typeof window === "undefined") return;
  const state = readState();
  if (!state.seenIds.includes(id)) {
    state.seenIds.push(id);
    writeState(state);
  }
}

export function markAllInquiriesSeen(bookings: AdminBooking[]) {
  if (typeof window === "undefined") return;
  const now = nowIso();
  const ids = bookings.map((item) => item.id);
  const state = readState();
  const merged = new Set([...state.seenIds, ...ids]);
  writeState({ lastVisitAt: now, seenIds: [...merged] });
}

export function unseenInquiries(bookings: AdminBooking[]): AdminBooking[] {
  if (typeof window === "undefined") return [];
  const state = readState();
  const lastVisit = Date.parse(state.lastVisitAt);
  const seen = new Set(state.seenIds);
  return bookings
    .filter((item) => {
      if (seen.has(item.id)) return false;
      const created = Date.parse(item.createdAt);
      if (!Number.isFinite(created) || created <= lastVisit) return false;
      // Prefer actionable items; still surface any brand-new inquiry.
      const status = item.status ?? "new";
      return status === "new" || created > lastVisit;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function unseenInquiryCount(bookings: AdminBooking[]) {
  return unseenInquiries(bookings).length;
}
