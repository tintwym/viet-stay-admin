const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ??
  "http://localhost:4851";

const TOKEN_KEY = "anviet-admin-token";
const ROLE_KEY = "anviet-admin-role";
const EMAIL_KEY = "anviet-admin-email";

export type ReplyChannel = "email" | "whatsapp" | "mark";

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

export function getAdminRole() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ROLE_KEY);
}

export function setAdminRole(role: string | null) {
  if (typeof window === "undefined") return;
  if (role) window.localStorage.setItem(ROLE_KEY, role);
  else window.localStorage.removeItem(ROLE_KEY);
  tokenListeners.forEach((listener) => listener());
}

export function getAdminEmail() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(EMAIL_KEY);
}

export function setAdminEmail(email: string | null) {
  if (typeof window === "undefined") return;
  if (email) window.localStorage.setItem(EMAIL_KEY, email);
  else window.localStorage.removeItem(EMAIL_KEY);
  tokenListeners.forEach((listener) => listener());
}

export function setAdminToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else {
    window.localStorage.removeItem(TOKEN_KEY);
    setAdminRole(null);
    setAdminEmail(null);
    return;
  }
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

export function isRenderHostedApi() {
  return /onrender\.com/i.test(API_URL);
}

function requestTimeoutMs(path = "") {
  if (path.startsWith("/api/admin/workspace")) return isRenderHostedApi() ? 120_000 : 60_000;
  // Render free tier can take 30–90s to wake from sleep.
  return isRenderHostedApi() ? 90_000 : 20_000;
}

function coldStartMessage() {
  return "API is waking on Render (cold start). This can take up to a minute — try again if it fails.";
}

let wakePromise: Promise<void> | null = null;
let wakeReadyUntil = 0;

function clearWakeCache() {
  wakePromise = null;
  wakeReadyUntil = 0;
}

function shouldRetryAfterWake(err: unknown) {
  if (err instanceof ApiError) {
    return err.status === 408 || err.status === 0 || err.status === 502 || err.status === 503;
  }
  return err instanceof TypeError;
}

/**
 * Wait until /api/health succeeds. Dedupes concurrent callers and caches success briefly
 * so login + dashboard load do not stampede a sleeping Render instance.
 */
export async function ensureApiAwake(signal?: AbortSignal): Promise<void> {
  if (typeof window === "undefined" || !isRenderHostedApi()) return;
  if (Date.now() < wakeReadyUntil) return;

  if (!wakePromise) {
    wakePromise = (async () => {
      const deadline = Date.now() + requestTimeoutMs();
      let attempt = 0;
      while (Date.now() < deadline) {
        if (signal?.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        attempt += 1;
        const controller = new AbortController();
        const remaining = deadline - Date.now();
        const attemptMs = Math.min(35_000, remaining);
        if (attemptMs <= 0) break;
        const timeout = window.setTimeout(() => controller.abort(), attemptMs);
        if (signal) {
          signal.addEventListener("abort", () => controller.abort(), { once: true });
        }
        try {
          const response = await fetch(`${API_URL}/api/health`, {
            signal: controller.signal,
            cache: "no-store",
          });
          if (response.ok) {
            wakeReadyUntil = Date.now() + 120_000;
            return;
          }
        } catch {
          /* retry */
        } finally {
          window.clearTimeout(timeout);
        }
        const backoff = Math.min(1_500 * attempt, 5_000);
        await new Promise<void>((resolve) => window.setTimeout(resolve, backoff));
      }
      throw new ApiError(coldStartMessage(), 408);
    })().finally(() => {
      wakePromise = null;
    });
  }

  try {
    await wakePromise;
  } catch (err) {
    clearWakeCache();
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError(coldStartMessage(), 408);
    }
    throw err;
  }
}

/** Fire-and-forget health check to warm a sleeping Render instance. */
export function wakeApi() {
  if (typeof window === "undefined") return;
  void ensureApiAwake().catch(() => {
    /* warm-up only */
  });
}

async function requestOnce<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAdminToken();
  const timeoutMs = requestTimeoutMs(path);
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
      throw new ApiError(
        isRenderHostedApi() ? coldStartMessage() : "Request timed out — is the API running?",
        408,
      );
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

