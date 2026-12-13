"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import {
  fetchAdminExpenses,
  fetchAdminGuides,
  fetchAdminRooms,
  fetchAdminSupportTickets,
} from "@/lib/api";
import {
  downloadCsv,
  expensesToCsv,
  guidesToCsv,
  roomsToCsv,
  ticketsToCsv,
} from "@/lib/csv-export";
type ExportKey = "expenses" | "rooms" | "guides" | "tickets";

function todayStamp() {
  return new Date().toISOString().slice(0, 10);
}

export function ReportsExportsPanel() {
  const [busy, setBusy] = useState<ExportKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function exportKind(kind: ExportKey) {
    setBusy(kind);
    setError(null);
    const day = todayStamp();
    try {
      switch (kind) {
        case "expenses": {
          const rows = await fetchAdminExpenses();
          downloadCsv(`anviet-expenses-${day}.csv`, expensesToCsv(rows));
          break;
        }
        case "rooms": {
          const rows = await fetchAdminRooms();
          downloadCsv(`anviet-rooms-${day}.csv`, roomsToCsv(rows));
          break;
        }
        case "guides": {
          const rows = await fetchAdminGuides();
          downloadCsv(`anviet-guides-${day}.csv`, guidesToCsv(rows));
          break;
        }
        case "tickets": {
          const rows = await fetchAdminSupportTickets();
          downloadCsv(`anviet-support-tickets-${day}.csv`, ticketsToCsv(rows));
          break;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setBusy(null);
    }
  }

  const buttons: { key: ExportKey; label: string }[] = [
    { key: "expenses", label: "Finance expenses" },
    { key: "rooms", label: "Stay rooms" },
    { key: "guides", label: "Tour guides" },
    { key: "tickets", label: "Support tickets" },
  ];

  return (
    <section className="admin-panel p-5">
      <div className="min-w-0">
        <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
          Data exports
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-soft)]">
          Download live records from the API as CSV (all rows, not date-filtered).
        </p>
      </div>

      {error ? (
        <p className="admin-error-banner mt-3" role="alert">
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {buttons.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            className="admin-btn admin-btn-ghost inline-flex items-center gap-2"
            disabled={busy !== null}
            onClick={() => void exportKind(key)}
          >
            {busy === key ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Download className="h-4 w-4" aria-hidden />
            )}
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}