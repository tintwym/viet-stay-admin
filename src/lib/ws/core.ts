import { MANUAL_PAYMENTS } from "@/lib/payment-methods";
import {
  getAdminToken,
  getApiUrl,
  request,
  type AdminAuditEntry,
  type AdminBooking,
  type AdminStayReview,
  type AdminUser,
  type CalendarBlock,
  type FinanceExpense,
  type GuestProfile,
  type Homestay,
  type PaymentCreditAdmin,
  type PromoCode,
  type Redemption,
  type StayRoom,
  type SupportTicket,
  type Tour,
  type TourDepartureAdmin,
  type TourGuide,
  type TransportVehicle,
  type TravelPackage,
} from "@/lib/api";
import { preparePaymentImage } from "@/lib/payment-image";

export type Rec = { id: string; [key: string]: any };
export type Doc = Record<string, any>;
export type Level = "none" | "view" | "edit";

export type Snapshot = {
  me: { id: string; email: string; role: string };
  permissions: Record<string, Level>;
  roles: Record<string, Record<string, Level>>;
  records: Record<string, Rec[]>;
  bookings: (AdminBooking & { refundStatus?: string | null; refundAmountUsd?: number | null })[];
  customers: GuestProfile[];
  homestays: Homestay[];
  tours: Tour[];
  packages: TravelPackage[];
  seeded: string[];
  rooms: StayRoom[];
  departures: TourDepartureAdmin[];
  guides: TourGuide[];
  vehicles: TransportVehicle[];
  expenses: FinanceExpense[];
  credits: PaymentCreditAdmin[];
  tickets: SupportTicket[];
  promos: PromoCode[];
  reviews: (AdminStayReview & { bookingId?: string | null })[];
  blocks: CalendarBlock[];
  redemptions: Redemption[];
  admins: AdminUser[];
  audit: AdminAuditEntry[];
  integrations: Record<string, boolean>;
  depositDefault: number;
  emailTemplates: Record<string, { subject: string; body: string }>;
};

const W = "/api/admin/workspace";
const enc = encodeURIComponent;

export function call<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  return request<T>(W + path, {
    method,
    body: body === undefined ? (method === "GET" || method === "DELETE" ? undefined : "{}") : JSON.stringify(body),
  });
}

export const api = {
  snapshot: () => call<Snapshot>(""),
  create: (c: string, body: Doc) => call<Rec>(`/records/${c}`, "POST", body),
  put: (c: string, id: string, body: Doc) => call<Rec>(`/records/${c}/${enc(id)}`, "PUT", body),
  patch: (c: string, id: string, body: Doc) => call<Rec>(`/records/${c}/${enc(id)}`, "PATCH", body),
  remove: (c: string, id: string) => call(`/records/${c}/${enc(id)}`, "DELETE"),
  send: (body: Doc) => call<Rec>("/messages", "POST", body),
};

export type FileRef = { id: string; name: string; type: string; size: number; url: string; uploadedAt: string };

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}

export async function uploadFile(file: File, module: string, isPublic: boolean): Promise<FileRef> {
  let data: string;
  if (file.type.startsWith("image/")) {
    try {
      data = await preparePaymentImage(file);
    } catch {
      throw new Error("Upload a JPG, PNG, or WebP image under 20 MB");
    }
  } else {
    if (file.size > 10 * 1024 * 1024) throw new Error("Files can be up to 10 MB");
    data = await readDataUrl(file);
  }
  return call<FileRef>("/files", "POST", { module, data, public: isPublic, name: file.name });
}

export async function fetchPrivateFile(id: string): Promise<Blob> {
  const response = await fetch(`${getApiUrl()}${W}/files/${enc(id)}`, {
    headers: { Authorization: `Bearer ${getAdminToken() ?? ""}` },
  });
  if (!response.ok) throw new Error("Could not open this file");
  return response.blob();
}

export function errText(err: unknown) {
  return err instanceof Error ? err.message : "Something went wrong";
}

// ---------------------------------------------------------------- formatting

