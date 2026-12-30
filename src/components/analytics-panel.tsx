"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import {
  fetchAdminAnalytics,
  type AdminAnalytics,
  type AdminBooking,
  type GuestProfile,
} from "@/lib/api";
import {
  downloadCsv,
  guestsToCsv,
  inquiriesToCsv,
  plansToCsv,
  summaryToCsv,
} from "@/lib/csv-export";
import {
  downloadGuestsPdf,
  downloadInquiriesPdf,
  downloadPlansPdf,
  downloadSummaryPdf,
} from "@/lib/pdf-export";
import type { TripPlanRow } from "@/lib/trip-plan-types";
import { adminCopy } from "@/lib/ui-copy";
import { FunnelBars, HorizontalBars, LineDualChart } from "@/components/admin-charts";
import { KpiGrid } from "@/components/kpi-grid";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type RangePreset = "7" | "30" | "90" | "custom";
type ReportType = "inquiries" | "plans" | "guests" | "summary";

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

/** Inclusive calendar end → exclusive API bound (next UTC day). */
function toExclusiveIso(inclusiveTo: string) {
  const d = new Date(`${inclusiveTo}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return isoDate(d);
}

function rangeForPreset(preset: RangePreset): { from: string; toInclusive: string } {
  const end = new Date();
  const from = new Date(end);
  const days = preset === "7" ? 7 : preset === "90" ? 90 : 30;
  from.setUTCDate(from.getUTCDate() - days);
  return { from: isoDate(from), toInclusive: isoDate(end) };
}

const REPORT_TYPE_ITEMS = [
  { value: "summary", label: adminCopy.reportsTypeSummary },
  { value: "inquiries", label: adminCopy.reportsTypeInquiries },
  { value: "plans", label: adminCopy.reportsTypePlans },
  { value: "guests", label: adminCopy.reportsTypeGuests },
];

export function AnalyticsPanel({
  bookings,
  plans,
  guests,
  labels,
}: {
  bookings: AdminBooking[];
  plans: TripPlanRow[];
  guests: GuestProfile[];
  labels: Record<string, string>;
}) {
  const initial = rangeForPreset("30");
  const [preset, setPreset] = useState<RangePreset>("30");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.toInclusive);
  const [appliedFrom, setAppliedFrom] = useState(initial.from);
  const [appliedToInclusive, setAppliedToInclusive] = useState(initial.toInclusive);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportType, setReportType] = useState<ReportType>("summary");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs form state with its inputs
    setLoading(true);
    setError(null);
    void fetchAdminAnalytics(appliedFrom, toExclusiveIso(appliedToInclusive))
      .then((data) => {
        if (!cancelled) setAnalytics(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setAnalytics(null);
          setError(err instanceof Error ? err.message : adminCopy.analyticsFailed);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appliedFrom, appliedToInclusive]);

  function applyPreset(next: RangePreset) {
    setPreset(next);
    if (next === "custom") return;
    const range = rangeForPreset(next);
    setFrom(range.from);
    setTo(range.toInclusive);
    setAppliedFrom(range.from);
    setAppliedToInclusive(range.toInclusive);
  }

  function applyCustom() {
    setPreset("custom");
    setAppliedFrom(from);
    setAppliedToInclusive(to);
  }

  const kpiItems = useMemo(() => {
    if (!analytics) return [];
    return [
      {
        id: "inquiries",
        label: adminCopy.analyticsKpiInquiries,
        value: analytics.inquiries,
        hint: adminCopy.analyticsKpiInquiriesHint,
      },
      {
        id: "confirmed",
        label: adminCopy.analyticsKpiConfirmed,
        value: analytics.statusConfirmed,
        hint: adminCopy.analyticsKpiConfirmedHint,
      },
      {
        id: "reply",
        label: adminCopy.analyticsKpiReplyRate,
        value: analytics.repliedRate,
        hint: adminCopy.analyticsKpiReplyRateHint,
      },
      {
        id: "deposits",
        label: adminCopy.analyticsKpiDeposits,
        value: analytics.depositsPaidCount,
        hint: adminCopy.analyticsKpiDepositsHint(analytics.depositsPaidUsd),
      },
    ];
  }, [analytics]);

  const funnelSteps = analytics
    ? [
        {
          key: "inquiries",
          label: adminCopy.funnelInquiries,
          value: analytics.inquiries,
          hint: "100%",
        },
        {
          key: "replied",
          label: adminCopy.funnelReplied,
          value: analytics.reachedReplied ?? analytics.statusReplied + analytics.statusConfirmed + analytics.statusClosed,
          hint: adminCopy.funnelConversion(analytics.repliedRate),
        },
        {
          key: "confirmed",
          label: adminCopy.funnelConfirmed,
          value: analytics.reachedConfirmed ?? analytics.statusConfirmed + analytics.statusClosed,
          hint: adminCopy.funnelConversion(analytics.confirmRate),
        },
        {
          key: "closed",
          label: adminCopy.funnelClosed,
          value: analytics.statusClosed,
          hint: adminCopy.funnelConversion(
            analytics.inquiries > 0
              ? Math.round((analytics.statusClosed / analytics.inquiries) * 100)
              : 0,
          ),
        },
      ]
    : [];

  const interestBars = analytics
    ? [
        { label: "Tour", value: analytics.interestMix.tour, color: "var(--jade)" },
        {
          label: "Stay",
          value: analytics.interestMix.homestay,
          color: "color-mix(in oklab, var(--jade) 55%, var(--lagoon))",
        },
        {
          label: "Both",
          value: analytics.interestMix.both,
          color: "var(--lagoon)",
        },
        {
          label: "Package",
          value: analytics.interestMix.package,
          color: "var(--lantern)",
        },
      ]
    : [];

  function exportCsv() {
    setExporting(true);
    try {
      const day = new Date().toISOString().slice(0, 10);
      if (reportType === "inquiries") {
        downloadCsv(`anviet-inquiries-${day}.csv`, inquiriesToCsv(bookings, labels));
      } else if (reportType === "plans") {
        downloadCsv(`anviet-plans-${day}.csv`, plansToCsv(plans));
      } else if (reportType === "guests") {
        downloadCsv(`anviet-guests-${day}.csv`, guestsToCsv(guests));
      } else if (analytics) {
        downloadCsv(`anviet-summary-${day}.csv`, summaryToCsv(analytics, labels));
      }
    } finally {
      setExporting(false);
    }
  }

  function exportPdf() {
    setExporting(true);
    try {
      if (reportType === "inquiries") {
        downloadInquiriesPdf(bookings, labels);
      } else if (reportType === "plans") {
        downloadPlansPdf(plans);
      } else if (reportType === "guests") {
        downloadGuestsPdf(guests);
      } else if (analytics) {
        downloadSummaryPdf(analytics, labels);
      }
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="admin-rise admin-panel overflow-hidden">
        <div className="admin-panel-head">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
                {adminCopy.analyticsTitle}
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.analyticsHint}</p>
            </div>
            {analytics ? (
              <div className="flex flex-wrap gap-3 text-xs text-[var(--ink-soft)]">
                <span>{adminCopy.analyticsPlansMeta(analytics.tripPlansAi, analytics.tripPlansSample)}</span>
                <span>
                  {adminCopy.analyticsGuestsMeta(analytics.guestsNew, analytics.guestsTotal)}
                </span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2 border-b border-[var(--line)] px-5 py-3">
          {(
            [
              ["7", adminCopy.analyticsRange7],
              ["30", adminCopy.analyticsRange30],
              ["90", adminCopy.analyticsRange90],
              ["custom", adminCopy.analyticsRangeCustom],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className={`h-8 rounded-lg px-3 text-xs transition ${
                preset === key
                  ? "bg-[var(--jade)] text-white"
                  : "bg-white/70 text-[var(--ink-soft)] hover:bg-white hover:text-[var(--ink)]"
              }`}
            >
              {label}
            </button>
          ))}
          <div className="ml-auto flex flex-wrap items-end gap-2">
            <label className="text-xs text-[var(--ink-soft)]">
              {adminCopy.analyticsFrom}
              <input
                type="date"
                value={from}
                onChange={(e) => {
                  setPreset("custom");
                  setFrom(e.target.value);
                }}
                className="mt-1 block h-8 rounded-lg border border-[var(--line)] bg-white px-2 text-sm text-[var(--ink)]"
              />
            </label>
            <label className="text-xs text-[var(--ink-soft)]">
              {adminCopy.analyticsTo}
              <input
                type="date"
                value={to}
                onChange={(e) => {
                  setPreset("custom");
                  setTo(e.target.value);
                }}
                className="mt-1 block h-8 rounded-lg border border-[var(--line)] bg-white px-2 text-sm text-[var(--ink)]"
              />
            </label>
            <button
              type="button"
              onClick={applyCustom}
              className="admin-btn admin-btn-ghost h-8 px-3 text-xs"
            >
              {adminCopy.analyticsApply}
            </button>
          </div>
        </div>

        <div className="p-5">
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-[var(--ink-soft)]">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {adminCopy.analyticsLoading}
            </p>
          ) : error ? (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          ) : analytics ? (
            <div className="space-y-5">
              <KpiGrid items={kpiItems} />

              <div className="rounded-xl border border-[var(--line)] bg-white/80 p-4">
                <h3 className="font-[family-name:var(--font-display),serif] text-lg text-[var(--jade-deep)]">
                  {adminCopy.analyticsVolumeTitle}
                </h3>
                <p className="mt-1 text-xs text-[var(--ink-soft)]">
                  {adminCopy.analyticsVolumeHint}
                </p>
                <div className="mt-4">
                  <LineDualChart
                    labels={analytics.dailyVolume.map((d) => d.date)}
                    series={[
                      {
                        key: "inquiries",
                        label: "Inquiries",
                        color: "var(--jade)",
                        values: analytics.dailyVolume.map((d) => d.inquiries),
                      },
                      {
                        key: "plans",
                        label: "Plans",
                        color: "var(--lantern)",
                        values: analytics.dailyVolume.map((d) => d.plans),
                      },
                    ]}
                  />
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-[var(--line)] bg-white/80 p-4">
                  <h3 className="font-[family-name:var(--font-display),serif] text-lg text-[var(--jade-deep)]">
                    {adminCopy.analyticsFunnelTitle}
                  </h3>
                  <p className="mt-1 text-xs text-[var(--ink-soft)]">
                    {adminCopy.funnelAvgNights(analytics.avgNights)}
                  </p>
                  <div className="mt-4">
                    <FunnelBars steps={funnelSteps} />
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--line)] bg-white/80 p-4">
                  <h3 className="font-[family-name:var(--font-display),serif] text-lg text-[var(--jade-deep)]">
                    {adminCopy.analyticsInterestTitle}
                  </h3>
                  <div className="mt-4">
                    <HorizontalBars items={interestBars} />
                  </div>
                </div>
              </div>

              {analytics.topSelections.length > 0 ? (
                <div className="rounded-xl border border-[var(--line)] bg-white/80 p-4">
                  <h3 className="font-[family-name:var(--font-display),serif] text-lg text-[var(--jade-deep)]">
                    {adminCopy.analyticsTopTitle}
                  </h3>
                  <div className="mt-4">
                    <HorizontalBars
                      items={analytics.topSelections.map((item) => ({
                        label: labels[item.key] ?? item.key,
                        value: item.count,
                      }))}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      <section className="admin-rise-delay admin-panel overflow-hidden">
        <div className="admin-panel-head">
          <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
            {adminCopy.reportsTitle}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{adminCopy.reportsHint}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3 p-5">
          <div className="flex min-w-[12rem] flex-col gap-1 text-xs text-[var(--ink-soft)]">
            {adminCopy.reportsTypeLabel}
            <Select
              items={REPORT_TYPE_ITEMS}
              value={reportType}
              onValueChange={(value) => {
                if (value == null) return;
                setReportType(value as ReportType);
              }}
            >
              <SelectTrigger size="sm" aria-label="Report type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REPORT_TYPE_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <button
            type="button"
            disabled={exporting || (reportType === "summary" && !analytics)}
            onClick={exportCsv}
            className="admin-btn admin-btn-ghost inline-flex h-9 items-center gap-2 px-3 text-xs"
          >
            <Download className="size-3.5" aria-hidden />
            {adminCopy.exportCsv}
          </button>
          <button
            type="button"
            disabled={exporting || (reportType === "summary" && !analytics)}
            onClick={exportPdf}
            className="admin-btn admin-btn-primary inline-flex h-9 items-center gap-2 px-3 text-xs"
          >
            <FileText className="size-3.5" aria-hidden />
            {adminCopy.exportPdf}
          </button>
          <p className="basis-full text-xs text-[var(--ink-soft)]">
            {reportType === "summary"
              ? adminCopy.reportsExportNoteSummary
              : adminCopy.reportsExportNoteLists}
          </p>
        </div>
      </section>
    </div>
  );
}
