import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Dropdown } from '@/components/ui/dropdown';
import {
  Check,
  Database,
  Download,
  ExternalLink,
  LogOut,
  Minus,
  Play,
  Plug,
  Plus,
  RotateCcw,
  Shield,
  Upload,
  Wrench,
} from 'lucide-react';
import { ROOM_TYPES, STAY_CATEGORIES, TRIP_CATEGORIES } from '@/components/ws/catalog';
import { METHODS } from '@/components/ws/shared';
import { getGuestSiteUrl } from '@/lib/api';
import { MANUAL_PAYMENTS } from '@/lib/payment-methods';
import { label as humanize } from '@/lib/ws/core';
import { useAdminStore } from '../../context/AdminStoreContext';
import { METHOD, PERM_MODULES, ROLE } from '../../data/map';
import type {
  AdminPermissionKey,
  AdminRole,
  AdminUserAccount,
  AuditLogEntry,
  CatalogCategoryItem,
  DestinationItem,
  SystemEmailTemplate,
  SystemSettings,
  WebsiteBanner,
  WebsitePageContent,
} from '../../types/admin';
import {
  dayFromNow,
  exportToCsv,
  exportToExcel,
  exportToPdf,
  formatDateTime,
  formatShortDate,
  numOr,
  shortId,
} from '../../utils/csv';
import {
  EmptyState,
  FilterTabs,
  inputClass,
  labelClass,
  Modal,
  ModuleHeader,
  StatusText,
} from '../ui/SharedUI';

type SystemSettingsTab =
  | 'general'
  | 'users'
  | 'catalog'
  | 'commerce'
  | 'comms'
  | 'security';

const TAB_ITEMS: { id: SystemSettingsTab; label: string }[] = [
  { id: 'general', label: 'General & Localization' },
  { id: 'users', label: 'Admin Users & Roles' },
  { id: 'catalog', label: 'Content, Destinations & Categories' },
  { id: 'commerce', label: 'Tax, Booking, Payment & Commission' },
  { id: 'comms', label: 'Notifications, Templates & Policies' },
  { id: 'security', label: 'Security, Logs, Backup & Integrations' },
];

/** Section ids used by older links into settings. */
const LEGACY_TABS: Record<string, SystemSettingsTab> = {
  languages: 'general', currency: 'general', maintenance: 'general',
  admins: 'users', roles: 'users',
  content: 'catalog', destinations: 'catalog', categories: 'catalog',
  booking: 'commerce', tax: 'commerce', payments: 'commerce', commission: 'commerce',
  notifications: 'comms', templates: 'comms', terms: 'comms', privacy: 'comms', cancellation: 'comms',
  logs: 'security', integrations: 'security', backup: 'security',
};

const ADMIN_ROLES: AdminRole[] = [
  'Super Admin',
  'Operations Manager',
  'Finance Officer',
  'Support Lead',
  'Viewer',
];

const MODULE_NAMES: Record<string, string> = {
  dashboard: 'Dashboard', customers: 'Customers', homestays: 'Homestays', rooms: 'Rooms', packages: 'Trip Packages',
  schedules: 'Trip Schedules', guides: 'Tour Guides', transport: 'Transportation', bookings: 'Bookings',
  finance: 'Payment & Finance', reviews: 'Reviews & Ratings', promotions: 'Promotions & Coupons', support: 'Customer Support',
  reports: 'Reports & Analytics', plans: 'AI Trip Plans', settings: 'System Settings',
};
const moduleName = (m: string) => MODULE_NAMES[m] ?? humanize(m);

const PERMISSION_LABELS: { key: AdminPermissionKey; label: string; hint: string }[] = [
  { key: 'write', label: 'Create & Edit Records', hint: PERM_MODULES.write.map(moduleName).join(', ') },
  { key: 'approve', label: 'Approvals & Moderation', hint: PERM_MODULES.approve.map(moduleName).join(', ') },
  { key: 'finance', label: 'Finance & Payouts', hint: 'Verify transfers, refunds, payouts, expenses' },
  { key: 'settings', label: 'System Governance', hint: 'Users, roles, tax rules, policies, backups' },
];

const PLACEMENTS: WebsiteBanner['placement'][] = ['Homepage Hero', 'Announcement Bar'];
const REGIONS: DestinationItem['region'][] = ['Northern Highlands', 'Central Heritage', 'Southern Coast', 'Mekong Delta'];
const SCOPES: CatalogCategoryItem['scope'][] = ['Homestay', 'Room', 'Trip Package'];
const BUILTIN_CATEGORIES: [CatalogCategoryItem['scope'], string[]][] = [
  ['Homestay', STAY_CATEGORIES.map(humanize)],
  ['Room', ROOM_TYPES.map(humanize)],
  ['Trip Package', TRIP_CATEGORIES],
];
const MAP_PROVIDERS: [string, string][] = [['osm', 'OpenStreetMap'], ['google', 'Google Maps']];
const PLACEHOLDERS: [string, string][] = [
  ['name', 'Guest name'],
  ['service', 'Homestay or trip'],
  ['start', 'Start date'],
  ['end', 'End date'],
  ['guests', 'Number of guests'],
  ['reference', 'Booking reference'],
  ['balance', 'Outstanding balance'],
  ['note', 'Note added when sending'],
];
const token = (k: string) => `{{${k}}}`;

const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
const isMediaUrl = (u?: string): u is string => !!u && /^(https?:\/\/|\/(?!\/))/.test(u);
const isSiteLink = (u: string) => /^(\/(?!\/)|https:\/\/)/.test(u);
const isEmail = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
// Prefixed ids (adm_<time>_<random>) only differ near the end.
const withCurrent = <V extends string>(options: V[], current: V): V[] =>
  current && !options.includes(current) ? [...options, current] : options;

const cardClass = 'p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl';
const panelClass = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden';
const h2Class = 'text-base font-semibold text-slate-900 dark:text-slate-50';
const hintClass = 'text-xs text-slate-500';
const fieldClass = `${inputClass} disabled:opacity-60 disabled:cursor-not-allowed read-only:bg-slate-50 dark:read-only:bg-slate-900`;
const selectClass = `${inputClass} disabled:opacity-60 disabled:cursor-not-allowed`;
const checkClass = 'rounded border-slate-300 text-teal-700 focus:ring-teal-700';
const checkLabelClass = 'inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer has-disabled:cursor-default';
const primaryClass = 'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer';
const secondaryClass = 'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';
const editLink = 'text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer';
const deleteLink = 'text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed cursor-pointer';
const mutedLink = 'text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer whitespace-nowrap';
const headRow = 'bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300';
const chipClass = 'px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300';

type KeysOf<V> = { [K in keyof SystemSettings]-?: NonNullable<SystemSettings[K]> extends V ? K : never }[keyof SystemSettings];
type TextKey = Exclude<KeysOf<string>, 'currency' | 'bookingConfirmationMode'>;
type NumKey = KeysOf<number>;
type BoolKey = KeysOf<boolean>;

// The store waits 700ms before saving; actions that depend on fresh settings wait for that.
let lastSettingsEdit = 0;
const markEdit = () => { lastSettingsEdit = Date.now(); };
const settleSettings = () => {
  const left = lastSettingsEdit + 900 - Date.now();
  return left > 0 ? new Promise<void>((r) => setTimeout(r, left)) : Promise.resolve();
};

function useSave() {
  const { updateSettings } = useAdminStore();
  return (patch: Partial<SystemSettings>) => {
    markEdit();
    updateSettings(patch);
  };
}

/**
 * Input bound to an auto-saved setting. Keeps what is being typed locally and
 * only saves valid values. Numbers are saved after a short pause or on blur.
 */
function AutoInput({
  id, value, onCommit, validate, disabled, rows, deferred, quiet, className, ...rest
}: {
  id?: string;
  value: string;
  onCommit: (v: string) => void;
  validate?: (v: string) => string;
  disabled?: boolean;
  rows?: number;
  deferred?: boolean;
  quiet?: boolean;
  className?: string;
  type?: string;
  min?: number;
  max?: number;
  step?: string;
  placeholder?: string;
  'aria-label'?: string;
}) {
  const { notify } = useAdminStore();
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const job = pending.current;
    pending.current = null;
    job?.();
  };
  useEffect(() => flush, []);

  const problem = draft !== null && validate ? validate(draft) : '';
  const error = quiet ? '' : problem;
  const change = (v: string) => {
    setDraft(v);
    if (timer.current) clearTimeout(timer.current);
    pending.current = null;
    if (validate?.(v)) return;
    if (deferred) {
      pending.current = () => onCommit(v);
      timer.current = setTimeout(flush, 800);
    } else onCommit(v);
  };
  const blur = () => {
    flush();
    if (problem) notify(`${problem}. The previous value was kept.`, 'error');
    setDraft(null);
  };
  const cls = `${className ?? fieldClass}${error ? ' border-rose-500!' : ''}`;

  return (
    <>
      {rows ? (
        <textarea
          id={id}
          rows={rows}
          readOnly={disabled}
          aria-label={rest['aria-label']}
          placeholder={rest.placeholder}
          value={draft ?? value}
          onChange={(e) => change(e.target.value)}
          onBlur={blur}
          className={cls}
        />
      ) : (
        <input
          id={id}
          {...rest}
          disabled={disabled}
          aria-invalid={!!error}
          value={draft ?? value}
          onChange={(e) => change(e.target.value)}
          onBlur={blur}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          className={cls}
        />
      )}
      {error && <p className="mt-1 text-xs text-rose-700 dark:text-rose-400">{error}</p>}
    </>
  );
}

