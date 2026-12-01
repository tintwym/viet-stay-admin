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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAdminToken();
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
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
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export function adminLogin(password: string) {
  return request<{ ok: true; token: string }>("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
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
