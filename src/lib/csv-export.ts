import type {
  AdminAnalytics,
  AdminBooking,
  FinanceExpense,
  GuestProfile,
  StayRoom,
  SupportTicket,
  TourGuide,
} from "@/lib/api";
import type { TripPlanRow } from "@/lib/trip-plan-types";
import { planSummaryEn } from "@/lib/trip-plan-types";
import { nightsBetween, statusOf } from "@/lib/format";

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function csvLines(header: string[], rows: (string | number | null | undefined)[][]) {
  const lines = [header.join(",")];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(","));
  }
  return lines.join("\n");
}

export function inquiriesToCsv(rows: AdminBooking[], labels: Record<string, string>) {
  const header = [
    "id",
    "name",
    "email",
    "phone",
    "status",
    "interest",
    "selection",
    "stay_label",
    "check_in",
    "check_out",
    "nights",
    "guests",
    "created_at",
    "updated_at",
    "replied_at",
    "reply_channel",
    "deposit_status",
    "deposit_amount_usd",
    "confirmation_number",
    "user_id",
    "points_awarded",
    "discount_usd",
    "message",
  ];
  return csvLines(
    header,
    rows.map((item) => {
      const selectionLabel = item.selection
        ? (labels[item.selection] ?? item.selection)
        : item.interest;
      return [
        item.id,
        item.name,
        item.email,
        item.phone ?? "",
        statusOf(item),
        item.interest,
        item.selection ?? "",
        selectionLabel,
        item.checkIn,
        item.checkOut,
        nightsBetween(item.checkIn, item.checkOut),
        item.guests,
        item.createdAt,
        item.updatedAt ?? "",
        item.repliedAt ?? "",
        item.replyChannel ?? "",
        item.depositStatus ?? "none",
        item.depositAmountUsd ?? "",
        item.confirmationNumber ?? "",
        item.userId ?? "",
        item.pointsAwarded ?? "",
        item.discountUsd ?? "",
        item.message ?? "",
      ];
    }),
  );
}

export function plansToCsv(rows: TripPlanRow[]) {
  const header = [
    "id",
    "summary",
    "source",
    "days",
    "estimated_usd",
    "check_in",
    "check_out",
    "guests",
    "interests",
    "user_id",
    "created_at",
    "notes",
  ];
  return csvLines(
    header,
    rows.map((plan) => [
      plan.id ?? "",
      planSummaryEn(plan),
      plan.source ?? "",
      plan.days?.length ?? 0,
      plan.estimatedUsd ?? "",
      plan.checkIn ?? "",
      plan.checkOut ?? "",
      plan.guests ?? "",
      (plan.interests ?? []).join("|"),
      plan.userId ?? "",
      plan.createdAt ?? "",
      plan.notes ?? "",
    ]),
  );
}

export function guestsToCsv(rows: GuestProfile[]) {
  const header = [
    "id",
    "name",
    "email",
    "phone",
    "email_verified",
    "points_balance",
    "created_at",
  ];
  return csvLines(
    header,
    rows.map((guest) => [
      guest.id,
      guest.name,
      guest.email,
      guest.phone ?? "",
      guest.emailVerified ? "yes" : "no",
      guest.pointsBalance,
      guest.createdAt,
    ]),
  );
}

export function expensesToCsv(rows: FinanceExpense[]) {
  const header = [
    "id",
    "category",
    "amount_usd",
    "description",
    "incurred_on",
    "status",
    "notes",
    "created_at",
    "updated_at",
  ];
  return csvLines(
    header,
    rows.map((item) => [
      item.id,
      item.category,
      item.amountUsd,
      item.description,
      item.incurredOn,
      item.status,
      item.notes ?? "",
      item.createdAt,
      item.updatedAt,
    ]),
  );
}