function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}</label>
      {children(id)}
      {hint && <p className={`mt-1 ${hintClass}`}>{hint}</p>}
    </div>
  );
}

function TextSetting({ k, label, hint, rows, type, placeholder, required, email }: {
  k: TextKey; label: string; hint?: string; rows?: number; type?: string; placeholder?: string; required?: boolean; email?: boolean;
}) {
  const { state, ws } = useAdminStore();
  const save = useSave();
  const validate = required
    ? (v: string) => (v.trim() ? '' : `${label} is required`)
    : email ? (v: string) => (!v.trim() || isEmail(v.trim()) ? '' : 'Enter a valid email address') : undefined;
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <AutoInput
          id={id}
          rows={rows}
          type={type}
          placeholder={placeholder}
          disabled={!ws.owner}
          value={state.settings[k] ?? ''}
          validate={validate}
          deferred={email}
          quiet={email}
          onCommit={(v) => save({ [k]: email ? v.trim() : v })}
        />
      )}
    </Field>
  );
}

function checkNumber(v: string, min: number, max?: number, whole?: boolean) {
  const n = numOr(v, NaN);
  if (Number.isNaN(n)) return 'Enter a number';
  if (whole && !Number.isInteger(n)) return 'Enter a whole number';
  if (n < min || (max !== undefined && n > max)) return max !== undefined ? `Enter a value from ${min} to ${max}` : `Enter ${min} or more`;
  return '';
}

function NumSetting({ k, label, hint, min = 0, max, whole = true }: {
  k: NumKey; label: string; hint?: string; min?: number; max?: number; whole?: boolean;
}) {
  const { state, ws } = useAdminStore();
  const save = useSave();
  return (
    <Field label={label} hint={hint ?? (max !== undefined && whole ? `${min}–${max}` : undefined)}>
      {(id) => (
        <AutoInput
          id={id}
          type="number"
          min={min}
          max={max}
          step={whole ? '1' : 'any'}
          deferred
          disabled={!ws.owner}
          value={String(numOr(state.settings[k]))}
          validate={(v) => checkNumber(v, min, max, whole)}
          onCommit={(v) => save({ [k]: numOr(v) })}
        />
      )}
    </Field>
  );
}

function CheckSetting({ k, label, large }: { k: BoolKey; label: string; large?: boolean }) {
  const { state, ws } = useAdminStore();
  const save = useSave();
  return (
    <label className={large ? 'flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer has-disabled:cursor-default' : checkLabelClass}>
      <input
        type="checkbox"
        disabled={!ws.owner}
        checked={Boolean(state.settings[k])}
        onChange={(e) => save({ [k]: e.target.checked })}
        className={checkClass}
      />
      <span>{label}</span>
    </label>
  );
}

function Heading({ title, hint }: { title: string; hint?: React.ReactNode }) {
  return (
    <div>
      <h2 className={h2Class}>{title}</h2>
      {hint && <p className={hintClass}>{hint}</p>}
    </div>
  );
}

function FormActions({ onCancel, busy, label, readOnly }: { onCancel: () => void; busy: boolean; label: string; readOnly?: boolean }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button
        type="button"
        onClick={onCancel}
        className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
      >
        {readOnly ? 'Close' : 'Cancel'}
      </button>
      {!readOnly && (
        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2 text-xs font-medium rounded-lg bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-50 cursor-pointer"
        >
          {busy ? 'Saving…' : label}
        </button>
      )}
    </div>
  );
}

function EmptyRow({ cols, text }: { cols: number; text: string }) {
  return (
    <tr>
      <td colSpan={cols} className="py-8 px-4 text-center text-xs text-slate-500">{text}</td>
    </tr>
  );
}

const EMPTY_ADMIN = { fullName: '', email: '', role: 'Operations Manager' as AdminRole, department: '', password: '' };
const EMPTY_BANNER: Omit<WebsiteBanner, 'id'> = { title: '', subtitle: '', ctaLabel: '', targetUrl: '', imageUrl: '', placement: 'Homepage Hero', active: false };
const EMPTY_PAGE = { title: '', summary: '', body: '', published: false, imageUrl: '' };
const EMPTY_DEST: Omit<DestinationItem, 'id'> = { name: '', province: '', region: 'Central Heritage', highlights: '', featured: false, status: 'Active' };
const EMPTY_CAT: Omit<CatalogCategoryItem, 'id'> = { scope: 'Homestay', name: '', description: '', active: true };

const POLICIES: { title: string; key: TextKey; stamp: TextKey; note: string }[] = [
  { title: 'Terms & Conditions', key: 'termsContent', stamp: 'termsUpdatedAt', note: "Replaces the default text on the website's Terms page. Leave blank to keep the default." },
  { title: 'Privacy Policy', key: 'privacyContent', stamp: 'privacyUpdatedAt', note: "Replaces the default text on the website's Privacy page. Leave blank to keep the default." },
  { title: 'Cancellation Policy', key: 'cancellationPolicyContent', stamp: 'cancellationUpdatedAt', note: "Shown on the website's Terms page and on booking confirmations." },
];

const AUDIT_COLUMNS = [
  { key: 'id', label: 'Event ID', accessor: (a: AuditLogEntry) => a.id },
  { key: 'actorName', label: 'Admin', accessor: (a: AuditLogEntry) => a.actorName },
  { key: 'actorRole', label: 'Role', accessor: (a: AuditLogEntry) => a.actorRole },
  { key: 'module', label: 'Module', accessor: (a: AuditLogEntry) => a.module },
  { key: 'action', label: 'Action', accessor: (a: AuditLogEntry) => a.action },
  { key: 'timestamp', label: 'Timestamp', accessor: (a: AuditLogEntry) => a.timestamp },
];