export async function request<T>(path: string, init?: RequestInit, retried = false): Promise<T> {
  if (!retried && isRenderHostedApi()) {
    await ensureApiAwake(init?.signal ?? undefined);
  }
  try {
    return await requestOnce<T>(path, init);
  } catch (err) {
    // Never replay a write that may already have reached the server.
    const replayable = !path.startsWith("/api/admin/workspace") || !init?.method || init.method === "GET";
    if (!retried && replayable && isRenderHostedApi() && shouldRetryAfterWake(err)) {
      clearWakeCache();
      await ensureApiAwake(init?.signal ?? undefined);
      return request<T>(path, init, true);
    }
    throw err;
  }
}

export async function adminLogin(password: string, email?: string) {
  await ensureApiAwake();
  return request<{ ok: true; token: string; role: string; email: string }>(
    "/api/admin/login",
    {
      method: "POST",
      body: JSON.stringify({ password, email: email || undefined }),
    },
  );
}

export const BOOKING_STATUSES = [
  "new",
  "replied",
  "confirmed",
  "closed",
  "canceled",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type PromoCode = {
  id: string;
  code: string;
  discountUsd: number;
  maxRedemptions: number;
  usedCount: number;
  active: boolean;
  expiresAt: string | null;
  note: string | null;
  createdAt: string;
};

export type PriceAlertAdmin = {
  id: string;
  userId: string;
  kind: string;
  slug: string;
  email: string;
  createdAt: string;
  active: boolean;
};

export type PaymentCreditAdmin = {
  id: string;
  userId: string;
  bookingId: string | null;
  amountUsd: number;
  kind: string;
  status: string;
  note: string | null;
  opsNote?: string | null;
  stripeRefundId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type InquiryMessageAdmin = {
  id: string;
  bookingId: string;
  sender: string;
  body: string;
  createdAt: string;
  adminEmail?: string | null;
};

export type AdminBooking = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  interest: "tour" | "homestay" | "both" | "package";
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
  hostItineraryNotes?: string | null;
  guestShareToken?: string | null;
  repliedAt?: string | null;
  replyChannel?: ReplyChannel | string | null;
  confirmable?: boolean | null;
  depositRequested?: boolean | null;
  depositStatus?: string | null;
  confirmationNumber?: string | null;
  stripeCheckoutSessionId?: string | null;
  stripePaymentIntentId?: string | null;
  depositAmountUsd?: number | null;
  roomId?: string | null;
  guideId?: string | null;
  vehicleId?: string | null;
};

/** Booking target value for a stay is `homestay:<slug>`. */
export function staySlugFromSelection(selection: string | null): string | null {
  if (!selection) return null;
  if (selection.startsWith("homestay:")) return selection.slice("homestay:".length) || null;
  return null;
}

/** Homestay slugs blocked by a booking selection (direct stay or package combo). */
export function homestaySlugsFromSelection(
  selection: string | null,
  packages: TravelPackage[],
): string[] {
  if (!selection) return [];
  if (selection.startsWith("homestay:")) {
    const slug = selection.slice("homestay:".length);
    return slug ? [slug] : [];
  }
  if (selection.startsWith("package:")) {
    const slug = selection.slice("package:".length);
    const pkg = packages.find((item) => item.slug === slug);
    if (!pkg) return [];
    return pkg.items.filter((item) => item.kind === "homestay").map((item) => item.slug);
  }
  return [];
}

/** First stay slug for calendar chips (homestay or package → first homestay). */
export function primaryStaySlugFromSelection(
  selection: string | null,
  packages: TravelPackage[],
): string | null {
  const fromPackage = homestaySlugsFromSelection(selection, packages);
  if (fromPackage.length > 0) return fromPackage[0] ?? null;
  return staySlugFromSelection(selection);
}

export type GuestProfile = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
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
  /** Guest category: homestay | hotel */
  stayType?: string | null;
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
  gettingHere?: { en: string; my: string } | null;
  grabTip?: { en: string; my: string } | null;
  featured?: boolean | null;
  /** active | inactive — admin ops; null means active */
  opsStatus?: string | null;
};

export type TravelPackage = {
  slug: string;
  title: { en: string; my: string };
  region: { en: string; my: string };
  summary: { en: string; my: string };
  pullQuote: { en: string; my: string };
  nightsHint: number;
  daysHint: number;
  priceFromUsd: number;
  image: string;
  imageAlt: { en: string; my: string };
  items: { kind: string; slug: string }[];
  highlights: { en: string; my: string }[];
  inquiryOpen?: boolean | null;
  opsNote?: { en: string; my: string } | null;
};

