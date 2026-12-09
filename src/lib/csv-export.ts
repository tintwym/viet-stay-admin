import type { AdminBooking } from "@/lib/api";
import { nightsBetween, statusOf } from "@/lib/format";

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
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
    "message",
  ];
  const lines = [header.join(",")];
  for (const item of rows) {
    const selectionLabel = item.selection
      ? (labels[item.selection] ?? item.selection)
      : item.interest;
    lines.push(
      [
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
        item.message ?? "",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}

export function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}