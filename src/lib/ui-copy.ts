import type { DashboardSection } from "@/components/dashboard-shell";

/** Admin console UI strings (internal tool — single copy module, not i18n). */

export const adminCopy = {
  shareQuoteCopied: "Guest quote link copied",
  shareQuoteFailed: "Could not create link",
  statusUpdateFailed: "Could not update status",
  deleteInquiryFailed: "Could not delete inquiry",
  loginFailed: "Login failed",
  wakingApi:
    "Waking API on Render… first load after idle can take up to a minute.",
  signingIn: "Signing in…",
  loadingConsole: "Loading console…",
  loadingConsoleWaking: "Waking API, then loading console…",
  searchInquiries: "Search guests, email, stay…",
  searchInquiriesAria: "Search inquiries",
  hostNotesPlaceholder: "Check-in time, pier meeting point, packing tips…",
  inquiryDetailAria: "Inquiry detail",
  closeAria: "Close",
  mailSubjectInquiry: "Your An Việt inquiry",
  copyGuestQuoteLink: "Copy guest quote link",
  emailCta: "Email",
  whatsappCta: "WhatsApp",
  deleting: "Deleting…",
  deleteInquiry: "Delete inquiry",
  deleteConfirm: (name: string) =>
    `Delete inquiry from ${name}? This cannot be undone.`,
  labelStayTour: "Stay / tour",
  labelDates: "Dates",
  labelGuests: "Guests",
  labelEmail: "Email",
  labelPhone: "Phone",
  labelLoyalty: "Loyalty",
  labelMessage: "Message",
  labelUpdateStatus: "Update status",
  hostNotesLabel: "Host itinerary notes (shown to guest when confirmed)",
  loyaltyUser: (id: string) => `User ${id}`,
  loyaltyPoints: (n: number) => `+${n} points awarded`,
  loyaltyRedeem: (usd: number) => `~$${usd} redeem applied`,
  nightsSuffix: (n: number) => ` · ${n} nights`,
  guestsMeta: (priceUsd: number, maxGuests: number) =>
    `$${priceUsd} · ${maxGuests} guests`,
  viewerReadOnly:
    "Signed in as viewer — changes are disabled. Contact an owner for edit access.",
  alertsOff:
    "Alert channels are off. New inquiries only appear here until Telegram or email env vars are configured.",
  needsAttention: "Needs attention",
  newInquiries: (n: number) => `${n} new inquir${n === 1 ? "y" : "ies"}`,
  replyOrConfirm: "Reply or confirm to keep the stay calendar accurate.",
  reviewQueue: "Review queue",
  latestInquiries: "Latest inquiries",
  latestInquiriesHint: "Open a row for status, contact, and loyalty detail",
  viewAll: "View all →",
  aiTripPlans: "AI trip plans",
  aiTripPlansHint: "Plans generated from the public AI planner",
} as const;

export type DashboardKpiItem = {
  id: string;
  label: string;
  value: number;
  hint: string;
  active?: boolean;
  onClick?: () => void;
};

export function dashboardKpiItems(input: {
  counts: { new: number; confirmed: number; all: number };
  plansCount: number;
  section: DashboardSection;
  filter: string;
  openInquiries: (f: "new" | "confirmed" | "all") => void;
  setSection: (s: DashboardSection) => void;
}): DashboardKpiItem[] {
  const { counts, plansCount, section, filter, openInquiries, setSection } = input;
  return [
    {
      id: "new",
      label: "New",
      value: counts.new,
      hint: "Waiting for reply",
      active: section === "inquiries" && filter === "new",
      onClick: () => openInquiries("new"),
    },
    {
      id: "confirmed",
      label: "Confirmed",
      value: counts.confirmed,
      hint: "Dates blocked",
      active: section === "inquiries" && filter === "confirmed",
      onClick: () => openInquiries("confirmed"),
    },
    {
      id: "all",
      label: "All inquiries",
      value: counts.all,
      hint: "Full queue",
      active: section === "inquiries" && filter === "all",
      onClick: () => openInquiries("all"),
    },
    {
      id: "plans",
      label: "Trip plans",
      value: plansCount,
      hint: "AI requests",
      active: section === "plans",
      onClick: () => setSection("plans"),
    },
  ];
}

export function plansKpiItems(input: {
  plansTotal: number;
  plansGemini: number;
  plansSample: number;
  newInquiries: number;
  openInquiries: (f: "new") => void;
}): DashboardKpiItem[] {
  return [
    {
      id: "plans-total",
      label: "Total plans",
      value: input.plansTotal,
      hint: "All time in store",
    },
    {
      id: "plans-gemini",
      label: "Gemini",
      value: input.plansGemini,
      hint: "Live model",
    },
    {
      id: "plans-sample",
      label: "Sample",
      value: input.plansSample,
      hint: "Fallback drafts",
    },
    {
      id: "back-inquiries",
      label: "New inquiries",
      value: input.newInquiries,
      hint: "Needs attention",
      onClick: () => input.openInquiries("new"),
    },
  ];
}