export type TourDepartureAdmin = {
  id: string;
  tourSlug: string;
  departureDate: string;
  capacity: number;
  seatsBooked: number;
  seatsFromInquiries: number;
  seatsLeft: number;
  notes: string | null;
  seatsBookedOverride: number | null;
  guideId: string | null;
  vehicleId: string | null;
  assignmentConflict: boolean;
  createdAt: string;
};

export type TourDepartureRequest = {
  tourSlug: string;
  departureDate: string;
  capacity: number;
  notes?: string;
  seatsBookedOverride?: number | null;
  guideId?: string | null;
  vehicleId?: string | null;
};

export function fetchAdminBookings() {
  return request<AdminBooking[]>("/api/admin/bookings");
}

export type AdminAnalytics = {
  from: string;
  to: string;
  inquiries: number;
  statusNew: number;
  statusReplied: number;
  statusConfirmed: number;
  statusClosed: number;
  reachedReplied?: number;
  reachedConfirmed?: number;
  repliedRate: number;
  confirmRate: number;
  avgNights: number;
  depositsPaidCount: number;
  depositsPaidUsd: number;
  tripPlans: number;
  tripPlansAi: number;
  tripPlansSample: number;
  guestsTotal: number;
  guestsNew: number;
  interestMix: {
    tour: number;
    homestay: number;
    both: number;
    package: number;
  };
  topSelections: { key: string; count: number }[];
  dailyVolume: { date: string; inquiries: number; plans: number }[];
};

export function fetchAdminAnalytics(from?: string, to?: string) {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const q = params.toString();
  return request<AdminAnalytics>(`/api/admin/analytics${q ? `?${q}` : ""}`);
}

export type AdminOverview = {
  guests: number;
  homestays: number;
  rooms: number;
  packages: number;
  tours: number;
  inquiriesOpen: number;
  inquiriesConfirmed: number;
  inquiriesAll: number;
  depositsPaidCount: number;
  depositsPaidUsd: number;
  guidesActive: number;
  vehiclesAvailable: number;
  ticketsOpen: number;
  expensesPendingUsd: number;
};

export function fetchAdminOverview() {
  return request<AdminOverview>("/api/admin/overview");
}

