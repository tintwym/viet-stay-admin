import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { AdminAnalytics, AdminBooking, GuestProfile } from "@/lib/api";
import type { TripPlanRow } from "@/lib/trip-plan-types";
import { planSummaryEn } from "@/lib/trip-plan-types";
import { nightsBetween, statusOf } from "@/lib/format";

function stamp() {
  return new Date().toISOString().slice(0, 10);
}

function periodLabel(from: string, to: string) {
  const fromDay = from.slice(0, 10);
  const toDay = to.slice(0, 10);
  return `${fromDay} → ${toDay}`;
}

function downloadBlob(filename: string, doc: jsPDF) {
  doc.save(filename);
}

function addHeader(doc: jsPDF, title: string, subtitle: string) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(20, 83, 64);
  doc.text("An Việt", 14, 18);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(55, 65, 60);
  doc.text(title, 14, 26);
  doc.setFontSize(9);
  doc.setTextColor(100, 110, 105);
  doc.text(subtitle, 14, 32);
}

export function downloadSummaryPdf(analytics: AdminAnalytics, labels: Record<string, string>) {
  const doc = new jsPDF();
  addHeader(
    doc,
    "Period summary report",
    `Range ${periodLabel(analytics.from, analytics.to)} · Generated ${stamp()}`,
  );

  autoTable(doc, {
    startY: 38,
    head: [["Metric", "Value"]],
    body: [
      ["Inquiries", String(analytics.inquiries)],
      ["New", String(analytics.statusNew)],
      ["Replied", String(analytics.statusReplied)],
      ["Confirmed", String(analytics.statusConfirmed)],
      ["Closed", String(analytics.statusClosed)],
      ["Reply rate", `${analytics.repliedRate}%`],
      ["Confirm rate", `${analytics.confirmRate}%`],
      ["Avg nights", String(analytics.avgNights)],
      ["Deposits paid", `${analytics.depositsPaidCount} ($${analytics.depositsPaidUsd})`],
      ["Trip plans", String(analytics.tripPlans)],
      ["AI plans", String(analytics.tripPlansAi)],
      ["Sample plans", String(analytics.tripPlansSample)],
      ["Guests total", String(analytics.guestsTotal)],
      ["New guests", String(analytics.guestsNew)],
      [
        "Interest mix",
        `tour ${analytics.interestMix.tour} · stay ${analytics.interestMix.homestay} · both ${analytics.interestMix.both} · package ${analytics.interestMix.package}`,
      ],
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [20, 83, 64] },
  });

  const topRows = analytics.topSelections.map((item) => [
    labels[item.key] ?? item.key,
    String(item.count),
  ]);
  if (topRows.length > 0) {
    autoTable(doc, {
      startY: (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable
        ? (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10
        : 120,
      head: [["Top selection", "Count"]],
      body: topRows,
      styles: { fontSize: 9 },
      headStyles: { fillColor: [20, 83, 64] },
    });
  }

  downloadBlob(`anviet-summary-${stamp()}.pdf`, doc);
}

export function downloadInquiriesPdf(rows: AdminBooking[], labels: Record<string, string>) {
  const doc = new jsPDF({ orientation: "landscape" });
  addHeader(doc, "Inquiries report", `${rows.length} rows · Generated ${stamp()}`);
  autoTable(doc, {
    startY: 38,
    head: [["Guest", "Stay / tour", "Dates", "Guests", "Status", "Deposit", "Created"]],
    body: rows.map((item) => [
      `${item.name}\n${item.email}`,
      item.selection ? (labels[item.selection] ?? item.selection) : item.interest,
      `${item.checkIn} → ${item.checkOut} (${nightsBetween(item.checkIn, item.checkOut)}n)`,
      String(item.guests),
      statusOf(item),
      item.depositStatus ?? "none",
      item.createdAt.slice(0, 10),
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [20, 83, 64] },
  });
  downloadBlob(`anviet-inquiries-${stamp()}.pdf`, doc);
}

export function downloadPlansPdf(rows: TripPlanRow[]) {
  const doc = new jsPDF({ orientation: "landscape" });
  addHeader(doc, "Trip plans report", `${rows.length} rows · Generated ${stamp()}`);
  autoTable(doc, {
    startY: 38,
    head: [["Summary", "Source", "Days", "Estimate", "Created"]],
    body: rows.map((plan) => [
      planSummaryEn(plan),
      plan.source ?? "",
      String(plan.days?.length ?? 0),
      plan.estimatedUsd != null ? `$${plan.estimatedUsd}` : "",
      (plan.createdAt ?? "").slice(0, 10),
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [20, 83, 64] },
  });
  downloadBlob(`anviet-plans-${stamp()}.pdf`, doc);
}

export function downloadGuestsPdf(rows: GuestProfile[]) {
  const doc = new jsPDF();
  addHeader(doc, "Guests report", `${rows.length} rows · Generated ${stamp()}`);
  autoTable(doc, {
    startY: 38,
    head: [["Name", "Email", "Points", "Verified", "Joined"]],
    body: rows.map((guest) => [
      guest.name,
      guest.email,
      String(guest.pointsBalance),
      guest.emailVerified ? "yes" : "no",
      guest.createdAt.slice(0, 10),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [20, 83, 64] },
  });
  downloadBlob(`anviet-guests-${stamp()}.pdf`, doc);
}