export function roomsToCsv(rows: StayRoom[]) {
  const header = [
    "id",
    "stay_slug",
    "name",
    "room_type",
    "capacity_adults",
    "capacity_children",
    "facilities",
    "price_usd",
    "inventory_count",
    "status",
    "notes",
    "image_url",
    "created_at",
    "updated_at",
  ];
  return csvLines(
    header,
    rows.map((item) => [
      item.id,
      item.staySlug,
      item.name,
      item.roomType,
      item.capacityAdults,
      item.capacityChildren,
      (item.facilities ?? []).join("|"),
      item.priceUsd,
      item.inventoryCount,
      item.status,
      item.notes ?? "",
      item.imageUrl ?? "",
      item.createdAt,
      item.updatedAt,
    ]),
  );
}

export function guidesToCsv(rows: TourGuide[]) {
  const header = [
    "id",
    "name",
    "email",
    "phone",
    "languages",
    "specialization",
    "experience_years",
    "daily_fee_usd",
    "status",
    "notes",
    "created_at",
    "updated_at",
  ];
  return csvLines(
    header,
    rows.map((item) => [
      item.id,
      item.name,
      item.email ?? "",
      item.phone ?? "",
      (item.languages ?? []).join("|"),
      item.specialization ?? "",
      item.experienceYears ?? "",
      item.dailyFeeUsd ?? "",
      item.status,
      item.notes ?? "",
      item.createdAt,
      item.updatedAt,
    ]),
  );
}

export function ticketsToCsv(rows: SupportTicket[]) {
  const header = [
    "id",
    "subject",
    "guest_name",
    "guest_email",
    "booking_id",
    "category",
    "priority",
    "status",
    "body",
    "admin_notes",
    "created_at",
    "updated_at",
  ];
  return csvLines(
    header,
    rows.map((item) => [
      item.id,
      item.subject,
      item.guestName ?? "",
      item.guestEmail ?? "",
      item.bookingId ?? "",
      item.category,
      item.priority,
      item.status,
      item.body,
      item.adminNotes ?? "",
      item.createdAt,
      item.updatedAt,
    ]),
  );
}

export function summaryToCsv(analytics: AdminAnalytics, labels: Record<string, string>) {
  const mix = analytics.interestMix;
  const rows: (string | number | null | undefined)[][] = [
    ["from", analytics.from],
    ["to", analytics.to],
    ["inquiries", analytics.inquiries],
    ["status_new", analytics.statusNew],
    ["status_replied", analytics.statusReplied],
    ["status_confirmed", analytics.statusConfirmed],
    ["status_closed", analytics.statusClosed],
    ["replied_rate_pct", analytics.repliedRate],
    ["confirm_rate_pct", analytics.confirmRate],
    ["avg_nights", analytics.avgNights],
    ["deposits_paid_count", analytics.depositsPaidCount],
    ["deposits_paid_usd", analytics.depositsPaidUsd],
    ["trip_plans", analytics.tripPlans],
    ["trip_plans_ai", analytics.tripPlansAi],
    ["trip_plans_sample", analytics.tripPlansSample],
    ["guests_total", analytics.guestsTotal],
    ["guests_new", analytics.guestsNew],
    ["interest_tour", mix.tour],
    ["interest_homestay", mix.homestay],
    ["interest_both", mix.both],
    ["interest_package", mix.package],
  ];
  for (const item of analytics.topSelections) {
    rows.push([`top_selection:${labels[item.key] ?? item.key}`, item.count]);
  }
  for (const day of analytics.dailyVolume) {
    rows.push([`day:${day.date}:inquiries`, day.inquiries]);
    rows.push([`day:${day.date}:plans`, day.plans]);
  }
  return csvLines(["metric", "value"], rows);
}

export function downloadCsv(filename: string, content: string) {
  // UTF-8 BOM so Excel opens Myanmar/Vietnamese correctly (AI Studio export pattern).
  const withBom = content.startsWith("\uFEFF") ? content : `\uFEFF${content}`;
  const blob = new Blob([withBom], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