export function createAdminBooking(payload: {
  name: string;
  email: string;
  phone?: string | null;
  interest: string;
  selection?: string | null;
  checkIn: string;
  checkOut: string;
  guests: number;
  message?: string | null;
  roomId?: string | null;
  guideId?: string | null;
  vehicleId?: string | null;
}) {
  return request<AdminBooking>("/api/admin/bookings", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateBookingAssignment(
  id: string,
  payload: { roomId?: string | null; guideId?: string | null; vehicleId?: string | null },
) {
  return request<AdminBooking>(`/api/admin/bookings/${encodeURIComponent(id)}/assignment`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function updateBookingStatus(
  id: string,
  status: BookingStatus,
  hostItineraryNotes?: string,
  replyChannel?: ReplyChannel,
  options?: { confirmable?: boolean; depositRequested?: boolean },
) {
  return request<AdminBooking>(`/api/admin/bookings/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({
      status,
      hostItineraryNotes,
      replyChannel,
      confirmable: options?.confirmable,
      depositRequested: options?.depositRequested,
    }),
  });
}

export type StripeAdminStatus = {
  enabled: boolean;
  publishableKeySet: boolean;
  webhookSet: boolean;
  mode: "off" | "test" | "live";
  depositAmountUsd: number;
};

export function fetchStripeAdminStatus() {
  return request<StripeAdminStatus>("/api/admin/stripe/status");
}

export type MmqrSettings = {
  enabled: boolean;
  merchantName: string;
  qrImage: string;
  walletLabel: string;
  walletPhone: string;
  mmkPerUsd: number;
};

export type MmqrPayment = {
  bookingId: string;
  reference: string;
  amountMmk: number;
  mmkPerUsd: number;
  status: "awaiting" | "review" | "rejected" | "paid";
  transactionId: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectReason: string | null;
  updatedAt: string;
};

export type MmqrAdminView = {
  configured: boolean;
  suggestedMmk: number;
  payment: MmqrPayment | null;
  proofImage: string | null;
  booking: AdminBooking;
};

export function fetchMmqrSettings() {
  return request<MmqrSettings>("/api/admin/mmqr/settings");
}

export function updateMmqrSettings(settings: MmqrSettings) {
  return request<MmqrSettings>("/api/admin/mmqr/settings", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
}

export function fetchMmqrPayments() {
  return request<MmqrPayment[]>("/api/admin/mmqr/payments");
}

export function fetchBookingMmqr(id: string) {
  return request<MmqrAdminView>(`/api/admin/bookings/${encodeURIComponent(id)}/mmqr`);
}

export function setBookingMmqrAmount(id: string, amountMmk: number) {
  return request<MmqrAdminView>(`/api/admin/bookings/${encodeURIComponent(id)}/mmqr`, {
    method: "PUT",
    body: JSON.stringify({ amountMmk }),
  });
}

export function reviewBookingMmqr(id: string, action: "approve" | "reject", reason?: string) {
  return request<MmqrAdminView>(`/api/admin/bookings/${encodeURIComponent(id)}/mmqr/review`, {
    method: "POST",
    body: JSON.stringify({ action, reason }),
  });
}

export function createBookingGuestShare(id: string) {
  return request<{ token: string; path: string }>(
    `/api/admin/bookings/${encodeURIComponent(id)}/guest-share`,
    { method: "POST", body: "{}" },
  );
}

const CANONICAL_GUEST_SITE_URL = "https://viet-stay.vercel.app";
const RETIRED_GUEST_HOSTS = new Set([
  "viet-stay-frontend.vercel.app",
  "www.viet-stay-frontend.vercel.app",
]);

function normalizeGuestOrigin(value: string) {
  const trimmed = value.trim().replace(/\/$/, "");
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function guestHostOf(origin: string) {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return "";
  }
}

/** Guest site for quote/plan links. Never emit retired frontend host or prod localhost. */
export function getGuestSiteUrl() {
  const explicit =
    process.env.NEXT_PUBLIC_GUEST_SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "";
  if (explicit) {
    const origin = normalizeGuestOrigin(explicit);
    const host = guestHostOf(origin);
    if (RETIRED_GUEST_HOSTS.has(host)) return CANONICAL_GUEST_SITE_URL;
    if (host === "localhost" || host === "127.0.0.1") {
      // Vercel builds sometimes omit GUEST_SITE_URL — avoid baking localhost into share links.
      if (process.env.VERCEL || process.env.NODE_ENV === "production") {
        return CANONICAL_GUEST_SITE_URL;
      }
    }
    return origin;
  }
  if (process.env.NODE_ENV === "development" && !process.env.VERCEL) {
    return "http://localhost:3847";
  }
  return CANONICAL_GUEST_SITE_URL;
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
    packages: number;
    bookings: number;
    tripPlans: number;
    aiConfigured: boolean;
    database: boolean;
    databaseConfigured?: boolean;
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

export type AppAlert = {
  id: string;
  kind: "holiday" | "travel" | "ops" | string;
  title: { en: string; my: string; vi?: string | null };
  body: { en: string; my: string; vi?: string | null };
  startDate: string;
  endDate: string;
  severity: "info" | "warn" | string;
  enabled?: boolean | null;
};

export type AppAlertRequest = {
  kind: "holiday" | "travel" | "ops";
  title: { en: string; my: string; vi?: string };
  body: { en: string; my: string; vi?: string };
  startDate: string;
  endDate: string;
  severity: "info" | "warn";
  enabled: boolean;
};

export function fetchAdminAlerts() {
  return request<AppAlert[]>("/api/admin/alerts");
}

export function fetchAdminPromos() {
  return request<PromoCode[]>("/api/admin/promos");
}

export function createAdminPromo(payload: {
  code: string;
  discountUsd: number;
  maxRedemptions: number;
  active?: boolean;
  expiresAt?: string | null;
  note?: string | null;
}) {
  return request<PromoCode>("/api/admin/promos", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminPromo(
  id: string,
  payload: {
    discountUsd?: number;
    maxRedemptions?: number;
    active?: boolean;
    expiresAt?: string | null;
    note?: string | null;
  },
) {
  return request<PromoCode>(`/api/admin/promos/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteAdminPromo(id: string) {
  return request<{ ok: true }>(`/api/admin/promos/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function fetchAdminPriceAlerts() {
  return request<PriceAlertAdmin[]>("/api/admin/price-alerts");
}

export function fetchAdminCredits() {
  return request<PaymentCreditAdmin[]>("/api/admin/credits");
}

export function issueBookingCredit(
  bookingId: string,
  payload: { amountUsd: number; kind: string; note?: string },
) {
  return request<PaymentCreditAdmin>(
    `/api/admin/bookings/${encodeURIComponent(bookingId)}/credit`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

export function updateAdminCreditStatus(id: string, status: string) {
  return request<PaymentCreditAdmin>(`/api/admin/credits/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function fetchAdminBookingMessages(bookingId: string) {
  return request<InquiryMessageAdmin[]>(
    `/api/admin/bookings/${encodeURIComponent(bookingId)}/messages`,
  );
}

export function postAdminBookingMessage(bookingId: string, body: string) {
  return request<InquiryMessageAdmin>(
    `/api/admin/bookings/${encodeURIComponent(bookingId)}/messages`,
    { method: "POST", body: JSON.stringify({ body }) },
  );
}

export function createAdminAlert(payload: AppAlertRequest) {
  return request<AppAlert>("/api/admin/alerts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminAlert(id: string, payload: AppAlertRequest) {
  return request<AppAlert>(`/api/admin/alerts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteAdminAlert(id: string) {
  return request<{ ok: true }>(`/api/admin/alerts/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function fetchTourDepartures(tourSlug?: string, includePast = false) {
  const params = new URLSearchParams();
  if (tourSlug) params.set("tourSlug", tourSlug);
  if (includePast) params.set("includePast", "true");
  const q = params.size ? `?${params.toString()}` : "";
  return request<TourDepartureAdmin[]>(`/api/admin/tour-departures${q}`);
}

export function createTourDeparture(payload: TourDepartureRequest) {
  return request<TourDepartureAdmin>("/api/admin/tour-departures", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateTourDeparture(id: string, payload: TourDepartureRequest) {
  return request<TourDepartureAdmin>(`/api/admin/tour-departures/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteTourDeparture(id: string) {
  return request<{ ok: true }>(`/api/admin/tour-departures/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export type AdminStayReview = {
  id: string;
  slug: string;
  name: string;
  country: string;
  date: string;
  rating: number;
  text: { en: string; my: string };
  published: boolean;
  source: "sample" | "moderated" | string;
  mutable: boolean;
  createdAt: string | null;
};

export type StayReviewUpsert = {
  slug: string;
  name: string;
  country: string;
  date: string;
  rating: number;
  text: { en: string; my: string };
  published: boolean;
};

export function fetchStayReviews(slug?: string) {
  const q = slug ? `?slug=${encodeURIComponent(slug)}` : "";
  return request<AdminStayReview[]>(`/api/admin/stay-reviews${q}`);
}

export function createStayReview(payload: StayReviewUpsert) {
  return request<unknown>("/api/admin/stay-reviews", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateStayReview(id: string, payload: StayReviewUpsert) {
  return request<unknown>(`/api/admin/stay-reviews/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function setStayReviewPublished(id: string, published: boolean) {
  return request<unknown>(`/api/admin/stay-reviews/${encodeURIComponent(id)}/published`, {
    method: "PATCH",
    body: JSON.stringify({ published }),
  });
}

export function deleteStayReview(id: string) {
  return request<{ ok: true }>(`/api/admin/stay-reviews/${encodeURIComponent(id)}`, {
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

export function fetchPackages() {
  return request<TravelPackage[]>("/api/packages");
}

export function upsertPackage(travelPackage: TravelPackage) {
  return request<TravelPackage>(
    `/api/admin/catalog/packages/${encodeURIComponent(travelPackage.slug)}`,
    { method: "PUT", body: JSON.stringify(travelPackage) },
  );
}

export function deletePackage(slug: string) {
  return request<{ ok: true }>(
    `/api/admin/catalog/packages/${encodeURIComponent(slug)}`,
    { method: "DELETE" },
  );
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

export type AdminAuditEntry = {
  id: string;
  adminEmail: string;
  adminRole: string;
  action: string;
  entityType: string;
  entityId: string;
  detail: string | null;
  createdAt: string;
};

export function fetchAdminAuditLog(limit = 50) {
  return request<AdminAuditEntry[]>(`/api/admin/audit-log?limit=${limit}`);
}

export type StayRoom = {
  id: string;
  staySlug: string;
  name: string;
  roomType: string;
  capacityAdults: number;
  capacityChildren: number;
  facilities: string[];
  priceUsd: number;
  inventoryCount: number;
  status: string;
  notes: string | null;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StayRoomRequest = {
  staySlug: string;
  name: string;
  roomType: string;
  capacityAdults: number;
  capacityChildren: number;
  facilities: string[];
  priceUsd: number;
  inventoryCount: number;
  status: string;
  notes?: string | null;
  imageUrl?: string | null;
};

export type TourGuide = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  languages: string[];
  specialization: string | null;
  experienceYears: number | null;
  dailyFeeUsd: number | null;
  status: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TourGuideRequest = {
  name: string;
  email?: string | null;
  phone?: string | null;
  languages: string[];
  specialization?: string | null;
  experienceYears?: number | null;
  dailyFeeUsd?: number | null;
  status: string;
  notes?: string | null;
};

export type TransportVehicle = {
  id: string;
  label: string;
  vehicleType: string;
  plateNumber: string | null;
  model: string | null;
  capacity: number;
  driverName: string | null;
  driverPhone: string | null;
  transferPriceUsd: number | null;
  status: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TransportVehicleRequest = {
  label: string;
  vehicleType: string;
  plateNumber?: string | null;
  model?: string | null;
  capacity: number;
  driverName?: string | null;
  driverPhone?: string | null;
  transferPriceUsd?: number | null;
  status: string;
  notes?: string | null;
};

export type FinanceExpense = {
  id: string;
  category: string;
  amountUsd: number;
  description: string;
  incurredOn: string;
  status: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FinanceExpenseRequest = {
  category: string;
  amountUsd: number;
  description: string;
  incurredOn: string;
  status: string;
  notes?: string | null;
};

export type SupportTicket = {
  id: string;
  subject: string;
  guestName: string | null;
  guestEmail: string | null;
  bookingId: string | null;
  category: string;
  priority: string;
  status: string;
  body: string;
  adminNotes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SupportTicketRequest = {
  subject: string;
  guestName?: string | null;
  guestEmail?: string | null;
  bookingId?: string | null;
  category: string;
  priority: string;
  status: string;
  body: string;
  adminNotes?: string | null;
};

export function fetchAdminRooms(staySlug?: string) {
  const q = staySlug ? `?staySlug=${encodeURIComponent(staySlug)}` : "";
  return request<StayRoom[]>(`/api/admin/rooms${q}`);
}

/** Rooms for a booking selection — all package homestays, or none for tour-only. */
export async function fetchAdminRoomsForSelection(
  selection: string | null,
  packages: TravelPackage[],
): Promise<StayRoom[]> {
  const slugs = homestaySlugsFromSelection(selection, packages);
  if (slugs.length === 0) return [];
  if (slugs.length === 1) return fetchAdminRooms(slugs[0]);
  const all = await fetchAdminRooms();
  const allowed = new Set(slugs);
  return all.filter((room) => allowed.has(room.staySlug));
}

export function createAdminRoom(payload: StayRoomRequest) {
  return request<StayRoom>("/api/admin/rooms", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminRoom(id: string, payload: StayRoomRequest) {
  return request<StayRoom>(`/api/admin/rooms/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteAdminRoom(id: string) {
  return request<{ ok: true }>(`/api/admin/rooms/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function fetchAdminGuides() {
  return request<TourGuide[]>("/api/admin/guides");
}

export function createAdminGuide(payload: TourGuideRequest) {
  return request<TourGuide>("/api/admin/guides", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminGuide(id: string, payload: TourGuideRequest) {
  return request<TourGuide>(`/api/admin/guides/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteAdminGuide(id: string) {
  return request<{ ok: true }>(`/api/admin/guides/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function fetchAdminTransport() {
  return request<TransportVehicle[]>("/api/admin/transport");
}

export function createAdminTransport(payload: TransportVehicleRequest) {
  return request<TransportVehicle>("/api/admin/transport", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminTransport(id: string, payload: TransportVehicleRequest) {
  return request<TransportVehicle>(`/api/admin/transport/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteAdminTransport(id: string) {
  return request<{ ok: true }>(`/api/admin/transport/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function fetchAdminExpenses() {
  return request<FinanceExpense[]>("/api/admin/expenses");
}

export function createAdminExpense(payload: FinanceExpenseRequest) {
  return request<FinanceExpense>("/api/admin/expenses", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminExpense(id: string, payload: FinanceExpenseRequest) {
  return request<FinanceExpense>(`/api/admin/expenses/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteAdminExpense(id: string) {
  return request<{ ok: true }>(`/api/admin/expenses/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function fetchAdminSupportTickets(status?: string) {
  const q = status ? `?status=${encodeURIComponent(status)}` : "";
  return request<SupportTicket[]>(`/api/admin/support-tickets${q}`);
}

export function createAdminSupportTicket(payload: SupportTicketRequest) {
  return request<SupportTicket>("/api/admin/support-tickets", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminSupportTicket(id: string, payload: SupportTicketRequest) {
  return request<SupportTicket>(`/api/admin/support-tickets/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteAdminSupportTicket(id: string) {
  return request<{ ok: true }>(`/api/admin/support-tickets/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
