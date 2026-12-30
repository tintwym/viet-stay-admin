import React, { useEffect } from 'react';
import {
  Building2,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Search,
  X,
} from 'lucide-react';

export function StatusText({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  let colorClass = 'text-slate-600 dark:text-slate-300';

  if (
    [
      'active',
      'approved',
      'available',
      'confirmed',
      'completed',
      'paid',
      'published',
      'ongoing',
      'ready',
      'resolved',
      'verified',
      'processed',
      'matched',
      'recorded',
    ].includes(normalized)
  ) {
    colorClass = 'text-emerald-700 dark:text-emerald-400';
  } else if (
    [
      'pending',
      'partial',
      'processing',
      'pending approval',
      'pending verification',
      'pending request',
      'changes requested',
      'in progress',
      'scheduled',
      'assigned',
      'full',
      'on tour',
      'in transit',
      'flagged',
      'open',
      'upcoming',
      'high',
    ].includes(normalized)
  ) {
    colorClass = 'text-amber-700 dark:text-amber-400';
  } else if (
    [
      'cancelled',
      'rejected',
      'reported',
      'suspended',
      'refunded',
      'failed',
      'discrepancy',
      'maintenance',
      'under maintenance',
      'expired',
      'disabled',
      'hidden',
      'urgent',
      'inactive',
      'deactivated',
      'unavailable',
      'archived',
    ].includes(normalized)
  ) {
    colorClass = 'text-rose-700 dark:text-rose-400';
  } else if (normalized === 'escalated') {
    colorClass = 'text-rose-700 dark:text-rose-400';
  } else if (normalized === 'medium') {
    colorClass = 'text-teal-700 dark:text-teal-400';
  } else if (normalized === 'draft' || normalized === 'low' || normalized === 'normal') {
    colorClass = 'text-slate-600 dark:text-slate-400';
  }

  return <span className={`font-medium whitespace-nowrap ${colorClass}`}>{status}</span>;
}

interface ModuleHeaderProps {
  title: string;
  description: string;
  searchQuery?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  onExportExcel?: () => void;
  onExportCsv?: () => void;
  onExportPdf?: () => void;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  primaryActionDisabled?: boolean;
  extraFilters?: React.ReactNode;
}

export function ModuleHeader({
  title,
  description,
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Search records...',
  onExportExcel,
  onExportCsv,
  onExportPdf,
  primaryActionLabel,
  onPrimaryAction,
  primaryActionDisabled,
  extraFilters,
}: ModuleHeaderProps) {
  const hasMultipleExports = Boolean(onExportExcel || onExportPdf);

  return (
    <div className="space-y-4 pb-6 border-b border-slate-200 dark:border-slate-800">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onExportExcel && (
            <button
              type="button"
              onClick={onExportExcel}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Export Excel</span>
            </button>
          )}
          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          )}
          {onExportPdf && (
            <button
              type="button"
              onClick={onExportPdf}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className={`w-4 h-4 ${hasMultipleExports ? 'text-rose-700 dark:text-rose-400' : ''}`} />
              <span>Export PDF</span>
            </button>
          )}
          {primaryActionLabel && onPrimaryAction && (
            <button
              type="button"
              disabled={primaryActionDisabled}
              onClick={onPrimaryAction}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{primaryActionLabel}</span>
            </button>
          )}
        </div>
      </div>

      {(onSearchChange || extraFilters) && (
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {onSearchChange && (
            <div className="relative w-full md:max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery ?? ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
          )}
          {extraFilters && <div className="flex flex-wrap items-center gap-2">{extraFilters}</div>}
        </div>
      )}
    </div>
  );
}

export function FilterTabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (val: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {opt.label}
            {opt.count !== undefined && (
              <span className="ml-1.5 font-mono text-slate-400 tabular-nums">{opt.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.ws-overlay [role="dialog"]:not([aria-hidden="true"])')) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidthClass} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-[90vh] flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function MediaThumb({
  src,
  alt,
  className = 'w-14 h-11',
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [errored, setErrored] = React.useState('');

  if (!src || errored === src) {
    return (
      <div
        className={`${className} rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 shrink-0`}
        aria-label={alt}
      >
        <Building2 className="w-4 h-4" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setErrored(src)}
      className={`${className} rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0`}
    />
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="py-12 px-6 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}

export const inputClass =
  'w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700';

export const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5';