export const num = (v: unknown, fallback = 0) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : fallback;
};
export const sum = <T,>(rows: T[], fn: (row: T) => number) => rows.reduce((a, r) => a + (fn(r) || 0), 0);
export const avg = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const list = <T = any,>(v: unknown): T[] => (Array.isArray(v) ? v : []);

const LABELS: Record<string, string> = {
  in_progress: "In progress",
  changes_requested: "Changes requested",
  bank: "Bank transfer",
  card: MANUAL_PAYMENTS ? "Credit card" : "Stripe",
  debit: "Debit card",
  mmqr: "MMQR",
  ewallet: "E-wallet",
  ops: "Operations",
  normal: "Medium",
  general: "Inquiry",
  host: "Homestay owner",
  operator: "Tour operator",
  vip: "VIP",
  not_delivered: "Not delivered",
  "email+website": "Email + website",
  auto: "Automatic",
  loyalty_silver: "Silver members",
  loyalty_gold: "Gold members",
  homestays: "All homestays",
  trips: "All trips",
  selected: "Selected services",
  all: "All",
};

export function label(v: unknown): string {
  const s = String(v ?? "");
  if (!s) return "";
  if (LABELS[s]) return LABELS[s];
  const t = s.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function slugify(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);
}

export function fold(s: unknown) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// ---------------------------------------------------------------- dates

export function isoDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export const today = () => isoDay(new Date());
/** Calendar day of a value. Full timestamps use the local day; date-only values pass through. */
export const day = (v: unknown) => {
  const s = String(v ?? "");
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return isoDay(d);
  }
  return s.slice(0, 10);
};
export function addDays(d: string, n: number) {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
export function diffDays(a: string, b: string) {
  const n = Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 86400000);
  return Number.isFinite(n) ? -n : 0;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function fmtDate(v: unknown) {
  const s = String(v ?? "");
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(s);
  if (!m) return s;
  const mon = MONTHS[Number(m[2]) - 1] ?? m[2];
  return m[3] ? `${Number(m[3])} ${mon} ${m[1]}` : `${mon} ${m[1]}`;
}
export function fmtDateTime(v: unknown) {
  const s = String(v ?? "");
  if (s.length <= 10) return fmtDate(s);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return `${fmtDate(isoDay(d))}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
export const monthName = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

// ---------------------------------------------------------------- money

export type Currency = { code: string; rate: number };

export function rates(settings: Doc): Record<string, number> {
  return { USD: 1, VND: num(settings.vndPerUsd) || 25500, MMK: num(settings.mmkPerUsd) || 4800 };
}

export function fmtMoney(usd: number, cur: Currency) {
  const v = (usd || 0) * cur.rate;
  const sign = v < 0 ? "-" : "";
  const a = Math.abs(v);
  if (cur.code === "VND") return `${sign}₫${Math.round(a).toLocaleString("en-US")}`;
  if (cur.code === "MMK") return `${sign}MMK ${Math.round(a).toLocaleString("en-US")}`;
  return `${sign}$${a.toLocaleString("en-US", { maximumFractionDigits: a % 1 ? 2 : 0 })}`;
}

export function fmtCompact(usd: number, cur: Currency) {
  const v = (usd || 0) * cur.rate;
  const p = cur.code === "VND" ? "₫" : cur.code === "MMK" ? "K" : "$";
  const a = Math.abs(v);
  const s = a >= 1e9 ? `${+(a / 1e9).toFixed(1)}B` : a >= 1e6 ? `${+(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `${+(a / 1e3).toFixed(0)}k` : Math.round(a).toLocaleString("en-US");
  return `${v < 0 ? "-" : ""}${p}${s}`;
}

export function toDisplay(usd: number, cur: Currency) {
  return cur.code === "USD" ? round2(usd) : Math.round(usd * cur.rate);
}

// ---------------------------------------------------------------- localized text

export type L = { en: string; my: string; vi?: string | null };
export const en = (l?: L | null) => l?.en ?? "";
export function loc(text: string, prev?: L | null): L {
  const t = (text ?? "").trim();
  if (prev && prev.en === t) return prev;
  return { en: t, my: t };
}
export function locList(items: string[], prev?: L[] | null): L[] {
  return items.map((t) => loc(t, (prev ?? []).find((p) => p.en === t)));
}