export function SystemSettingsView() {
  const {
    ws,
    state,
    activeRole,
    adminName,
    signOut,
    upload,
    notify,
    updateSettings,
    addAdminUser,
    updateAdminUser,
    deleteAdminUser,
    addWebsiteBanner,
    updateWebsiteBanner,
    deleteWebsiteBanner,
    addWebsitePage,
    updateWebsitePage,
    deleteWebsitePage,
    addDestination,
    updateDestination,
    deleteDestination,
    addCatalogCategory,
    updateCatalogCategory,
    deleteCatalogCategory,
    updateEmailTemplate,
    deleteEmailTemplate,
    createBackupSnapshot,
    restoreBackupState,
    runAutomation,
  } = useAdminStore();
  const save = useSave();

  const canManageSettings = ws.owner;
  const settings = state.settings;
  const me = ws.m.s.me;
  const integrations = ws.m.s.integrations ?? {};
  const [activeTab, setActiveTab] = useState<SystemSettingsTab>(() => {
    const t = ws.nav.tab ?? '';
    return TAB_ITEMS.find((x) => x.id === t)?.id ?? LEGACY_TABS[t] ?? 'general';
  });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showModules, setShowModules] = useState(false);

  const [adminUserModalOpen, setAdminUserModalOpen] = useState(false);
  const [editingAdminUser, setEditingAdminUser] = useState<AdminUserAccount | null>(null);
  const [adminUserForm, setAdminUserForm] = useState(EMPTY_ADMIN);

  const [bannerModalOpen, setBannerModalOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState<WebsiteBanner | null>(null);
  const [bannerForm, setBannerForm] = useState(EMPTY_BANNER);

  const [pageModalOpen, setPageModalOpen] = useState(false);
  const [editingPage, setEditingPage] = useState<WebsitePageContent | null>(null);
  const [pageForm, setPageForm] = useState(EMPTY_PAGE);

  const [destModalOpen, setDestModalOpen] = useState(false);
  const [editingDest, setEditingDest] = useState<DestinationItem | null>(null);
  const [destForm, setDestForm] = useState(EMPTY_DEST);

  const [catScopeFilter, setCatScopeFilter] = useState<'ALL' | CatalogCategoryItem['scope']>('ALL');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CatalogCategoryItem | null>(null);
  const [catForm, setCatForm] = useState(EMPTY_CAT);

  const [editingTpl, setEditingTpl] = useState<SystemEmailTemplate | null>(null);
  const [tplForm, setTplForm] = useState({ subject: '', body: '' });
  const tplBodyRef = useRef<HTMLTextAreaElement>(null);

  const [auditSearch, setAuditSearch] = useState('');
  const [auditModuleFilter, setAuditModuleFilter] = useState('ALL');
  const [auditLimit, setAuditLimit] = useState(25);

  const auditModules = useMemo(
    () => ['ALL', ...Array.from(new Set(state.auditLogs.map((l) => l.module))).sort()],
    [state.auditLogs],
  );

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return state.auditLogs.filter((l) => {
      const modMatch = auditModuleFilter === 'ALL' || l.module === auditModuleFilter;
      return modMatch && (!q || [l.action, l.actorName, l.actorRole, l.module, l.id].some((v) => String(v ?? '').toLowerCase().includes(q)));
    });
  }, [state.auditLogs, auditSearch, auditModuleFilter]);

  const invalid = (text: string) => notify(text, 'error');

  /** Runs one action at a time and closes the form only when it succeeds. */
  const submit = async (action: () => Promise<boolean>, close?: () => void) => {
    if (busy || !canManageSettings) return;
    setBusy(true);
    try {
      if (await action()) close?.();
    } finally {
      setBusy(false);
    }
  };
  const afterSave = (action: () => Promise<boolean>) => submit(async () => {
    await settleSettings();
    return action();
  });

  const uploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canManageSettings) return '';
    if (!IMAGE_ACCEPT.split(',').includes(file.type)) {
      invalid('Upload a JPG, PNG, or WebP image');
      return '';
    }
    setUploading(true);
    try {
      return await upload(file);
    } finally {
      setUploading(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const url = await uploadImage(e);
    if (url) save({ logoUrl: url });
  };

  const handleBannerImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const url = await uploadImage(e);
    if (url) setBannerForm((prev) => ({ ...prev, imageUrl: url }));
  };

  const handleMaintenance = async () => {
    if (settings.maintenanceMode) return save({ maintenanceMode: false });
    if (await ws.confirm('Turn on maintenance mode? Visitors will see a maintenance screen and new bookings will be blocked.', 'Turn on')) {
      save({ maintenanceMode: true });
    }
  };

  // Currency helpers
  const currencies = settings.supportedCurrencies ?? [];
  const handleToggleCurrency = (code: string) => {
    if (!canManageSettings) return;
    const next = currencies.map((c) => (c.code === code ? { ...c, enabled: !c.enabled } : c));
    if (!next.some((c) => c.enabled)) return invalid('Keep at least one currency on the website');
    save({ supportedCurrencies: next });
  };
  const handleUpdateCurrencyRate = (code: string, rate: number) => {
    if (!canManageSettings) return;
    save({ supportedCurrencies: currencies.map((c) => (c.code === code ? { ...c, rateToUsd: rate } : c)) });
  };

  // Language helpers. The website falls back to the first enabled language.
  const languages = settings.supportedLanguages ?? [];
  const fallbackLanguage = languages.find((l) => l.enabled)?.code ?? 'en';
  const handleToggleLanguage = (code: string) => {
    if (!canManageSettings) return;
    const next = languages.map((l) => (l.code === code ? { ...l, enabled: !l.enabled } : l));
    if (!next.some((l) => l.enabled)) return invalid('Keep at least one language on the website');
    save({ supportedLanguages: next });
  };

  // Admin users
  const minPassword = Math.min(64, Math.max(8, numOr(settings.passwordMinLength, 8)));
  const editingSelf = !!editingAdminUser && editingAdminUser.id === me.id;
  const closeAdmin = () => {
    setAdminUserModalOpen(false);
    setAdminUserForm(EMPTY_ADMIN);
  };
  const openAdminUser = (user: AdminUserAccount | null) => {
    setEditingAdminUser(user);
    setAdminUserForm(user
      ? { fullName: user.fullName, email: user.email, role: user.role, department: user.department, password: '' }
      : EMPTY_ADMIN);
    setAdminUserModalOpen(true);
  };

  const handleSaveAdminUser = (e: React.FormEvent) => {
    e.preventDefault();
    const { password, role } = adminUserForm;
    const fullName = adminUserForm.fullName.trim();
    const email = adminUserForm.email.trim();
    const department = adminUserForm.department.trim();
    if (!email) return invalid('Enter an email address');
    if ((!editingAdminUser || password) && (password.length < minPassword || password.length > 128)) {
      return invalid(`Password must be ${minPassword}–128 characters`);
    }
    if (!editingAdminUser) return void submit(() => addAdminUser({ fullName, email, role, department, password }), closeAdmin);
    const patch: Partial<AdminUserAccount> = { department };
    // Avoid storing the fallback name derived from the email address.
    if (fullName !== editingAdminUser.fullName) patch.fullName = fullName;
    if (role !== editingAdminUser.role) patch.role = role;
    if (password) patch.password = password;
    void submit(() => updateAdminUser(editingAdminUser.id, patch), closeAdmin);
  };

  const levelOf = (role: AdminRole, mod: string) => ws.m.s.roles?.[ROLE.from(role)]?.[mod] ?? 'none';

  // Website banners
  const openBanner = (b: WebsiteBanner | null) => {
    setEditingBanner(b);
    setBannerForm(b
      ? { title: b.title, subtitle: b.subtitle, ctaLabel: b.ctaLabel, targetUrl: b.targetUrl, imageUrl: b.imageUrl, placement: b.placement, active: b.active }
      : EMPTY_BANNER);
    setBannerModalOpen(true);
  };
  const isAnnouncement = bannerForm.placement === 'Announcement Bar';

  const handleSaveBanner = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    const body = {
      ...bannerForm,
      title: bannerForm.title.trim(),
      subtitle: bannerForm.subtitle.trim(),
      ctaLabel: bannerForm.ctaLabel.trim(),
      targetUrl: bannerForm.targetUrl.trim(),
      imageUrl: bannerForm.imageUrl.trim(),
    };
    if (!body.title) return invalid('Enter a headline');
    if (body.targetUrl && body.targetUrl !== editingBanner?.targetUrl && !isSiteLink(body.targetUrl)) {
      return invalid('Links must start with / or https://');
    }
    if (!isAnnouncement && body.imageUrl && body.imageUrl !== editingBanner?.imageUrl && !isSiteLink(body.imageUrl)) {
      return invalid('Image links must start with / or https://');
    }
    if (isAnnouncement) body.imageUrl = editingBanner?.imageUrl ?? '';
    void submit(
      () => (editingBanner ? updateWebsiteBanner(editingBanner.id, body) : addWebsiteBanner(body)),
      () => setBannerModalOpen(false),
    );
  };

  // Website pages
  const openPage = (p: WebsitePageContent | null) => {
    setEditingPage(p);
    setPageForm(p ? { title: p.title, summary: p.summary, body: p.body, published: p.published, imageUrl: p.imageUrl ?? '' } : EMPTY_PAGE);
    setPageModalOpen(true);
  };

  const handleSavePage = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...pageForm, title: pageForm.title.trim(), summary: pageForm.summary.trim(), imageUrl: pageForm.imageUrl.trim() };
    if (!body.title) return invalid('Enter a page title');
    if (body.imageUrl && body.imageUrl !== editingPage?.imageUrl && !isSiteLink(body.imageUrl)) return invalid('Image links must start with / or https://');
    void submit(
      () => (editingPage ? updateWebsitePage(editingPage.id, body) : addWebsitePage(body)),
      () => setPageModalOpen(false),
    );
  };

  // Destinations
  const openDest = (d: DestinationItem | null) => {
    setEditingDest(d);
    setDestForm(d
      ? { name: d.name, province: d.province, region: d.region, highlights: d.highlights, featured: d.featured, status: d.status }
      : EMPTY_DEST);
    setDestModalOpen(true);
  };

  const handleSaveDest = (e: React.FormEvent) => {
    e.preventDefault();
    const body: Partial<DestinationItem> = {
      ...destForm,
      name: destForm.name.trim(),
      province: destForm.province.trim(),
      highlights: destForm.highlights.trim(),
    };
    if (!body.name) return invalid('Enter a destination name');
    // Keep a stored region the adapter does not recognise unless it was changed.
    if (editingDest && body.region === editingDest.region && ws.m.ext('destinations', editingDest.id).region) delete body.region;
    void submit(
      () => (editingDest ? updateDestination(editingDest.id, body) : addDestination(body)),
      () => setDestModalOpen(false),
    );
  };
  const usedDestinations = (ws.m.destinations ?? []).filter((d) => !state.destinations.some((x) => x.name === d));

  // Categories
  const openCategory = (c: CatalogCategoryItem | null) => {
    setEditingCat(c);
    setCatForm(c
      ? { scope: c.scope, name: c.name, description: c.description, active: c.active }
      : { ...EMPTY_CAT, scope: catScopeFilter === 'ALL' ? 'Homestay' : catScopeFilter });
    setCatModalOpen(true);
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...catForm, name: catForm.name.trim(), description: catForm.description.trim() };
    if (!body.name) return invalid('Enter a category name');
    void submit(
      () => (editingCat ? updateCatalogCategory(editingCat.id, body) : addCatalogCategory(body)),
      () => setCatModalOpen(false),
    );
  };

  const filteredCategories = state.catalogCategories.filter(
    (c) => catScopeFilter === 'ALL' || c.scope === catScopeFilter,
  );

  // Email templates
  const openEditEmailTemplate = (tpl: SystemEmailTemplate) => {
    setEditingTpl(tpl);
    setTplForm({ subject: tpl.subject, body: tpl.body });
  };

  const insertPlaceholder = (k: string) => {
    const el = tplBodyRef.current;
    const text = token(k);
    const start = el?.selectionStart ?? tplForm.body.length;
    const end = el?.selectionEnd ?? start;
    setTplForm((p) => ({ ...p, body: p.body.slice(0, start) + text + p.body.slice(end) }));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
    });
  };

  const handleSaveEmailTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTpl) return;
    const subject = tplForm.subject.trim();
    const body = tplForm.body.trim();
    if (!subject || !body) return invalid('Enter a subject and a message');
    if (subject.length > 200) return invalid('The subject can be up to 200 characters');
    if (body.length > 1900) return invalid('The message can be up to 1,900 characters');
    const known = PLACEHOLDERS.map(([k]) => k);
    const unknown = Array.from(`${subject}\n${body}`.matchAll(/\{\{([^{}]*)\}\}/g)).map((m) => m[1]).filter((k) => !known.includes(k));
    if (unknown.length) return invalid(`${token(unknown[0])} is not a supported placeholder`);
    void submit(() => updateEmailTemplate(editingTpl.id, { subject, body }), () => setEditingTpl(null));
  };

  const handleResetTemplate = async (tpl: SystemEmailTemplate) => {
    if (await ws.confirm(`Reset the "${tpl.name}" template to its default text?`, 'Reset')) {
      await deleteEmailTemplate(tpl.id);
    }
  };

  // Backup
  const handleImportBackupJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canManageSettings) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      return invalid('This file is not valid JSON');
    }
    if (!parsed || typeof parsed !== 'object' || (parsed as { format?: unknown }).format !== 'anviet-admin-backup') {
      return invalid('This is not an An Việt backup file');
    }
    await afterSave(() => restoreBackupState(parsed));
  };

  const missingChannels = [!integrations.email && 'Email', !integrations.telegram && 'Telegram'].filter(Boolean);
  const mapProvider = settings.mapProvider || 'osm';

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="System Settings & Governance"
        description={canManageSettings
          ? 'Configure website identity, admin users, content, business rules, policies, security, and backups. Settings save automatically, and website changes appear within about a minute.'
          : 'Review website identity, admin users, content, business rules, policies, and security.'}
      />

      {!canManageSettings && (
        <div className="px-4 py-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 flex items-center justify-between gap-4 text-xs text-amber-800 dark:text-amber-300">
          <span>
            You are signed in as <strong>{activeRole}</strong>. These settings are read-only because only a <strong>Super Admin</strong> can change them.
          </span>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className="px-3 py-1.5 rounded-md border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            View Permissions
          </button>
        </div>
      )}

      {settings.maintenanceMode && (
        <div className="px-4 py-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-300">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 shrink-0" />
            <span>
              <strong>Maintenance Mode is ACTIVE</strong> — Visitors see a maintenance screen and new bookings are blocked.
            </span>
          </div>
          {canManageSettings && (
            <button
              type="button"
              onClick={() => save({ maintenanceMode: false })}
              className="px-3 py-1.5 rounded-md bg-rose-700 text-white font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              Disable Maintenance Mode
            </button>
          )}
        </div>
      )}

      {/* Segmented Workspace Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        {TAB_ITEMS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: GENERAL & LOCALIZATION */}
      {activeTab === 'general' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className={`${cardClass} space-y-4`}>
              <div className="flex items-center justify-between gap-3">
                <Heading title="General Settings & Brand Identity" hint="Leave contact fields blank to keep the website defaults." />
                <button
                  type="button"
                  onClick={() => updateSettings({ darkMode: !settings.darkMode })}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {settings.darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-4 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                <div className="w-14 h-14 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
                  <img
                    src={isMediaUrl(settings.logoUrl) ? settings.logoUrl : '/images/panel/anviet_logo_white.jpg'}
                    alt="Website brand logo"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex-1 min-w-[200px] space-y-1.5">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">Website Logo</p>
                  {canManageSettings ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 ${
                          uploading ? 'opacity-50 pointer-events-none' : 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploading ? 'Uploading…' : 'Upload Logo'}</span>
                        <input type="file" accept={IMAGE_ACCEPT} disabled={uploading} onChange={handleLogoUpload} className="hidden" />
                      </label>
                      {settings.logoUrl && (
                        <button
                          type="button"
                          onClick={() => save({ logoUrl: '' })}
                          className="px-2.5 py-1.5 text-xs text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                        >
                          Use Default Logo
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className={hintClass}>{settings.logoUrl ? 'Custom logo' : 'Default logo'}</p>
                  )}
                </div>
              </div>

              <TextSetting k="companyName" label="Website / Company Name" required />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <TextSetting k="supportEmail" label="Contact Email" type="email" email />
                <TextSetting k="hotline" label="Contact Phone" type="tel" />
              </div>
              <TextSetting k="hqAddress" label="Address" />
              <TextSetting k="siteDescription" label="Website Description (Footer)" rows={3} />
            </section>

            <div className="space-y-6">
              <section className={`${cardClass} space-y-4`}>
                <div className="flex items-center justify-between gap-3">
                  <Heading title="Maintenance Mode" hint="Visitors see a maintenance screen and new bookings are blocked. The admin panel stays available." />
                  <button
                    type="button"
                    disabled={!canManageSettings}
                    onClick={handleMaintenance}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      settings.maintenanceMode
                        ? 'bg-rose-700 text-white hover:bg-rose-800'
                        : 'border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {!canManageSettings
                      ? (settings.maintenanceMode ? 'Active' : 'Off')
                      : settings.maintenanceMode ? 'Active (Click to Reopen)' : 'Enable Maintenance'}
                  </button>
                </div>
                <TextSetting k="maintenanceMessage" label="Message for Visitors" rows={2} placeholder="We're making improvements and will be back soon." />
              </section>

              <section className={`${cardClass} space-y-4`}>
                <div className="flex items-center justify-between">
                  <Heading title="Language Settings" hint="Languages guests can choose on the website" />
                  <span className="text-xs font-mono text-slate-500">
                    Default: {fallbackLanguage.toUpperCase()}
                  </span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {languages.map((lang) => (
                    <div key={lang.code} className="py-2.5 flex items-center justify-between gap-3">
                      <p className="min-w-0 text-sm font-medium text-slate-900 dark:text-slate-100">
                        {lang.name}{' '}
                        <span className="text-xs text-slate-500 font-normal">
                          · {lang.nativeName} ({lang.code.toUpperCase()})
                        </span>
                      </p>
                      <div className="flex items-center gap-3 shrink-0">
                        {fallbackLanguage === lang.code && (
                          <span className="text-xs font-medium whitespace-nowrap text-teal-700 dark:text-teal-400">Default Language</span>
                        )}
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer has-disabled:cursor-default">
                          <input
                            type="checkbox"
                            aria-label={`${lang.name} enabled`}
                            disabled={!canManageSettings}
                            checked={lang.enabled}
                            onChange={() => handleToggleLanguage(lang.code)}
                            className={checkClass}
                          />
                          <span>Enabled</span>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>

          <section className={`${cardClass} space-y-4`}>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <Heading title="Currency Settings" hint="Choose the main admin currency, the currencies offered on the website, and exchange rates" />
              <label className="flex items-center gap-2 shrink-0">
                <span className="text-xs text-slate-500">Main Admin Currency:</span>
                <Dropdown
                  disabled={!canManageSettings}
                  value={settings.currency}
                  onChange={(e) => save({ currency: e.target.value as SystemSettings['currency'] })}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                >
                  {withCurrent<SystemSettings['currency']>(['USD', 'VND', 'MMK'], settings.currency).map((code) => {
                    const c = currencies.find((x) => x.code === code);
                    return <option key={code} value={code}>{c ? `${code} — ${c.name}` : code}</option>;
                  })}
                </Dropdown>
              </label>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className={headRow}>
                    <th className="py-2.5 px-4 whitespace-nowrap">Code</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Currency Name</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Symbol</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Rate per 1 USD</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">On Website</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {currencies.map((curr) => (
                    <tr key={curr.code}>
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{curr.code}</td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{curr.name}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">{curr.symbol}</td>
                      <td className="py-2.5 px-4">
                        <AutoInput
                          type="number"
                          min={1}
                          step="any"
                          deferred
                          aria-label={`${curr.code} per 1 USD`}
                          disabled={!canManageSettings || curr.code === 'USD'}
                          value={String(numOr(curr.rateToUsd))}
                          validate={(v) => checkNumber(v, 1)}
                          onCommit={(v) => handleUpdateCurrencyRate(curr.code, numOr(v))}
                          className="w-32 px-2.5 py-1 text-xs font-mono tabular-nums rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                        />
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          aria-pressed={curr.enabled}
                          aria-label={`${curr.code} on website`}
                          disabled={!canManageSettings}
                          onClick={() => handleToggleCurrency(curr.code)}
                          className="text-xs font-medium cursor-pointer disabled:cursor-default"
                        >
                          <StatusText status={curr.enabled ? 'Active' : 'Inactive'} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: ADMIN USERS & ROLES */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          <section className={panelClass}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <Heading title="Admin User Management" hint="Create administrator accounts, assign roles, and reset passwords" />
              {canManageSettings && (
                <button type="button" onClick={() => openAdminUser(null)} className={primaryClass}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Admin User</span>
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className={headRow}>
                    <th className="py-3 px-4 whitespace-nowrap">Administrator</th>
                    <th className="py-3 px-4 whitespace-nowrap">Role</th>
                    <th className="py-3 px-4 whitespace-nowrap">Department</th>
                    <th className="py-3 px-4 whitespace-nowrap">Created</th>
                    {canManageSettings && <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {!state.adminUsers.length && <EmptyRow cols={5} text="No admin accounts to show." />}
                  {state.adminUsers.map((user) => (
                    <tr key={user.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {user.fullName}
                          {user.id === me.id && <span className="ml-2 text-xs font-normal text-teal-700 dark:text-teal-400">(You)</span>}
                        </div>
                        <div className="text-xs text-slate-500">
                          {user.email} · <span className="font-mono" title={user.id}>{shortId(user.id)}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">{user.role}</td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">{user.department || '—'}</td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap tabular-nums">
                        {formatShortDate(user.lastLoginAt)}
                      </td>
                      {canManageSettings && (
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                          <button type="button" onClick={() => openAdminUser(user)} className={editLink}>Edit</button>
                          <button
                            type="button"
                            disabled={user.id === me.id}
                            title={user.id === me.id ? 'You cannot remove your own account' : undefined}
                            onClick={() => deleteAdminUser(user.id)}
                            className={deleteLink}
                          >
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={`${cardClass} space-y-5`}>
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <Heading
                title="Role & Permission Matrix"
                hint="Roles are fixed. Super Admins always have full access, and Viewers are limited to read-only access."
              />
              <span className="text-xs text-slate-500 shrink-0">
                Your role: <strong className="text-slate-800 dark:text-slate-200">{activeRole}</strong>
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className={headRow}>
                    <th className="py-3 px-4 whitespace-nowrap">{showModules ? 'Module' : 'Permission Scope'}</th>
                    {ADMIN_ROLES.map((role) => (
                      <th key={role} className="py-3 px-4 text-center whitespace-nowrap">
                        {role}
                        {activeRole === role ? ' (You)' : ''}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {!showModules && PERMISSION_LABELS.map((perm) => (
                    <tr key={perm.key}>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{perm.label}</div>
                        <div className="text-xs text-slate-500">{perm.hint}</div>
                      </td>
                      {ADMIN_ROLES.map((role) => {
                        const granted = Boolean(state.rolePermissions?.[role]?.[perm.key]);
                        const mods = PERM_MODULES[perm.key];
                        const editable = mods.filter((m) => levelOf(role, m) === 'edit');
                        const partial = granted && editable.length > 0 && editable.length < mods.length;
                        const viewOnly = !granted && mods.some((m) => levelOf(role, m) !== 'none');
                        return (
                          <td key={role} className="py-3 px-4 text-center text-xs">
                            {partial ? (
                              <span className="font-medium text-amber-700 dark:text-amber-400" title={editable.map(moduleName).join(', ')}>
                                {editable.map(moduleName).join(', ')} only
                              </span>
                            ) : granted ? (
                              <Check aria-label="Allowed" className="w-4 h-4 mx-auto text-teal-700 dark:text-teal-400" />
                            ) : viewOnly ? (
                              <span className="text-slate-500 whitespace-nowrap">View only</span>
                            ) : (
                              <Minus aria-label="No access" className="w-4 h-4 mx-auto text-slate-300 dark:text-slate-600" />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {showModules && Object.keys(MODULE_NAMES).map((mod) => (
                    <tr key={mod}>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">{moduleName(mod)}</td>
                      {ADMIN_ROLES.map((role) => {
                        const raw = levelOf(role, mod);
                        const level = mod === 'settings' && role !== 'Super Admin' && raw === 'edit' ? 'view' : raw;
                        return (
                          <td key={role} className="py-2.5 px-4 text-center text-xs whitespace-nowrap">
                            {level === 'edit' ? (
                              <span className="font-medium text-emerald-700 dark:text-emerald-400">Edit</span>
                            ) : level === 'view' ? (
                              <span className="text-slate-600 dark:text-slate-300">View</span>
                            ) : (
                              <Minus aria-label="No access" className="w-4 h-4 mx-auto text-slate-300 dark:text-slate-600" />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button type="button" onClick={() => setShowModules((v) => !v)} className={editLink}>
              {showModules ? 'Show summary' : 'Show access by module'}
            </button>
          </section>
        </div>
      )}

      {/* TAB 3: WEBSITE CONTENT, DESTINATIONS & CATEGORIES */}
      {activeTab === 'catalog' && (
        <div className="space-y-6">
          <section className={`${cardClass} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Heading title="Website Content — Homepage Banners" hint="Manage homepage banners, announcement bars, and call-to-action links" />
              {canManageSettings && (
                <button type="button" onClick={() => openBanner(null)} className={primaryClass}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Banner</span>
                </button>
              )}
            </div>

            {!state.websiteBanners.length ? (
              <EmptyState title="No banners yet" description="Homepage banners and announcement bars will appear here." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {state.websiteBanners.map((banner) => (
                  <div
                    key={banner.id}
                    className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between bg-slate-50/40 dark:bg-slate-950/30"
                  >
                    <div>
                      {banner.placement !== 'Announcement Bar' && (
                        <div className="h-32 bg-slate-200 dark:bg-slate-800 overflow-hidden relative">
                          {isMediaUrl(banner.imageUrl) ? (
                            <img src={banner.imageUrl} alt={banner.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">No banner image</div>
                          )}
                        </div>
                      )}
                      <div className="p-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span>{banner.placement}</span>
                          <StatusText status={banner.active ? 'Published' : 'Draft'} />
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{banner.title}</h3>
                        {banner.subtitle && <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{banner.subtitle}</p>}
                        {banner.targetUrl && (
                          <p className="text-xs font-mono text-slate-500 pt-1 break-all">
                            CTA: {banner.ctaLabel || 'Learn more'} → {banner.targetUrl}
                          </p>
                        )}
                      </div>
                    </div>
                    {canManageSettings && (
                      <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                        <button type="button" onClick={() => updateWebsiteBanner(banner.id, { active: !banner.active })} className={mutedLink}>
                          {banner.active ? 'Unpublish' : 'Publish'}
                        </button>
                        <div className="flex items-center gap-3">
                          <button type="button" onClick={() => openBanner(banner)} className={editLink}>Edit</button>
                          <button type="button" onClick={() => deleteWebsiteBanner(banner.id)} className={deleteLink}>Delete</button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Editorial & Informational Website Pages
                </h3>
                {canManageSettings && (
                  <button type="button" onClick={() => openPage(null)} className={primaryClass}>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Page</span>
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {!state.websitePages.length && <p className="py-8 px-4 text-center text-xs text-slate-500">No website pages yet.</p>}
                {state.websitePages.map((pg) => (
                  <div key={pg.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {pg.published ? (
                          <a
                            href={getGuestSiteUrl() + pg.slug}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono hover:underline"
                          >
                            {pg.slug}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="font-mono">{pg.slug}</span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>Updated {formatShortDate(pg.updatedAt)}</span>
                        <span aria-hidden="true">·</span>
                        <StatusText status={pg.published ? 'Published' : 'Draft'} />
                      </div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{pg.title}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{pg.summary || pg.body}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-xs">
                      {canManageSettings && (
                        <button type="button" onClick={() => updateWebsitePage(pg.id, { published: !pg.published })} className={mutedLink}>
                          {pg.published ? 'Unpublish' : 'Publish'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openPage(pg)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium text-teal-700 dark:text-teal-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        {canManageSettings ? 'Edit Content' : 'View Content'}
                      </button>
                      {canManageSettings && (
                        <button type="button" onClick={() => deleteWebsitePage(pg.id)} className={deleteLink}>Delete</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <section className={panelClass}>
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <Heading title="Destination Management" hint="Active destinations are suggested when editing listings" />
                {canManageSettings && (
                  <button type="button" onClick={() => openDest(null)} className={primaryClass}>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Destination</span>
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className={headRow}>
                      <th className="py-2.5 px-4">Destination</th>
                      <th className="py-2.5 px-4">Region</th>
                      <th className="py-2.5 px-4">Featured</th>
                      <th className="py-2.5 px-4">Status</th>
                      {canManageSettings && <th className="py-2.5 px-4 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {!state.destinations.length && <EmptyRow cols={5} text="No destinations added yet." />}
                    {state.destinations.map((dest) => (
                      <tr key={dest.id}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{dest.name}</div>
                          <div className="text-xs text-slate-500 line-clamp-2">
                            {[dest.province, dest.highlights].filter(Boolean).join(' · ')}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">{dest.region}</td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <button
                            type="button"
                            disabled={!canManageSettings}
                            onClick={() => updateDestination(dest.id, { featured: !dest.featured })}
                            className={`font-medium cursor-pointer disabled:cursor-default ${dest.featured ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'}`}
                          >
                            {dest.featured ? 'Featured' : 'Standard'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap"><StatusText status={dest.status} /></td>
                        {canManageSettings && (
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                            <button type="button" onClick={() => openDest(dest)} className={editLink}>Edit</button>
                            <button type="button" onClick={() => deleteDestination(dest.id)} className={deleteLink}>Delete</button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {usedDestinations.length > 0 && (
                <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Destinations already used by listings</p>
                  <div className="flex flex-wrap gap-1.5">
                    {usedDestinations.map((d) => <span key={d} className={chipClass}>{d}</span>)}
                  </div>
                </div>
              )}
            </section>

            <section className={panelClass}>
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <Heading title="Category Management" hint="Manage custom Homestay, Room, and Trip Package categories" />
                {canManageSettings && (
                  <button type="button" onClick={() => openCategory(null)} className={primaryClass}>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Category</span>
                  </button>
                )}
              </div>

              <div className="px-6 pt-3">
                <FilterTabs
                  value={catScopeFilter}
                  onChange={setCatScopeFilter}
                  options={[
                    { value: 'ALL', label: 'All Scopes', count: state.catalogCategories.length },
                    ...SCOPES.map((s) => ({ value: s, label: s, count: state.catalogCategories.filter((c) => c.scope === s).length })),
                  ]}
                />
              </div>

              <div className="overflow-x-auto mt-2">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className={headRow}>
                      <th className="py-2.5 px-4">Category</th>
                      <th className="py-2.5 px-4">Scope</th>
                      <th className="py-2.5 px-4">Status</th>
                      {canManageSettings && <th className="py-2.5 px-4 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {!filteredCategories.length && <EmptyRow cols={4} text="No custom categories yet." />}
                    {filteredCategories.map((cat) => (
                      <tr key={cat.id}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{cat.name}</div>
                          <div className="text-xs text-slate-500">{cat.description}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">{cat.scope}</td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <button
                            type="button"
                            disabled={!canManageSettings}
                            onClick={() => updateCatalogCategory(cat.id, { active: !cat.active })}
                            className="cursor-pointer disabled:cursor-default"
                          >
                            <StatusText status={cat.active ? 'Active' : 'Inactive'} />
                          </button>
                        </td>
                        {canManageSettings && (
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                            <button type="button" onClick={() => openCategory(cat)} className={editLink}>Edit</button>
                            <button type="button" onClick={() => deleteCatalogCategory(cat.id)} className={deleteLink}>Delete</button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Built-in categories</p>
                {BUILTIN_CATEGORIES.filter(([s]) => catScopeFilter === 'ALL' || s === catScopeFilter).map(([s, items]) => (
                  <div key={s} className="flex items-start gap-3">
                    <span className="w-24 shrink-0 pt-0.5 text-xs font-medium text-slate-700 dark:text-slate-300">{s}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {items.map((c) => <span key={c} className={chipClass}>{c}</span>)}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 4: TAX, BOOKING, PAYMENT & COMMISSION RULES */}
      {activeTab === 'commerce' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className={`${cardClass} space-y-4`}>
            <Heading title="Tax Settings" hint="Applied on invoices and booking confirmations" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TextSetting k="taxName" label="Tax Name" placeholder="VAT" />
              <NumSetting k="taxRatePct" label="Tax Rate (%)" max={100} whole={false} />
            </div>
            <TextSetting k="taxIdNumber" label="Business Tax ID" />
            <p className={hintClass}>Tax is included in prices.</p>
            <TextSetting k="invoiceFooter" label="Invoice Footer" rows={2} />
          </section>

          <section className={`${cardClass} space-y-4`}>
            <Heading title="Booking Confirmation & Cancellation Rules" hint="Use 0 for no limit." />
            <Field label="Default Confirmation Workflow">
              {(id) => (
                <Dropdown
                  id={id}
                  disabled={!canManageSettings}
                  value={settings.bookingConfirmationMode ?? 'Manual Admin Approval'}
                  onChange={(e) => save({ bookingConfirmationMode: e.target.value as 'Instant' | 'Manual Admin Approval' })}
                  className={selectClass}
                >
                  <option value="Manual Admin Approval">Manual Admin Approval (Hold pending review)</option>
                  <option value="Instant">Instant Confirmation (Confirm new bookings automatically)</option>
                </Dropdown>
              )}
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <NumSetting k="minLeadDays" label="Minimum Days in Advance" />
              <NumSetting k="maxNights" label="Maximum Nights per Stay" />
              <NumSetting k="cancelCutoffDays" label="Online Cancellation Cutoff (days before)" />
            </div>
            <div className="flex flex-col items-start gap-2.5 pt-1">
              <CheckSetting k="requireApproval" label="New listings need approval" />
              <CheckSetting k="requireVerifiedReviews" label="Require a completed booking for reviews" />
            </div>
          </section>

          <section className={`${cardClass} space-y-4`}>
            <Heading title="Payment Settings & Gateways" />
            {MANUAL_PAYMENTS && <TextSetting k="bankSettlementAccount" label="Bank Transfer Instructions Shown to Guests" rows={3} />}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <NumSetting
                k="depositAmount"
                label="Default Deposit (USD)"
                min={1}
                hint="Whole dollars, charged when a deposit is requested."
              />
            </div>
            <div className="flex flex-wrap gap-4 pt-1">
              <CheckSetting k="allowPartialPayments" label="Allow partial payments" />
            </div>
            {MANUAL_PAYMENTS && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Supported Payment Methods</p>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {METHODS.map((k) => {
                    const on = settings.paymentMethods ?? METHODS;
                    const checked = on.includes(k);
                    return (
                      <label key={k} className={checkLabelClass}>
                        <input type="checkbox" className={checkClass} checked={checked} disabled={!canManageSettings || (checked && on.length === 1)}
                          onChange={() => save({ paymentMethods: METHODS.filter((x) => (x === k ? !checked : on.includes(x))) })} />
                        <span>{METHOD.to(k)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Payment Gateway</p>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.paymentGateways.map((gw) => (
                  <div key={gw.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <CheckSetting k="cardPaymentsEnabled" label="Accept card payments (Stripe)" />
                      <p className="text-slate-500">
                        {gw.provider} · {gw.supportedMethods.join(', ')}
                      </p>
                    </div>
                    <StatusText status={settings.cardPaymentsEnabled ? 'Active' : 'Inactive'} />
                  </div>
                ))}
              </div>
              {MANUAL_PAYMENTS && ws.sees('finance') && (
                <button type="button" onClick={() => ws.go({ module: 'finance', tab: 'mmqr' })} className={editLink}>
                  Open MMQR settings
                </button>
              )}
            </div>
          </section>

          <section className={`${cardClass} space-y-4`}>
            <Heading
              title="Commission Settings (Hosts & Operators)"
              hint="A rate set on an individual provider overrides these defaults. In-house listings keep 100% as platform revenue."
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <NumSetting k="homestayCommissionPct" label="Homestay Host Commission (%)" max={100} whole={false} />
              <NumSetting k="tripCommissionPct" label="Tour Operator Commission (%)" max={100} whole={false} />
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: NOTIFICATIONS, EMAIL TEMPLATES & POLICIES */}
      {activeTab === 'comms' && (
        <div className="space-y-6">
          <section className={`${cardClass} space-y-4`}>
            <Heading
              title="Notification Settings"
              hint={missingChannels.length
                ? `Email and Telegram need their keys on the server. Not configured yet: ${missingChannels.join(' and ')}.`
                : 'Email and Telegram need their keys on the server.'}
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Delivery Channels</p>
                <CheckSetting large k="notifyEmailEnabled" label="Email guests about booking updates" />
                <CheckSetting large k="notifyWebsiteEnabled" label="Deliver messages to the customer's website inbox" />
                <CheckSetting large k="notifyOnNewBooking" label="Email the team about new bookings" />
                <CheckSetting large k="notifyTelegram" label="Send team alerts to Telegram" />
              </div>

              <div className="space-y-2.5">
                <div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Automated Reminders</p>
                  <p className={hintClass}>Checked every hour for confirmed bookings.</p>
                </div>
                <CheckSetting large k="autoReminders" label="Remind guests before check-in or departure" />
                <CheckSetting large k="autoPaymentReminders" label="Remind guests about outstanding balances" />
                <div className="flex flex-wrap items-start gap-3 pt-1">
                  <div className="w-40">
                    <NumSetting k="reminderDays" label="Days Before Start" min={1} max={30} />
                  </div>
                  {canManageSettings && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => afterSave(runAutomation)}
                      title="Send due reminders and scheduled reports now"
                      className={`${primaryClass} mt-[22px]`}
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{busy ? 'Running…' : 'Run now'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className={panelClass}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <Heading title="Automated Email Templates" hint="Edit the subject and message of each template, or reset it to the default text" />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={hintClass}>Placeholders:</span>
                {PLACEHOLDERS.map(([k, desc]) => (
                  <code key={k} title={desc} className={`${chipClass} font-mono`}>{token(k)}</code>
                ))}
              </div>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {!state.emailTemplates.length && <p className="py-8 px-4 text-center text-xs text-slate-500">No email templates available.</p>}
              {state.emailTemplates.map((tpl) => (
                <div key={tpl.id} className="p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div className="space-y-1 max-w-3xl min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono">{tpl.eventKey}</span>
                      {tpl.updatedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Updated {formatShortDate(tpl.updatedAt)}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className={tpl.enabled ? 'font-medium text-emerald-700 dark:text-emerald-400' : 'font-medium'}>
                        {tpl.enabled ? 'Customised' : 'Default'}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{tpl.name}</h3>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Subject: {tpl.subject || '—'}</p>
                    <p className="text-xs text-slate-500 line-clamp-2">{tpl.body}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-xs">
                    <button
                      type="button"
                      onClick={() => openEditEmailTemplate(tpl)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium text-teal-700 dark:text-teal-400 cursor-pointer"
                    >
                      {canManageSettings ? 'Edit Template' : 'View Template'}
                    </button>
                    {canManageSettings && tpl.enabled && (
                      <button type="button" onClick={() => handleResetTemplate(tpl)} className={`inline-flex items-center gap-1 ${deleteLink}`}>
                        <RotateCcw className="w-3 h-3" />
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {POLICIES.map((p) => (
              <section key={p.key} className={`${cardClass} flex flex-col gap-3`}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className={h2Class}>{p.title}</h2>
                  {settings[p.stamp] && (
                    <span className="text-xs text-slate-500 font-mono whitespace-nowrap">{formatShortDate(settings[p.stamp] ?? '')}</span>
                  )}
                </div>
                <p className={`${hintClass} flex-1`}>{p.note}</p>
                <AutoInput
                  rows={12}
                  aria-label={p.title}
                  disabled={!canManageSettings}
                  value={settings[p.key] ?? ''}
                  onCommit={(v) => save({ [p.key]: v, [p.stamp]: dayFromNow(0) })}
                />
              </section>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: SECURITY, LOGS, BACKUP & INTEGRATIONS */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className={`${cardClass} space-y-4`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <Heading title="Security Settings" hint="Session lengths apply to new sign-ins." />
                </div>
                <button
                  type="button"
                  onClick={signOut}
                  title={`Signed in as ${me.email || adminName}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
              <p className={hintClass}>Signed in as {adminName}{me.email ? ` (${me.email})` : ''} · {activeRole}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumSetting k="passwordMinLength" label="Minimum Password Length" min={8} max={64} />
                <NumSetting k="maxLoginAttempts" label="Guest Login Attempts per 15 min" min={3} max={50} />
                <NumSetting k="adminLoginAttempts" label="Admin Login Attempts per 15 min" min={3} max={20} />
                <NumSetting k="guestSessionDays" label="Guest Session (days)" min={1} max={90} />
                <NumSetting k="adminSessionHours" label="Admin Session (hours)" min={1} max={720} />
              </div>
            </section>

            <section className={`${cardClass} space-y-4`}>
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <h2 className={h2Class}>Backup & Recovery</h2>
              </div>

              {canManageSettings ? (
                <>
                  <p className={hintClass}>
                    The backup file holds all admin workspace records, settings, and a copy of bookings, customers, and listings. Restoring replaces workspace records such as payments, providers, extra listing details, and settings. Core bookings, accounts, listings, and uploaded files stay in the database and are covered by your database provider&apos;s backups.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button type="button" disabled={busy} onClick={() => afterSave(createBackupSnapshot)} className={primaryClass}>
                      <Download className="w-3.5 h-3.5" />
                      <span>Download JSON Backup</span>
                    </button>
                    <label className={`${secondaryClass} ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
                      <Upload className="w-3.5 h-3.5" />
                      <span>Restore from JSON File</span>
                      <input type="file" accept=".json,application/json" disabled={busy} onChange={handleImportBackupJson} className="hidden" />
                    </label>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-48 overflow-y-auto">
                    {!state.backups.length && <p className="px-3.5 py-4 text-xs text-slate-500">No recent backups.</p>}
                    {state.backups.map((bkp) => (
                      <div key={bkp.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{bkp.label}</p>
                          <p className="text-slate-500 truncate">
                            {[bkp.createdBy, bkp.sizeLabel !== '—' ? bkp.sizeLabel : ''].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <span className="text-slate-500 font-mono whitespace-nowrap">{formatDateTime(bkp.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className={hintClass}>Only a Super Admin can manage backups.</p>
              )}
            </section>
          </div>

          <section className={panelClass}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2">
                <Plug className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                <Heading title="Integrations" hint="API keys are kept in the server environment and are never shown here." />
              </div>
              <div className="sm:w-64 shrink-0">
                <Field label="Map Provider in the Admin Panel">
                  {(id) => (
                    <Dropdown
                      id={id}
                      disabled={!canManageSettings}
                      value={mapProvider}
                      onChange={(e) => save({ mapProvider: e.target.value })}
                      className={selectClass}
                    >
                      {MAP_PROVIDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      {!MAP_PROVIDERS.some(([v]) => v === mapProvider) && <option value={mapProvider}>{mapProvider}</option>}
                    </Dropdown>
                  )}
                </Field>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className={headRow}>
                    <th className="py-3 px-4">Service</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Server Variable</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {!state.integrations.length && <EmptyRow cols={4} text="No integrations to show." />}
                  {state.integrations.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{item.name}</div>
                        <div className="text-xs text-slate-500">{item.provider}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">{item.category}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{item.endpointOrKeyMask}</td>
                      <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${item.enabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
                        {item.enabled ? 'Connected' : 'Not configured'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={panelClass}>
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <Heading title="Activity Logs & System Audit Trail" hint={`Track administrator actions and configuration changes (${filteredAuditLogs.length} events)`} />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={auditSearch}
                  aria-label="Filter logs"
                  onChange={(e) => { setAuditSearch(e.target.value); setAuditLimit(25); }}
                  placeholder="Filter logs..."
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <Dropdown
                  value={auditModuleFilter}
                  aria-label="Filter by module"
                  onChange={(e) => { setAuditModuleFilter(e.target.value); setAuditLimit(25); }}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {withCurrent(auditModules, auditModuleFilter).map((mod) => (
                    <option key={mod} value={mod}>{mod === 'ALL' ? 'All Modules' : mod}</option>
                  ))}
                </Dropdown>
                {([
                  ['CSV', () => exportToCsv('anviet-activity-audit-log.csv', AUDIT_COLUMNS, filteredAuditLogs)],
                  ['Excel', () => exportToExcel('anviet-activity-audit-log.xlsx', AUDIT_COLUMNS, filteredAuditLogs, 'Activity Logs')],
                  ['PDF', () => exportToPdf('anviet-activity-audit-log.pdf', `${settings.companyName || 'An Việt'} Admin Activity Log`, AUDIT_COLUMNS, filteredAuditLogs)],
                ] as [string, () => void][]).map(([name, run]) => (
                  <button
                    key={name}
                    type="button"
                    disabled={!filteredAuditLogs.length}
                    onClick={run}
                    aria-label={`Export ${name}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className={headRow}>
                    <th className="py-3 px-4 whitespace-nowrap">Event ID</th>
                    <th className="py-3 px-4 whitespace-nowrap">Actor</th>
                    <th className="py-3 px-4 whitespace-nowrap">Role</th>
                    <th className="py-3 px-4 whitespace-nowrap">Module</th>
                    <th className="py-3 px-4 whitespace-nowrap">Action</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {!filteredAuditLogs.length && <EmptyRow cols={6} text="No activity to show." />}
                  {filteredAuditLogs.slice(0, auditLimit).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap" title={log.id}>{shortId(log.id)}</td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{log.actorName}</td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">{log.actorRole}</td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">{log.module}</td>
                      <td className="py-3 px-4 text-slate-800 dark:text-slate-200 break-words">{log.action}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {formatDateTime(log.timestamp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filteredAuditLogs.length > auditLimit && (
              <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 text-center">
                <button type="button" onClick={() => setAuditLimit((n) => n + 50)} className={editLink}>
                  Show more ({filteredAuditLogs.length - auditLimit} remaining)
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* MODALS */}
      <Modal
        open={adminUserModalOpen}
        onClose={closeAdmin}
        title={editingAdminUser ? 'Edit Administrator Account' : 'Create Administrator Account'}
      >
        <form onSubmit={handleSaveAdminUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Full Name" hint="Optional. Defaults to the part of the email before @.">
              {(id) => (
                <input id={id} value={adminUserForm.fullName} onChange={(e) => setAdminUserForm((p) => ({ ...p, fullName: e.target.value }))} className={fieldClass} />
              )}
            </Field>
            <Field label="Work Email" hint={editingAdminUser ? 'Email cannot be changed.' : undefined}>
              {(id) => (
                <input
                  id={id}
                  type="email"
                  required
                  autoComplete="off"
                  disabled={!!editingAdminUser}
                  value={adminUserForm.email}
                  onChange={(e) => setAdminUserForm((p) => ({ ...p, email: e.target.value }))}
                  className={fieldClass}
                />
              )}
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Assigned Role" hint={editingSelf ? 'You cannot change your own role.' : undefined}>
              {(id) => (
                <Dropdown
                  id={id}
                  disabled={editingSelf}
                  value={adminUserForm.role}
                  onChange={(e) => setAdminUserForm((p) => ({ ...p, role: e.target.value as AdminRole }))}
                  className={selectClass}
                >
                  {withCurrent(ADMIN_ROLES, adminUserForm.role).map((r) => <option key={r} value={r}>{r}</option>)}
                </Dropdown>
              )}
            </Field>
            <Field label="Department">
              {(id) => (
                <input id={id} value={adminUserForm.department} onChange={(e) => setAdminUserForm((p) => ({ ...p, department: e.target.value }))} className={fieldClass} />
              )}
            </Field>
          </div>
          <Field
            label={editingAdminUser ? 'New Password (optional)' : 'Password'}
            hint={editingAdminUser
              ? `Leave blank to keep the current password. At least ${minPassword} characters.${editingSelf ? '' : ' Changing it signs this admin out.'}`
              : `At least ${minPassword} characters.`}
          >
            {(id) => (
              <input
                id={id}
                type="password"
                autoComplete="new-password"
                required={!editingAdminUser}
                minLength={minPassword}
                maxLength={128}
                value={adminUserForm.password}
                onChange={(e) => setAdminUserForm((p) => ({ ...p, password: e.target.value }))}
                className={fieldClass}
              />
            )}
          </Field>
          <FormActions onCancel={closeAdmin} busy={busy} label={editingAdminUser ? 'Save Account' : 'Create Admin'} />
        </form>
      </Modal>

      <Modal
        open={bannerModalOpen}
        onClose={() => setBannerModalOpen(false)}
        title={editingBanner ? 'Edit Website Banner' : 'Add Website Banner'}
      >
        <form onSubmit={handleSaveBanner} className="space-y-4">
          <Field label="Placement">
            {(id) => (
              <Dropdown
                id={id}
                value={bannerForm.placement}
                onChange={(e) => setBannerForm((p) => ({ ...p, placement: e.target.value as WebsiteBanner['placement'] }))}
                className={selectClass}
              >
                {withCurrent(PLACEMENTS, bannerForm.placement).map((p) => <option key={p} value={p}>{p}</option>)}
              </Dropdown>
            )}
          </Field>
          <Field label="Headline">
            {(id) => (
              <input id={id} required value={bannerForm.title} onChange={(e) => setBannerForm((p) => ({ ...p, title: e.target.value }))} className={fieldClass} />
            )}
          </Field>
          <Field label="Subtitle">
            {(id) => (
              <textarea id={id} rows={2} value={bannerForm.subtitle} onChange={(e) => setBannerForm((p) => ({ ...p, subtitle: e.target.value }))} className={fieldClass} />
            )}
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="CTA Button Label">
              {(id) => (
                <input id={id} placeholder="Learn more" value={bannerForm.ctaLabel} onChange={(e) => setBannerForm((p) => ({ ...p, ctaLabel: e.target.value }))} className={fieldClass} />
              )}
            </Field>
            <Field label="Target URL">
              {(id) => (
                <input id={id} placeholder="/tours or https://…" value={bannerForm.targetUrl} onChange={(e) => setBannerForm((p) => ({ ...p, targetUrl: e.target.value }))} className={fieldClass} />
              )}
            </Field>
          </div>
          {!isAnnouncement && (
            <Field label="Banner Image URL or Upload">
              {(id) => (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input id={id} placeholder="https://…" value={bannerForm.imageUrl} onChange={(e) => setBannerForm((p) => ({ ...p, imageUrl: e.target.value }))} className={fieldClass} />
                    <label className={`${secondaryClass} ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
                      {uploading ? 'Uploading…' : 'Upload'}
                      <input type="file" accept={IMAGE_ACCEPT} disabled={uploading} onChange={handleBannerImageUpload} className="hidden" />
                    </label>
                  </div>
                  {isMediaUrl(bannerForm.imageUrl.trim()) && (
                    <img src={bannerForm.imageUrl.trim()} alt="Banner preview" referrerPolicy="no-referrer" className="h-28 w-full rounded-lg object-cover" />
                  )}
                </div>
              )}
            </Field>
          )}
          <label className={checkLabelClass}>
            <input type="checkbox" checked={bannerForm.active} onChange={(e) => setBannerForm((p) => ({ ...p, active: e.target.checked }))} className={checkClass} />
            <span>Publish banner on live website</span>
          </label>
          <FormActions onCancel={() => setBannerModalOpen(false)} busy={busy || uploading} label={editingBanner ? 'Save Banner' : 'Create Banner'} />
        </form>
      </Modal>

      <Modal
        open={pageModalOpen}
        onClose={() => setPageModalOpen(false)}
        title={!canManageSettings ? 'Website Page Content' : editingPage ? 'Edit Website Page Content' : 'Add Website Page'}
      >
        <form onSubmit={handleSavePage} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Page Title">
              {(id) => (
                <input id={id} required readOnly={!canManageSettings} value={pageForm.title} onChange={(e) => setPageForm((p) => ({ ...p, title: e.target.value }))} className={fieldClass} />
              )}
            </Field>
            <Field label="URL Slug">
              {(id) => (
                <input id={id} readOnly value={editingPage?.slug ?? ''} placeholder="Generated when saved" className={`${fieldClass} font-mono`} />
              )}
            </Field>
          </div>
          <Field label="Summary" hint="Shown publicly under the page title on the website.">
            {(id) => (
              <input id={id} readOnly={!canManageSettings} value={pageForm.summary} onChange={(e) => setPageForm((p) => ({ ...p, summary: e.target.value }))} className={fieldClass} />
            )}
          </Field>
          <Field label="Cover Image URL or Upload">
            {(id) => (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input id={id} placeholder="https://…" readOnly={!canManageSettings} value={pageForm.imageUrl} onChange={(e) => setPageForm((p) => ({ ...p, imageUrl: e.target.value }))} className={fieldClass} />
                  {canManageSettings && (
                    <label className={`${secondaryClass} ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
                      {uploading ? 'Uploading…' : 'Upload'}
                      <input type="file" accept={IMAGE_ACCEPT} disabled={uploading} onChange={async (e) => { const url = await uploadImage(e); if (url) setPageForm((p) => ({ ...p, imageUrl: url })); }} className="hidden" />
                    </label>
                  )}
                </div>
                {isMediaUrl(pageForm.imageUrl.trim()) && (
                  <img src={pageForm.imageUrl.trim()} alt="Page cover preview" referrerPolicy="no-referrer" className="h-28 w-full rounded-lg object-cover" />
                )}
              </div>
            )}
          </Field>
          <Field label="Page Body Content">
            {(id) => (
              <textarea id={id} rows={8} readOnly={!canManageSettings} value={pageForm.body} onChange={(e) => setPageForm((p) => ({ ...p, body: e.target.value }))} className={fieldClass} />
            )}
          </Field>
          <label className={checkLabelClass}>
            <input type="checkbox" disabled={!canManageSettings} checked={pageForm.published} onChange={(e) => setPageForm((p) => ({ ...p, published: e.target.checked }))} className={checkClass} />
            <span>Published</span>
          </label>
          <FormActions onCancel={() => setPageModalOpen(false)} busy={busy || uploading} readOnly={!canManageSettings} label={editingPage ? 'Save Page' : 'Create Page'} />
        </form>
      </Modal>

      <Modal
        open={destModalOpen}
        onClose={() => setDestModalOpen(false)}
        title={editingDest ? 'Edit Destination' : 'Add Tourist Destination'}
      >
        <form onSubmit={handleSaveDest} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Destination / City Name">
              {(id) => (
                <input id={id} required value={destForm.name} onChange={(e) => setDestForm((p) => ({ ...p, name: e.target.value }))} className={fieldClass} />
              )}
            </Field>
            <Field label="Province">
              {(id) => (
                <input id={id} value={destForm.province} onChange={(e) => setDestForm((p) => ({ ...p, province: e.target.value }))} className={fieldClass} />
              )}
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Region">
              {(id) => (
                <Dropdown id={id} value={destForm.region} onChange={(e) => setDestForm((p) => ({ ...p, region: e.target.value as DestinationItem['region'] }))} className={selectClass}>
                  {withCurrent(REGIONS, destForm.region).map((r) => <option key={r} value={r}>{r}</option>)}
                </Dropdown>
              )}
            </Field>
            <Field label="Visibility Status">
              {(id) => (
                <Dropdown id={id} value={destForm.status} onChange={(e) => setDestForm((p) => ({ ...p, status: e.target.value as 'Active' | 'Hidden' }))} className={selectClass}>
                  {withCurrent<DestinationItem['status']>(['Active', 'Hidden'], destForm.status).map((s) => <option key={s} value={s}>{s}</option>)}
                </Dropdown>
              )}
            </Field>
          </div>
          <Field label="Description">
            {(id) => (
              <textarea id={id} rows={3} value={destForm.highlights} onChange={(e) => setDestForm((p) => ({ ...p, highlights: e.target.value }))} className={fieldClass} />
            )}
          </Field>
          <label className={checkLabelClass}>
            <input type="checkbox" checked={destForm.featured} onChange={(e) => setDestForm((p) => ({ ...p, featured: e.target.checked }))} className={checkClass} />
            <span>Mark as featured in the admin panel</span>
          </label>
          <FormActions onCancel={() => setDestModalOpen(false)} busy={busy} label={editingDest ? 'Save Destination' : 'Add Destination'} />
        </form>
      </Modal>

      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? 'Edit Catalog Category' : 'Add Catalog Category'}
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Category Scope">
              {(id) => (
                <Dropdown id={id} value={catForm.scope} onChange={(e) => setCatForm((p) => ({ ...p, scope: e.target.value as CatalogCategoryItem['scope'] }))} className={selectClass}>
                  {withCurrent(SCOPES, catForm.scope).map((s) => <option key={s} value={s}>{s}</option>)}
                </Dropdown>
              )}
            </Field>
            <Field label="Category Name">
              {(id) => (
                <input id={id} required value={catForm.name} onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))} className={fieldClass} />
              )}
            </Field>
          </div>
          <Field label="Description">
            {(id) => (
              <textarea id={id} rows={3} value={catForm.description} onChange={(e) => setCatForm((p) => ({ ...p, description: e.target.value }))} className={fieldClass} />
            )}
          </Field>
          <label className={checkLabelClass}>
            <input type="checkbox" checked={catForm.active} onChange={(e) => setCatForm((p) => ({ ...p, active: e.target.checked }))} className={checkClass} />
            <span>Category is active for listings</span>
          </label>
          <FormActions onCancel={() => setCatModalOpen(false)} busy={busy} label={editingCat ? 'Save Category' : 'Add Category'} />
        </form>
      </Modal>

      <Modal
        open={Boolean(editingTpl)}
        onClose={() => setEditingTpl(null)}
        title={canManageSettings ? 'Edit Automated Email Template' : 'Automated Email Template'}
        subtitle={editingTpl?.name}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveEmailTemplate} className="space-y-4">
          <Field label="Email Subject">
            {(id) => (
              <input id={id} required maxLength={200} readOnly={!canManageSettings} value={tplForm.subject} onChange={(e) => setTplForm((p) => ({ ...p, subject: e.target.value }))} className={fieldClass} />
            )}
          </Field>
          <Field label="Email Body" hint={`${tplForm.body.length} / 1900 characters`}>
            {(id) => (
              <textarea id={id} ref={tplBodyRef} rows={10} required maxLength={1900} readOnly={!canManageSettings} value={tplForm.body} onChange={(e) => setTplForm((p) => ({ ...p, body: e.target.value }))} className={fieldClass} />
            )}
          </Field>
          <div className="space-y-2">
            <p className={hintClass}>
              {canManageSettings ? 'Click a placeholder to insert it into the body. Placeholders also work in the subject.' : 'Supported placeholders:'}
              {editingTpl?.id === 'confirmation' && ` Avoid ${token('balance')} and ${token('note')} here, because automatic confirmation emails leave them unfilled.`}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PLACEHOLDERS.map(([k, desc]) => canManageSettings ? (
                <button key={k} type="button" title={desc} onClick={() => insertPlaceholder(k)} className={`${chipClass} font-mono hover:text-teal-700 dark:hover:text-teal-400 cursor-pointer`}>
                  {token(k)}
                </button>
              ) : (
                <code key={k} title={desc} className={`${chipClass} font-mono`}>{token(k)}</code>
              ))}
            </div>
          </div>
          <FormActions onCancel={() => setEditingTpl(null)} busy={busy} readOnly={!canManageSettings} label="Save Template" />
        </form>
      </Modal>
    </div>
  );
}
