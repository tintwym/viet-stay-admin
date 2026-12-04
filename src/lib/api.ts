const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ??
  "http://localhost:4851";

const TOKEN_KEY = "anviet-admin-token";

export function getApiUrl() {
  return API_URL;
}

const tokenListeners = new Set<() => void>();

export function subscribeAdminToken(listener: () => void) {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function getAdminToken() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setAdminToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else window.localStorage.removeItem(TOKEN_KEY);
  tokenListeners.forEach((listener) => listener());
}

export function fetchBookingTargets() {
  return request<{ value: string; kind: string; label: { en: string; my: string } }[]>(
    "/api/booking-targets",
  );
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAdminToken();
  const timeoutMs = 15_000;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  const parentSignal = init?.signal;
  if (parentSignal) {
    if (parentSignal.aborted) controller.abort();
    else {
      parentSignal.addEventListener("abort", () => controller.abort(), {
        once: true,
      });
    }
  }

  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });

    if (!response.ok) {
      const body = await response.text();
      let message = body || `Request failed (${response.status})`;
      try {
        const parsed = JSON.parse(body) as { error?: string };
        if (parsed.error) message = parsed.error;
      } catch {
        /* keep text */
      }
      throw new ApiError(message, response.status);
    }

    return response.json() as Promise<T>;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError("Request timed out — is the API running?", 408);
    }
    if (err instanceof TypeError) {
      throw new ApiError(
        `Cannot reach API at ${API_URL}. Check NEXT_PUBLIC_API_URL and backend.`,
        0,
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function adminLogin(password: string, email?: string) {
  return request<{ ok: true; token: string; role: string; email: string }>(
    "/api/admin/login",
    {
      method: "POST",
      body: JSON.stringify({ password, email: email || undefined }),
    },
  );
}

export const BOOKING_STATUSES = ["new", "replied", "confirmed", "closed"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type AdminBooking = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  interest: "tour" | "homestay" | "both";
  selection: string | null;
  checkIn: string;
  checkOut: string;
  guests: number;
  message: string | null;
  createdAt: string;
  status: BookingStatus | null;
  updatedAt: string | null;
  userId?: string | null;
  pointsAwarded?: number | null;
  redemptionId?: string | null;
  discountUsd?: number | null;
};

export type GuestProfile = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  pointsBalance: number;
  createdAt: string;
};

export type Redemption = {
  id: string;
  userId: string;
  points: number;
  discountUsd: number | null;
  status: string;
  note: string | null;
  bookingId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CalendarBlock = {
  id: string;
  slug: string;
  start: string;
  end: string;
  reason: string | null;
  createdAt: string;
};

export type AdminUser = {
  id: string;
  email: string;
  role: string;
  createdAt: string;
};

export type Tour = {
  slug: string;
  title: { en: string; my: string };
  region: { en: string; my: string };
  summary: { en: string; my: string };
  days: number;
  priceFromUsd: number;
  image: string;
  imageAlt: { en: string; my: string };
  inclusions: { en: string; my: string }[];
  itinerary: unknown[];
};

export type Homestay = {
  slug: string;
  title: { en: string; my: string };
  city: { en: string; my: string };
  neighborhood: { en: string; my: string };
  summary: { en: string; my: string };
  nightsHint: number;
  priceFromUsd: number;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  propertyType: string;
  lat: number;
  lng: number;
  image: string;
  imageAlt: { en: string; my: string };
  photos: string[];
  rating: number;
  reviewCount: number;
  amenities: { en: string; my: string }[];
  tags: string[];
  hostNotes: { en: string; my: string };
};

export function fetchAdminBookings() {
  return request<AdminBooking[]>("/api/admin/bookings");
}

export function updateBookingStatus(id: string, status: BookingStatus) {
  return request<AdminBooking>(`/api/admin/bookings/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function deleteBooking(id: string) {
  return request<{ ok: true }>(`/api/admin/bookings/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function fetchNotifyChannels() {
  return request<{ telegram: boolean; email: boolean }>(
    "/api/admin/notify-channels",
  );
}

export function fetchAdminTripPlans() {
  return request<unknown[]>("/api/admin/trip-plans");
}

export function fetchAdminHealth() {
  return request<{
    ok: boolean;
    tours: number;
    homestays: number;
    bookings: number;
    tripPlans: number;
    aiConfigured: boolean;
    database: boolean;
  }>("/api/health");
}

export function fetchAdminGuests() {
  return request<GuestProfile[]>("/api/admin/guests");
}

export function adjustGuestPoints(id: string, delta: number, reason?: string) {
  return request<GuestProfile>(`/api/admin/guests/${encodeURIComponent(id)}/points`, {
    method: "POST",
    body: JSON.stringify({ delta, reason }),
  });
}

export function fetchAdminRedemptions() {
  return request<Redemption[]>("/api/admin/redemptions");
}

export function updateRedemption(
  id: string,
  status: string,
  discountUsd?: number,
) {
  return request<Redemption>(`/api/admin/redemptions/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status, discountUsd }),
  });
}

export function fetchCalendarBlocks(slug?: string) {
  const q = slug ? `?slug=${encodeURIComponent(slug)}` : "";
  return request<CalendarBlock[]>(`/api/admin/calendar-blocks${q}`);
}

export function createCalendarBlock(payload: {
  slug: string;
  start: string;
  end: string;
  reason?: string;
}) {
  return request<CalendarBlock>("/api/admin/calendar-blocks", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateCalendarBlock(
  id: string,
  payload: {
    slug: string;
    start: string;
    end: string;
    reason?: string;
  },
) {
  return request<CalendarBlock>(`/api/admin/calendar-blocks/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteCalendarBlock(id: string) {
  return request<{ ok: true }>(`/api/admin/calendar-blocks/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function fetchAdminUsers() {
  return request<AdminUser[]>("/api/admin/users");
}

export function createAdminUser(payload: {
  email: string;
  password: string;
  role: string;
}) {
  return request<AdminUser>("/api/admin/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchTours() {
  return request<Tour[]>("/api/tours");
}

export function fetchHomestays() {
  return request<Homestay[]>("/api/homestays");
}

export function upsertTour(tour: Tour) {
  return request<Tour>(`/api/admin/catalog/tours/${encodeURIComponent(tour.slug)}`, {
    method: "PUT",
    body: JSON.stringify(tour),
  });
}

export function deleteTour(slug: string) {
  return request<{ ok: true }>(`/api/admin/catalog/tours/${encodeURIComponent(slug)}`, {
    method: "DELETE",
  });
}

export function upsertHomestay(stay: Homestay) {
  return request<Homestay>(
    `/api/admin/catalog/homestays/${encodeURIComponent(stay.slug)}`,
    { method: "PUT", body: JSON.stringify(stay) },
  );
}

export function deleteHomestay(slug: string) {
  return request<{ ok: true }>(
    `/api/admin/catalog/homestays/${encodeURIComponent(slug)}`,
    { method: "DELETE" },
  );
}
