"use client";

import type { ReactNode } from "react";
import { Download, FileText, Plus, Search } from "lucide-react";

/**
 * Shared module chrome inspired by the AI Studio admin prototype:
 * title + hint, optional search, CSV/PDF exports, primary CTA.
 */
export function ModuleHeader({
  title,
  description,
  searchQuery,
  onSearchChange,
  searchPlaceholder = "Search…",
  onExportCsv,
  onExportPdf,
  primaryActionLabel,
  onPrimaryAction,
  primaryDisabled,
  trailing,
}: {
  title: string;
  description?: string;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  onExportCsv?: () => void;
  onExportPdf?: () => void;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  primaryDisabled?: boolean;
  trailing?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
          {title}
        </h2>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm text-[var(--ink-soft)]">{description}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {onSearchChange ? (
          <label className="relative min-w-[12rem] flex-1 sm:max-w-xs">
            <span className="sr-only">{searchPlaceholder}</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[var(--ink-soft)]"
              aria-hidden
            />
            <input
              type="search"
              value={searchQuery ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="admin-input w-full py-2 pl-9 pr-3 text-sm"
            />
          </label>
        ) : null}
        {onExportCsv ? (
          <button type="button" className="admin-btn admin-btn-ghost" onClick={onExportCsv}>
            <Download className="size-3.5" aria-hidden />
            CSV
          </button>
        ) : null}
        {onExportPdf ? (
          <button type="button" className="admin-btn admin-btn-ghost" onClick={onExportPdf}>
            <FileText className="size-3.5" aria-hidden />
            PDF
          </button>
        ) : null}
        {onPrimaryAction && primaryActionLabel ? (
          <button
            type="button"
            className="admin-btn admin-btn-primary"
            onClick={onPrimaryAction}
            disabled={primaryDisabled}
          >
            <Plus className="size-3.5" aria-hidden />
            {primaryActionLabel}
          </button>
        ) : null}
        {trailing}
      </div>
    </div>
  );
}
