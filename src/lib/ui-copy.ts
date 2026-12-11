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
  viewerControlHint: "Viewer role — editing is disabled",
  markAsReplied: "Mark as replied",
  guestQuoteSection: "Guest quote link",
  guestQuoteCreated: "Link ready — share or copy below",
  guestQuoteNotCreated: "No link yet — create one to share a read-only quote page",
  confirmationSection: "Confirmation & deposit",
  confirmationNumberLabel: "Confirmation #",
  confirmationNumberEmpty: "Issued when status is confirmed",
  depositStatusLabel: "Deposit status",
  confirmableLabel: "Guest may proceed (confirmable)",
  depositRequestedLabel: "Request deposit from guest",
  depositStatusValues: {
    none: "None",
    requested: "Requested",
    pending: "Checkout started",
    paid: "Paid",
  } as Record<string, string>,
  activityNew: (age: string) => `New · ${age}`,
  activityReplied: (channel: string, age: string) => `Replied ${channel} · ${age}`,
  activityUpdated: (age: string) => `Updated · ${age}`,
  replyChannelLabel: {
    email: "via email",
    whatsapp: "via WhatsApp",
    mark: "manually",
  } as Record<string, string>,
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
  planDetailAria: "Trip plan detail",
  planEstimateLabel: "Estimated total",
  planItinerarySection: "Itinerary",
  planGuestNotes: "Planner notes",
  planLinksSection: "Related records",
  viewGuestAccount: (id: string) => `Guest account · ${id}`,
  viewInquiry: (id: string) => `Inquiry · ${id}`,
  viewGuestProfile: "View guest profile",
  guestInquiries: (n: number) =>
    n === 1 ? "1 related inquiry" : `${n} related inquiries`,
  openGuestInquiries: "View inquiries",
  matchGuestNone: "No guest account matches this email yet",
  calendarDayTitle: (label: string) => `Ops · ${label}`,
  calendarDayEmpty: "No blocks or confirmed stays on this night.",
  calendarBlocksHeading: (n: number) =>
    n === 1 ? "1 manual block" : `${n} manual blocks`,
  calendarStaysHeading: (n: number) =>
    n === 1 ? "1 confirmed stay" : `${n} confirmed stays`,
  calendarNext14: "Next 14 days",
  calendarNext14Hint: "Tap a day for blocks and confirmed stays",
  calendarOpenDay: "Open day",
  duplicatePackage: "Duplicate",
  packageUnknownSlug: (slug: string) => `Unknown slug “${slug}” — pick from catalog or fix before save`,
  removePackageItem: "Remove",
  funnelTitle: "30-day inquiry funnel",
  funnelHint: "Counts from inquiries created in the last ~30 days.",
  funnelInquiries: "Inquiries",
  funnelReplied: "Replied+",
  funnelConfirmed: "Confirmed+",
  funnelClosed: "Closed",
  funnelConversion: (pct: number) => `${pct}% of inquiries`,
  funnelAvgNights: (n: number) => `Avg ${n} nights`,
  funnelTopStay: (label: string, count: number) =>
    `Top pick: ${label} (${count})`,
  notificationsTitle: "New since last visit",
  notificationsEmpty: "You are caught up.",
  notificationsMarkAll: "Mark all seen",
  notificationsAria: (n: number) =>
    n > 0 ? `${n} new inquiries` : "Notifications",
  bulkSelected: (n: number) => `${n} selected`,
  bulkMarkClosed: "Mark closed",
  bulkMarkReplied: "Mark replied",
  bulkConfirmClosed: (n: number) =>
    `Mark ${n} inquiry${n === 1 ? "" : "ies"} as closed?`,
  bulkConfirmReplied: (n: number) =>
    `Mark ${n} inquiry${n === 1 ? "" : "ies"} as replied?`,
  bulkBusy: "Updating…",
  exportCsv: "Export CSV",
  exportCsvSelected: "Export selected",
  auditTitle: "Recent audit log",
  auditHint: "Status changes, points, catalog, calendar blocks, tour departures, and stay reviews.",
  tourDeparturesTitle: "Tour departures & seats",
  tourDeparturesHint:
    "Upcoming departure dates per tour. Seats booked count confirmed, replied, and new inquiries (or manual override).",
  tourDeparturesPickTour: "Tour",
  tourDeparturesAdd: "Add departure",
  tourDeparturesSave: "Save departure",
  tourDeparturesIncludePast: "Show past dates",
  tourDeparturesEmpty: "No departures for this tour yet.",
  tourDeparturesSeatsLeft: (left: number, capacity: number) => `${left} / ${capacity} left`,
  packageInquiryOpen: "Open for inquiries",
  packageInquiryClosed: "Inquiries paused",
  packageOpsNoteEn: "Ops note (EN)",
  packageOpsNoteMy: "Ops note (MY)",
  reviewsModerationTitle: "Guest review moderation",
  reviewsModerationHint:
    "Publish real guest feedback per stay. Samples from seed data stay hidden until you add moderated reviews.",
  reviewsPickStay: "Filter by stay",
  reviewsAllStays: "All homestays",
  reviewsAdd: "Add review",
  reviewsSave: "Save review",
  reviewsPublished: "Published",
  reviewsDraft: "Draft",
  reviewsSampleBadge: "Seed sample",
  reviewsNoRows: "No reviews for this filter yet.",
  reviewsDeleteConfirm: "Delete this review? Guests will no longer see it.",
  reviewsAuthor: "Guest name",
  reviewsCountry: "Country",
  reviewsMonth: "Month (YYYY-MM)",
  reviewsRating: "Rating",
  reviewsBodyEn: "Review (English)",
  reviewsBodyMy: "Review (Myanmar)",
  auditEmpty: "No admin mutations logged yet.",
  loading: "Loading…",
  edit: "Edit",
  remove: "Remove",
  delete: "Delete",
  cancelEdit: "Cancel edit",
  publish: "Publish",
  unpublish: "Unpublish",
  inquiriesEmpty: "No inquiries match this view.",
  inquiryColGuest: "Guest",
  inquiryColStayTour: "Stay / tour",
  inquiryColDates: "Dates",
  inquiryColGuests: "Guests",
  inquiryColStatus: "Status",
  inquiryColActivity: "Activity",
  plansEmpty: "No AI trip plans yet.",
  plansColSummary: "Summary",
  plansColSource: "Source",
  plansColDays: "Days",
  plansColEstimate: "Estimate",
  plansColCreated: "Created",
  guestsTitle: "Guests",
  guestsHint: "An Points balances and manual adjustments",
  guestColGuest: "Guest",
  guestColPoints: "Points",
  guestColAdjust: "Adjust",
  guestColInquiries: "Inquiries",
  guestsEmpty: "No guest accounts yet",
  redemptionsTitle: "Redemptions",
  redemptionsHint: "Approve or reject point discounts",
  redemptionColRequest: "Request",
  redemptionColStatus: "Status",
  redemptionColAction: "Action",
  redemptionsEmpty: "No redemptions",
  catalogListEmpty: "None loaded.",
  calendarBlocksEmpty: "No manual blocks yet.",
  selectAllRowsAria: "Select all rows",
  calendarDayAria: "Calendar day detail",
  auditColWhen: "When",
  auditColWho: "Who",
  auditColAction: "Action",
  auditColEntity: "Entity",
  auditColDetail: "Detail",
  tourDepartureDateLabel: "Departure date",
  tourDepartureCapacityLabel: "Seat capacity",
  tourDepartureManualBookedLabel: "Manual booked (optional)",
  tourDepartureNotesLabel: "Notes",
  tourDepartureColDate: "Date",
  tourDepartureColCapacity: "Capacity",
  tourDepartureColBooked: "Booked",
  tourDepartureColLeft: "Left",
  tourDepartureColNotes: "Notes",
  tourDepartureManualBadge: "manual",
  tourDepartureInqBadge: (n: number) => `${n} inq.`,
  tourDepartureDeleteConfirm: (date: string) => `Remove departure ${date}?`,
  tourDeparturesLoadFailed: "Could not load departures",
  tourDeparturesSaveFailed: "Save failed",
  tourDeparturesDeleteFailed: "Delete failed",
  reviewsStayLabel: "Stay",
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