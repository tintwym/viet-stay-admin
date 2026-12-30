import React, { useMemo, useRef, useState } from 'react';
import { ComboInput, Dropdown } from '@/components/ui/dropdown';
import {
  AlertTriangle,
  Award,
  Bell,
  Briefcase,
  CalendarDays,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  CreditCard,
  Eye,
  FileCheck,
  FileText,
  Film,
  ImagePlus,
  List,
  MapPin,
  Pencil,
  Plus,
  Send,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { editsTranslated, editsTranslatedList, guessHub, HUBS, TRANSLATION_HINT, TRIP_CATEGORIES } from '@/components/ws/catalog';
import { movedFrom, movingBookings, setSchedule } from '@/components/ws/ops';
import { MANUAL_PAYMENTS } from '@/lib/payment-methods';
import { api, label as wsLabel, type Doc } from '@/lib/ws/core';
import { scheduleConflicts } from '@/lib/ws/model';
import { useAdminStore } from '../../context/AdminStoreContext';
import { TRANSFER } from '../../data/map';
import type {
  GuideAvailabilitySlot,
  GuideCredentialDoc,
  GuidePayoutRecord,
  GuideVerification,
  TourGuide,
  Transportation,
  TripItineraryDay,
  TripPackage,
  TripSchedule,
  VehicleAvailabilitySlot,
  VehicleDocumentRecord,
  VehicleMaintenanceRecord,
  VehiclePricing,
  VehicleTransferRecord,
} from '../../types/admin';
import { dayFromNow, exportToCsv, formatCurrency, formatShortDate, numOr, shortId as compactId } from '../../utils/csv';
import {
  EmptyState,
  FilterTabs,
  inputClass,
  labelClass,
  MediaThumb,
  Modal,
  ModuleHeader,
  StatusText,
} from '../ui/SharedUI';

const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
const DOC_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
const VIDEO_ACCEPT = 'video/mp4';
const PAYMENT_METHODS: GuidePayoutRecord['method'][] = [
  'Bank Transfer',
  'Credit Card',
  'Debit Card',
  'MMQR',
  'E-wallet',
  'Cash',
  'Other',
];

const isMediaUrl = (url: string) => /^(https?:\/\/|\/)/.test(url.trim());
const MEDIA_URL_ERROR = 'Enter a full link starting with https://';
const isVideoFile = (url: string) => url.startsWith('/media/') || /\.mp4($|\?)/i.test(url);
const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const splitList = (text: string, sep: string) =>
  text
    .split(sep)
    .map((s) => s.trim())
    .filter(Boolean);
const uniq = (...groups: (string | undefined)[][]) =>
  Array.from(new Set(groups.flat().filter((v): v is string => Boolean(v))));
const joinParts = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
/** Optional numbers are shown as an empty input when unset. */
const optNum = (v?: number) => (v ? String(v) : '');
const intOr = (v: string, fallback = 0) => Math.round(numOr(v, fallback));

/** Shortens generated IDs for display; slug-based trip IDs keep their slug. */
function shortId(id: string): string {
  if (/^(tour|package):/.test(id)) return id.slice(id.indexOf(':') + 1);
  const stored = /^([a-z]{1,5})_([0-9a-f]{16})$/i.exec(id);
  return stored ? `${stored[1]}-${stored[2].slice(0, 6)}`.toUpperCase() : compactId(id);
}
const idMatches = (id: string, q: string) => id.toLowerCase().includes(q) || shortId(id).toLowerCase().includes(q);

/** Keeps only the fields of an edit that differ from the stored record. */
function changedOnly<T extends object>(next: Partial<T>, prev: Partial<T>): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(next) as (keyof T)[]) {
    if (JSON.stringify(next[k]) !== JSON.stringify(prev[k])) out[k] = next[k];
  }
  return out;
}

const isOpenSchedule = (s: TripSchedule) =>
  s.status !== 'Cancelled' && s.status !== 'Completed' && s.departureDate >= dayFromNow(0);

/** Runs one mutation at a time so double clicks cannot create duplicates. */
function useSubmit() {
  const { saving, notify } = useAdminStore();
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const submit = async (job: () => Promise<boolean>): Promise<boolean> => {
    if (lock.current) return false;
    lock.current = true;
    setPending(true);
    try {
      return await job();
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  const invalid = (text: string) => notify(text, 'error');
  return { submit, busy: pending || saving, invalid };
}

function DocThumb({ url, title, onOpen }: { url?: string; title: string; onOpen: (url: string) => void }) {
  const box =
    'w-12 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0';
  if (!url) {
    return (
      <div className={`${box} text-slate-500`}>
        <FileCheck className="w-4 h-4" />
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(url)}
      title={`Open ${title}`}
      aria-label={`Open ${title}`}
      className={`${box} text-teal-700 dark:text-teal-400 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer`}
    >
      <Eye className="w-4 h-4" />
    </button>
  );
}

type TripInput = Partial<TripPackage> & { hub?: string };
const hubHint = (hub: string) =>
  hub ? 'The region filter this tour appears under on the website.' : 'Without a region, this tour is hidden when guests filter by region.';

const categoryLabel = (c: string) => (c === 'Food' ? 'Food & Culinary' : c);
const PACKAGE_CATEGORIES: TripPackage['category'][] = TRIP_CATEGORIES.map(categoryLabel);

type PricingInput = { adult: string; child: string; group: string; minGroup: string; minPax: string; maxPax: string };

function parsePricing(v: PricingInput) {
  if (v.adult.trim() === '') return 'Enter the adult price';
  const adult = numOr(v.adult, -1);
  const child = numOr(v.child);
  const group = numOr(v.group);
  const minGroup = intOr(v.minGroup);
  const minPax = intOr(v.minPax, 1);
  const maxPax = intOr(v.maxPax);
  if (adult < 0 || child < 0 || group < 0) return 'Prices cannot be negative';
  if (minGroup !== 0 && minGroup < 2) return 'The group rate must start from at least 2 people';
  if (minPax < 1) return 'Minimum participants must be at least 1';
  if (maxPax < 0) return 'Maximum participants cannot be negative';
  if (maxPax > 0 && minPax > maxPax) return 'Minimum participants cannot exceed the maximum';
  return {
    pricePerGuest: adult,
    pricing: { adultPrice: adult, childPrice: child, groupPrice: group, minGroupForDiscount: minGroup || undefined },
    minParticipants: minPax,
    maxGroupSize: maxPax,
  };
}

const pricingOf = (p: TripPackage) => ({
  pricePerGuest: p.pricing?.adultPrice ?? p.pricePerGuest,
  pricing: {
    adultPrice: p.pricing?.adultPrice ?? p.pricePerGuest,
    childPrice: p.pricing?.childPrice ?? 0,
    groupPrice: p.pricing?.groupPrice ?? 0,
    minGroupForDiscount: p.pricing?.minGroupForDiscount || undefined,
  },
  minParticipants: p.minParticipants || 1,
  maxGroupSize: p.maxGroupSize || 0,
});

const STANDARD_INCLUSIONS = [
  'Meals',
  'Accommodation',
  'Entrance Tickets',
  'Guided Activities',
  'Airport / Hotel Transfers',
  'Local Tour Guide',
  'Equipment Rental',
];

const STANDARD_EXCLUSIONS = [
  'Personal Expenses',
  'Optional Activities',
  'Travel Insurance',
  'Domestic / International Flights',
  'Alcoholic Beverages',
  'Gratuities & Tips',
];

type PackageDetailTab = 'overview' | 'media' | 'pricing-inclusions' | 'itinerary';

export function TripPackageManagementView() {
  const { state, ws, upload, hasPermission, addTripPackage, approveTripPackage, updateTripPackage } =
    useAdminStore();
  const { submit, busy, invalid } = useSubmit();
  const categories = useMemo(
    () =>
      uniq(
        PACKAGE_CATEGORIES,
        state.catalogCategories
          .filter((c) => c.scope === 'Trip Package' && c.active)
          .map((c) => categoryLabel(c.name)),
      ),
    [state.catalogCategories],
  );
  const currency = state.settings.currency;
  const canWrite = hasPermission('write');
  const canApprove = hasPermission('approve');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'Published' | 'Draft' | 'Pending Approval' | 'Inactive' | 'Suspended' | 'Featured'
  >('ALL');
  const [addOpen, setAddOpen] = useState(false);

  // Create Package form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [highlightsText, setHighlightsText] = useState('');
  const [category, setCategory] = useState<TripPackage['category']>('Sightseeing');
  const [destination, setDestination] = useState('');
  const [hubChoice, setHubChoice] = useState<string | null>(null);
  const hub = hubChoice ?? guessHub(destination);
  const [locationsText, setLocationsText] = useState('');
  const [days, setDays] = useState('3');
  const [nights, setNights] = useState('2');
  const [adultPrice, setAdultPrice] = useState('');
  const [childPrice, setChildPrice] = useState('');
  const [groupPrice, setGroupPrice] = useState('');
  const [minGroupDiscount, setMinGroupDiscount] = useState('');
  const [minParticipants, setMinParticipants] = useState('1');
  const [maxGroup, setMaxGroup] = useState('12');
  const [meetingPoint, setMeetingPoint] = useState('');
  const [departureLocation, setDepartureLocation] = useState('');
  const [cancellationPolicy, setCancellationPolicy] = useState('');
  const [newPackageStatus, setNewPackageStatus] =
    useState<NonNullable<TripPackage['packageStatus']>>('Draft');
  const [newFeatured, setNewFeatured] = useState(false);
  const [newCoverUrl, setNewCoverUrl] = useState('');

  // Edit Package modal state
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editHighlightsText, setEditHighlightsText] = useState('');
  const [editCategory, setEditCategory] = useState<TripPackage['category']>('Adventure');
  const [editDestination, setEditDestination] = useState('');
  const [editHub, setEditHub] = useState('');
  const editRecord = editingPkgId ? ws.m.trips.find((t) => t.id === editingPkgId) : undefined;
  const editCore = editRecord?.core;
  const canEditHub = editRecord?.kind === 'tour';
  const [editLocationsText, setEditLocationsText] = useState('');
  const [editDays, setEditDays] = useState('3');
  const [editNights, setEditNights] = useState('2');
  const [editAdultPrice, setEditAdultPrice] = useState('');
  const [editChildPrice, setEditChildPrice] = useState('');
  const [editGroupPrice, setEditGroupPrice] = useState('');
  const [editMinGroupDiscount, setEditMinGroupDiscount] = useState('');
  const [editMinParticipants, setEditMinParticipants] = useState('2');
  const [editMaxGroup, setEditMaxGroup] = useState('12');
  const [editMeetingPoint, setEditMeetingPoint] = useState('');
  const [editDepartureLocation, setEditDepartureLocation] = useState('');
  const [editCancellationPolicy, setEditCancellationPolicy] = useState('');
  const [editPackageStatus, setEditPackageStatus] =
    useState<NonNullable<TripPackage['packageStatus']>>('Published');
  const [editFeatured, setEditFeatured] = useState(false);

  // Inspect / Manage Package modal state
  const [selectedPkgId, setSelectedPkgId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<PackageDetailTab>('overview');

  // Detail modal local editors
  const [approvalFeedback, setApprovalFeedback] = useState('');
  const [detailPolicy, setDetailPolicy] = useState('');
  const [detailMeetingPoint, setDetailMeetingPoint] = useState('');
  const [detailDepartureLocation, setDetailDepartureLocation] = useState('');
  const [newHighlightInput, setNewHighlightInput] = useState('');
  const [newLocationInput, setNewLocationInput] = useState('');

  const [newPhotoUrl, setNewPhotoUrl] = useState('');
  const [replacingPhotoIdx, setReplacingPhotoIdx] = useState<number | null>(null);
  const [replacePhotoUrl, setReplacePhotoUrl] = useState('');
  const [newVideoUrl, setNewVideoUrl] = useState('');

  const [detailAdultPrice, setDetailAdultPrice] = useState('');
  const [detailChildPrice, setDetailChildPrice] = useState('');
  const [detailGroupPrice, setDetailGroupPrice] = useState('');
  const [detailMinGroupDiscount, setDetailMinGroupDiscount] = useState('');
  const [detailMinPax, setDetailMinPax] = useState('');
  const [detailMaxPax, setDetailMaxPax] = useState('');
  const [customInclusion, setCustomInclusion] = useState('');
  const [customExclusion, setCustomExclusion] = useState('');

  const [dayTitle, setDayTitle] = useState('');
  const [dayActivities, setDayActivities] = useState('');
  const [dayMeals, setDayMeals] = useState('');
  const [dayAccommodation, setDayAccommodation] = useState('');

  const selectedPkg = useMemo(
    () => state.tripPackages.find((p) => p.id === selectedPkgId) ?? null,
    [state.tripPackages, selectedPkgId],
  );

  const getEffectiveStatus = (p: TripPackage): NonNullable<TripPackage['packageStatus']> => {
    if (p.packageStatus) return p.packageStatus;
    if (p.approvalStatus === 'Active') return 'Published';
    if (p.approvalStatus === 'Draft' || p.approvalStatus === 'Pending Approval') return 'Draft';
    return 'Inactive';
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.tripPackages.filter((p) => {
      const effectiveStatus = getEffectiveStatus(p);
      if (statusFilter === 'Featured') {
        if (!p.featured) return false;
      } else if (statusFilter === 'Pending Approval') {
        if (p.approvalStatus !== 'Pending Approval') return false;
      } else if (statusFilter !== 'ALL' && effectiveStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.destination.toLowerCase().includes(q) ||
        (p.locations ?? []).some((loc) => loc.toLowerCase().includes(q)) ||
        p.category.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [state.tripPackages, search, statusFilter]);

  const openDetailModal = (p: TripPackage, tab: PackageDetailTab = 'overview') => {
    setSelectedPkgId(p.id);
    setDetailTab(tab);
    setApprovalFeedback(p.approvalNote ?? '');
    setDetailPolicy(p.cancellationPolicy ?? '');
    setDetailMeetingPoint(p.meetingPoint ?? '');
    setDetailDepartureLocation(p.departureLocation ?? '');
    setNewHighlightInput('');
    setNewLocationInput('');
    setNewPhotoUrl('');
    setReplacingPhotoIdx(null);
    setReplacePhotoUrl('');
    setNewVideoUrl('');
    setDetailAdultPrice(String(p.pricing?.adultPrice ?? p.pricePerGuest));
    setDetailChildPrice(optNum(p.pricing?.childPrice));
    setDetailGroupPrice(optNum(p.pricing?.groupPrice));
    setDetailMinGroupDiscount(optNum(p.pricing?.minGroupForDiscount));
    setDetailMinPax(String(p.minParticipants || 1));
    setDetailMaxPax(optNum(p.maxGroupSize));
    setCustomInclusion('');
    setCustomExclusion('');
    setDayTitle('');
    setDayActivities('');
    setDayMeals('');
    setDayAccommodation('');
  };

  const openEditModal = (p: TripPackage) => {
    setEditingPkgId(p.id);
    setEditTitle(p.title);
    setEditDescription(p.description ?? '');
    setEditHighlightsText((p.highlights ?? []).join('\n'));
    setEditCategory(p.category);
    setEditDestination(p.destination);
    setEditHub(ws.m.trips.find((t) => t.id === p.id)?.core?.baseCity ?? '');
    setEditLocationsText((p.locations ?? []).join(', '));
    setEditDays(String(p.durationDays));
    setEditNights(String(p.durationNights));
    setEditAdultPrice(String(p.pricing?.adultPrice ?? p.pricePerGuest));
    setEditChildPrice(optNum(p.pricing?.childPrice));
    setEditGroupPrice(optNum(p.pricing?.groupPrice));
    setEditMinGroupDiscount(optNum(p.pricing?.minGroupForDiscount));
    setEditMinParticipants(String(p.minParticipants || 1));
    setEditMaxGroup(optNum(p.maxGroupSize));
    setEditMeetingPoint(p.meetingPoint ?? '');
    setEditDepartureLocation(p.departureLocation ?? '');
    setEditCancellationPolicy(p.cancellationPolicy ?? '');
    setEditPackageStatus(getEffectiveStatus(p));
    setEditFeatured(Boolean(p.featured));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const prev = state.tripPackages.find((p) => p.id === editingPkgId);
    if (!prev) return;
    if (!editTitle.trim() || !editDestination.trim()) return invalid('Enter a title and destination');
    if (!editDescription.trim()) return invalid('Enter a description');
    const priced = parsePricing({
      adult: editAdultPrice,
      child: editChildPrice,
      group: editGroupPrice,
      minGroup: editMinGroupDiscount,
      minPax: editMinParticipants,
      maxPax: editMaxGroup,
    });
    if (typeof priced === 'string') return invalid(priced);
    const durationDays = intOr(editDays);
    if (durationDays < 1) return invalid('Duration must be at least 1 day');

    const before: Partial<TripPackage> = {
      title: prev.title,
      description: prev.description ?? '',
      highlights: prev.highlights ?? [],
      category: prev.category,
      destination: prev.destination,
      locations: prev.locations ?? [],
      durationDays: prev.durationDays,
      durationNights: prev.durationNights,
      ...pricingOf(prev),
      meetingPoint: prev.meetingPoint ?? '',
      departureLocation: prev.departureLocation ?? '',
      cancellationPolicy: prev.cancellationPolicy ?? '',
      packageStatus: getEffectiveStatus(prev),
      featured: Boolean(prev.featured),
    };
    const patch: TripInput = changedOnly<TripPackage>(
      {
        title: editTitle.trim(),
        description: editDescription.trim(),
        highlights:
          editHighlightsText === (prev.highlights ?? []).join('\n')
            ? before.highlights
            : splitList(editHighlightsText, '\n'),
        category: editCategory,
        destination: editDestination.trim(),
        locations:
          editLocationsText === (prev.locations ?? []).join(', ')
            ? before.locations
            : splitList(editLocationsText, ','),
        durationDays,
        durationNights: Math.max(0, intOr(editNights)),
        ...priced,
        meetingPoint: editMeetingPoint.trim(),
        departureLocation: editDepartureLocation.trim(),
        cancellationPolicy: editCancellationPolicy.trim(),
        packageStatus: editPackageStatus,
        featured: editFeatured,
      },
      before,
    );

    if (canEditHub && editHub !== (editCore?.baseCity ?? '')) patch.hub = editHub;
    if (Object.keys(patch).length > 0 && !(await submit(() => updateTripPackage(prev.id, patch)))) return;

    if (selectedPkgId === prev.id) {
      setDetailAdultPrice(String(priced.pricePerGuest));
      setDetailChildPrice(optNum(priced.pricing.childPrice));
      setDetailGroupPrice(optNum(priced.pricing.groupPrice));
      setDetailMinGroupDiscount(optNum(priced.pricing.minGroupForDiscount));
      setDetailMinPax(String(priced.minParticipants));
      setDetailMaxPax(optNum(priced.maxGroupSize));
      setDetailMeetingPoint(editMeetingPoint.trim());
      setDetailDepartureLocation(editDepartureLocation.trim());
      setDetailPolicy(editCancellationPolicy.trim());
    }
    setEditingPkgId(null);
  };

  const handleExport = () => {
    exportToCsv(
      'an-viet-trip-packages.csv',
      [
        { key: 'id', label: 'Package ID', accessor: (p) => p.id },
        { key: 'title', label: 'Package Title', accessor: (p) => p.title },
        { key: 'category', label: 'Category', accessor: (p) => p.category },
        { key: 'destination', label: 'Destination', accessor: (p) => p.destination },
        { key: 'locations', label: 'Locations', accessor: (p) => (p.locations ?? []).join('; ') },
        { key: 'duration', label: 'Duration', accessor: (p) => `${p.durationDays}D/${p.durationNights}N` },
        { key: 'adultPrice', label: 'Adult Price (USD)', accessor: (p) => p.pricing?.adultPrice ?? p.pricePerGuest },
        { key: 'childPrice', label: 'Child Price (USD)', accessor: (p) => p.pricing?.childPrice || '' },
        { key: 'groupPrice', label: 'Group Price (USD)', accessor: (p) => p.pricing?.groupPrice || '' },
        { key: 'minParticipants', label: 'Min Participants', accessor: (p) => p.minParticipants || 1 },
        { key: 'maxGroupSize', label: 'Max Participants', accessor: (p) => p.maxGroupSize || 'Unlimited' },
        { key: 'meetingPoint', label: 'Meeting Point', accessor: (p) => p.meetingPoint ?? '' },
        { key: 'featured', label: 'Featured', accessor: (p) => (p.featured ? 'Yes' : 'No') },
        { key: 'approvalStatus', label: 'Approval', accessor: (p) => p.approvalStatus },
        { key: 'packageStatus', label: 'Status', accessor: (p) => getEffectiveStatus(p) },
      ],
      filtered,
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !destination.trim()) return invalid('Enter a title and destination');
    if (!description.trim()) return invalid('Enter a description');
    const priced = parsePricing({
      adult: adultPrice,
      child: childPrice,
      group: groupPrice,
      minGroup: minGroupDiscount,
      minPax: minParticipants,
      maxPax: maxGroup,
    });
    if (typeof priced === 'string') return invalid(priced);
    const durationDays = intOr(days);
    if (durationDays < 1) return invalid('Duration must be at least 1 day');
    const cover = newCoverUrl.trim();
    if (cover && !isMediaUrl(cover)) return invalid(MEDIA_URL_ERROR);

    const input: TripInput = {
      title: title.trim(),
      description: description.trim(),
      highlights: splitList(highlightsText, '\n'),
      destination: destination.trim(),
      hub,
      locations: splitList(locationsText, ','),
      durationDays,
      durationNights: Math.max(0, intOr(nights)),
      ...priced,
      category,
      inclusions: [],
      exclusions: [],
      itinerary: [],
      meetingPoint: meetingPoint.trim(),
      departureLocation: departureLocation.trim(),
      cancellationPolicy: cancellationPolicy.trim(),
      packageStatus: newPackageStatus,
      featured: newFeatured,
      images: cover ? [cover] : [],
      videos: [],
    };
    const ok = await submit(() => addTripPackage(input));
    if (!ok) return;
    setTitle('');
    setDescription('');
    setHighlightsText('');
    setDestination('');
    setHubChoice(null);
    setLocationsText('');
    setAdultPrice('');
    setChildPrice('');
    setGroupPrice('');
    setMinGroupDiscount('');
    setMeetingPoint('');
    setDepartureLocation('');
    setCancellationPolicy('');
    setNewCoverUrl('');
    setNewFeatured(false);
    setAddOpen(false);
  };

  // Detail modal helpers
  const savePkg = (patch: Partial<TripPackage>) =>
    selectedPkg ? submit(() => updateTripPackage(selectedPkg.id, patch)) : Promise.resolve(false);

  const handleSaveLogistics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg) return;
    const patch = changedOnly<TripPackage>(
      {
        meetingPoint: detailMeetingPoint.trim(),
        departureLocation: detailDepartureLocation.trim(),
        cancellationPolicy: detailPolicy.trim(),
      },
      {
        meetingPoint: selectedPkg.meetingPoint ?? '',
        departureLocation: selectedPkg.departureLocation ?? '',
        cancellationPolicy: selectedPkg.cancellationPolicy ?? '',
      },
    );
    if (Object.keys(patch).length > 0) await savePkg(patch);
  };

  const handleAddHighlight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg || !newHighlightInput.trim()) return;
    if (await savePkg({ highlights: [...(selectedPkg.highlights ?? []), newHighlightInput.trim()] }))
      setNewHighlightInput('');
  };

  const handleRemoveHighlight = (idx: number) => {
    if (!selectedPkg) return;
    void savePkg({ highlights: (selectedPkg.highlights ?? []).filter((_, i) => i !== idx) });
  };

  const handleAddLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg || !newLocationInput.trim()) return;
    const loc = newLocationInput.trim();
    const current = selectedPkg.locations ?? [];
    if (current.includes(loc) || (await savePkg({ locations: [...current, loc] }))) setNewLocationInput('');
  };

  const handleRemoveLocation = (loc: string) => {
    if (!selectedPkg) return;
    void savePkg({ locations: (selectedPkg.locations ?? []).filter((item) => item !== loc) });
  };

  const handleUploadPhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPkg) return;
    const url = await upload(file);
    if (url) await updateTripPackage(selectedPkg.id, { images: [...(selectedPkg.images ?? []), url] });
  };

  const handleAddPhotoUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = newPhotoUrl.trim();
    if (!selectedPkg || !url) return;
    if (!isMediaUrl(url)) return invalid(MEDIA_URL_ERROR);
    if (await savePkg({ images: [...(selectedPkg.images ?? []), url] })) setNewPhotoUrl('');
  };

  const handleSetCoverPhoto = (idx: number) => {
    if (!selectedPkg) return;
    const arr = [...(selectedPkg.images ?? [])];
    if (idx <= 0 || idx >= arr.length) return;
    const [chosen] = arr.splice(idx, 1);
    void savePkg({ images: [chosen, ...arr] });
  };

  const handleSaveReplacePhoto = async (idx: number) => {
    const url = replacePhotoUrl.trim();
    if (!selectedPkg || !url) return;
    if (!isMediaUrl(url)) return invalid(MEDIA_URL_ERROR);
    const next = (selectedPkg.images ?? []).map((img, i) => (i === idx ? url : img));
    if (!(await savePkg({ images: next }))) return;
    setReplacingPhotoIdx(null);
    setReplacePhotoUrl('');
  };

  const handleDeletePhoto = async (idx: number) => {
    if (!selectedPkg) return;
    const next = (selectedPkg.images ?? []).filter((_, i) => i !== idx);
    if (next.length === 0) return invalid('A package needs one photo. Use Update to replace it.');
    if (await ws.confirm('Delete this photo?', 'Delete')) await savePkg({ images: next });
  };

  const handleUploadVideoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPkg) return;
    const url = await upload(file);
    if (url) await updateTripPackage(selectedPkg.id, { videos: [...(selectedPkg.videos ?? []), url] });
  };

  const handleAddVideoUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = newVideoUrl.trim();
    if (!selectedPkg || !url) return;
    if (!isMediaUrl(url)) return invalid(MEDIA_URL_ERROR);
    if (await savePkg({ videos: [...(selectedPkg.videos ?? []), url] })) setNewVideoUrl('');
  };

  const handleDeleteVideo = async (idx: number) => {
    if (!selectedPkg) return;
    if (await ws.confirm('Remove this video?', 'Remove'))
      await savePkg({ videos: (selectedPkg.videos ?? []).filter((_, i) => i !== idx) });
  };

  const handleSavePricingAndGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg) return;
    const priced = parsePricing({
      adult: detailAdultPrice,
      child: detailChildPrice,
      group: detailGroupPrice,
      minGroup: detailMinGroupDiscount,
      minPax: detailMinPax,
      maxPax: detailMaxPax,
    });
    if (typeof priced === 'string') return invalid(priced);
    const patch = changedOnly<TripPackage>(priced, pricingOf(selectedPkg));
    if (Object.keys(patch).length > 0) await savePkg(patch);
  };

  const toggleInclusion = (item: string) => {
    if (!selectedPkg) return;
    const current = selectedPkg.inclusions ?? [];
    void savePkg({
      inclusions: current.includes(item) ? current.filter((x) => x !== item) : [...current, item],
    });
  };

  const handleAddCustomInclusion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg || !customInclusion.trim()) return;
    const val = customInclusion.trim();
    const current = selectedPkg.inclusions ?? [];
    if (current.includes(val) || (await savePkg({ inclusions: [...current, val] }))) setCustomInclusion('');
  };

  const toggleExclusion = (item: string) => {
    if (!selectedPkg) return;
    const current = selectedPkg.exclusions ?? [];
    void savePkg({
      exclusions: current.includes(item) ? current.filter((x) => x !== item) : [...current, item],
    });
  };

  const handleAddCustomExclusion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg || !customExclusion.trim()) return;
    const val = customExclusion.trim();
    const current = selectedPkg.exclusions ?? [];
    if (current.includes(val) || (await savePkg({ exclusions: [...current, val] }))) setCustomExclusion('');
  };

  // Tour itinerary days without a title are dropped when saved.
  const keptDays = (rows: TripItineraryDay[]) =>
    selectedPkg?.id.startsWith('tour:')
      ? rows.map((d, i) => (d.title.trim() ? d : { ...d, title: `Day ${i + 1}` }))
      : rows;

  const handleAddItineraryDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg) return;
    if (!dayTitle.trim() || !dayActivities.trim()) return invalid('Enter a day title and activities');
    const current = selectedPkg.itinerary ?? [];
    const entry: TripItineraryDay = {
      day: current.length + 1,
      title: dayTitle.trim(),
      activities: dayActivities.trim(),
      meals: dayMeals.trim() || undefined,
      accommodation: dayAccommodation.trim() || undefined,
    };
    if (!(await savePkg({ itinerary: [...keptDays(current), entry] }))) return;
    setDayTitle('');
    setDayActivities('');
    setDayMeals('');
    setDayAccommodation('');
  };

  const handleRemoveItineraryDay = async (dayNum: number) => {
    if (!selectedPkg) return;
    if (!(await ws.confirm(`Delete day ${dayNum} from the itinerary?`, 'Delete'))) return;
    const remaining = (selectedPkg.itinerary ?? [])
      .filter((d) => d.day !== dayNum)
      .map((d, idx) => ({ ...d, day: idx + 1 }));
    await savePkg({ itinerary: keptDays(remaining) });
  };

  const showTranslationHint =
    !!editCore &&
    (editsTranslated([editCore.title, editTitle], [editCore.summary, editDescription], [editCore.region, editDestination]) ||
      editsTranslatedList(editCore.highlights, splitList(editHighlightsText, '\n')));

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Trip Package"
        description="Manage travel packages, categories, locations, photos & videos, pricing tiers, inclusions, itineraries, and publishing."
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search package, destination, category, or ID..."
        onExportCsv={handleExport}
        primaryActionLabel="Create Package"
        primaryActionDisabled={!canWrite}
        onPrimaryAction={() => setAddOpen(true)}
        extraFilters={
          <FilterTabs
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'ALL', label: 'All', count: state.tripPackages.length },
              {
                value: 'Published',
                label: 'Published',
                count: state.tripPackages.filter((p) => getEffectiveStatus(p) === 'Published')
                  .length,
              },
              {
                value: 'Draft',
                label: 'Draft',
                count: state.tripPackages.filter((p) => getEffectiveStatus(p) === 'Draft').length,
              },
              {
                value: 'Pending Approval',
                label: 'Pending Approval',
                count: state.tripPackages.filter((p) => p.approvalStatus === 'Pending Approval')
                  .length,
              },
              {
                value: 'Inactive',
                label: 'Inactive',
                count: state.tripPackages.filter((p) => getEffectiveStatus(p) === 'Inactive')
                  .length,
              },
              {
                value: 'Suspended',
                label: 'Suspended',
                count: state.tripPackages.filter((p) => getEffectiveStatus(p) === 'Suspended')
                  .length,
              },
              {
                value: 'Featured',
                label: 'Featured',
                count: state.tripPackages.filter((p) => p.featured).length,
              },
            ]}
          />
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="No trip packages found"
          description="No packages match your current filter. Create a new travel package to get started."
          actionLabel="Create Package"
          onAction={canWrite ? () => setAddOpen(true) : undefined}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Trip Package</th>
                  <th className="py-3 px-4 whitespace-nowrap">Category & Locations</th>
                  <th className="py-3 px-4 whitespace-nowrap">Duration & Group</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Adult / Child / Group</th>
                  <th className="py-3 px-4 whitespace-nowrap">Approval</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => {
                  const thumb = p.images?.[0] ?? p.imageUrl;
                  const effectiveStatus = getEffectiveStatus(p);
                  const adult = p.pricing?.adultPrice ?? p.pricePerGuest;
                  const child = p.pricing?.childPrice ?? 0;
                  const group = p.pricing?.groupPrice ?? 0;
                  const minPax = p.minParticipants || 1;

                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[230px]">
                          <MediaThumb src={thumb} alt={p.title} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {p.title}
                              </p>
                              {p.featured && (
                                <Star
                                  className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0"
                                  aria-label="Featured package"
                                />
                              )}
                            </div>
                            <p className="text-xs text-slate-500 truncate">
                              {joinParts(shortId(p.id), p.destination)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {p.category}
                        </div>
                        <div className="text-xs text-slate-500 truncate max-w-[210px]">
                          {(p.locations ?? []).join(', ')}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                          {p.durationDays}D / {p.durationNights}N
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {p.maxGroupSize > 0 ? `${minPax}–${p.maxGroupSize} pax` : `${minPax}+ pax (unlimited)`} · {(p.itinerary ?? []).length} day plan
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {formatCurrency(adult, currency)} adult
                        </div>
                        <div className="text-xs text-slate-500">
                          {child > 0 ? formatCurrency(child, currency) : '—'} child ·{' '}
                          {group > 0 ? formatCurrency(group, currency) : '—'} grp
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <StatusText status={p.approvalStatus} />
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <StatusText status={effectiveStatus} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetailModal(p, 'overview')}
                            title="Inspect & manage package details, media, pricing & itinerary"
                            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              title="Edit package"
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => updateTripPackage(p.id, { featured: !p.featured })}
                              title={
                                p.featured ? 'Remove from featured packages' : 'Feature package'
                              }
                              className={`p-1.5 rounded-md cursor-pointer ${
                                p.featured
                                  ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                                  : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <Star className={`w-4 h-4 ${p.featured ? 'fill-amber-400' : ''}`} />
                            </button>
                          )}
                          {p.approvalStatus === 'Pending Approval' && canApprove && (
                            <>
                              <button
                                type="button"
                                onClick={() => approveTripPackage(p.id, true)}
                                title="Approve submission"
                                className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => approveTripPackage(p.id, false)}
                                title="Reject submission"
                                className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Trip Package Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Create Trip Package"
        subtitle="Add a new travel package with destinations, pricing tiers, capacity, and rules"
        maxWidthClass="max-w-2xl"
      >
        <datalist id="trip-destinations">
          {ws.m.destinations.map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Package Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Phu Quoc Archipelago Sailing"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Package Description</label>
              <textarea
                rows={2}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the journey, experiences, and travel style..."
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Highlights (one per line)</label>
              <textarea
                rows={2}
                value={highlightsText}
                onChange={(e) => setHighlightsText(e.target.value)}
                placeholder="Sunset kayaking in emerald lagoons&#10;Private island seafood barbecue"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Package Category</label>
              <Dropdown
                value={category}
                onChange={(e) => setCategory(e.target.value as TripPackage['category'])}
                className={inputClass}
              >
                {uniq(categories, [category]).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Primary Destination</label>
              <ComboInput
                required
                list="trip-destinations"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g., Phu Quoc Island"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Website Region Filter</label>
              <Dropdown value={hub} onChange={(e) => setHubChoice(e.target.value)} className={inputClass}>
                <option value="">None</option>
                {HUBS.map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </Dropdown>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{hubHint(hub)}</p>
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Locations / Stops (comma-separated)</label>
              <input
                value={locationsText}
                onChange={(e) => setLocationsText(e.target.value)}
                placeholder="e.g., An Thoi Port, Hon Thom, Finger Nail Island"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Duration (Days)</label>
              <input
                type="number"
                min={1}
                required
                value={days}
                onChange={(e) => {
                  setDays(e.target.value);
                  if (e.target.value) setNights(String(Math.max(0, intOr(e.target.value, 1) - 1)));
                }}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Duration (Nights)</label>
              <input
                type="number"
                min={0}
                value={nights}
                onChange={(e) => setNights(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Adult Price (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={adultPrice}
                onChange={(e) => setAdultPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Child Price (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="Optional"
                value={childPrice}
                onChange={(e) => setChildPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Group Price / Person (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="Optional"
                value={groupPrice}
                onChange={(e) => setGroupPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Min Group for Group Rate</label>
              <input
                type="number"
                min={2}
                placeholder="Optional"
                value={minGroupDiscount}
                onChange={(e) => setMinGroupDiscount(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Minimum Participants</label>
              <input
                type="number"
                min={1}
                value={minParticipants}
                onChange={(e) => setMinParticipants(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Maximum Participants</label>
              <input
                type="number"
                min={0}
                placeholder="Unlimited"
                value={maxGroup}
                onChange={(e) => setMaxGroup(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Meeting Point</label>
              <input
                value={meetingPoint}
                onChange={(e) => setMeetingPoint(e.target.value)}
                placeholder="e.g., 28 Hang Gai, Hoan Kiem, Hanoi"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Departure Location</label>
              <input
                value={departureLocation}
                onChange={(e) => setDepartureLocation(e.target.value)}
                placeholder="e.g., Hanoi Old Quarter / Marina Gate"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Cancellation & Refund Policy</label>
              <textarea
                rows={2}
                placeholder="e.g., Free cancellation up to 7 days before departure"
                value={cancellationPolicy}
                onChange={(e) => setCancellationPolicy(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Package Status</label>
              <Dropdown
                value={newPackageStatus}
                onChange={(e) =>
                  setNewPackageStatus(
                    e.target.value as NonNullable<TripPackage['packageStatus']>,
                  )
                }
                className={inputClass}
              >
                <option value="Draft">Draft</option>
                <option value="Published">Published</option>
                <option value="Inactive">Inactive</option>
                <option value="Suspended">Suspended</option>
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Cover Photo URL (optional)</label>
              <input
                value={newCoverUrl}
                onChange={(e) => setNewCoverUrl(e.target.value)}
                placeholder="https://..."
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newFeatured}
                  onChange={(e) => setNewFeatured(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>Promote as Featured Package</span>
              </label>
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
            >
              Save Package
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Trip Package Modal */}
      <Modal
        open={Boolean(editingPkgId)}
        onClose={() => setEditingPkgId(null)}
        title="Edit Trip Package"
        subtitle="Update package details, pricing, group limits, meeting point, and status"
        maxWidthClass="max-w-2xl"
      >
        <datalist id="trip-destinations">
          {ws.m.destinations.map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Package Title</label>
              <input
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Package Description</label>
              <textarea
                rows={2}
                required
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Highlights (one per line)</label>
              <textarea
                rows={2}
                value={editHighlightsText}
                onChange={(e) => setEditHighlightsText(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Package Category</label>
              <Dropdown
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value as TripPackage['category'])}
                className={inputClass}
              >
                {uniq(categories, [editCategory]).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Primary Destination</label>
              <ComboInput
                required
                list="trip-destinations"
                value={editDestination}
                onChange={(e) => setEditDestination(e.target.value)}
                className={inputClass}
              />
            </div>
            {showTranslationHint && (
              <p role="status" className="sm:col-span-2 text-xs text-amber-700 dark:text-amber-400">
                {TRANSLATION_HINT} in the Combos, Translations &amp; Import tab.
              </p>
            )}
            {canEditHub && (
              <div className="sm:col-span-2">
                <label className={labelClass}>Website Region Filter</label>
                <Dropdown value={editHub} onChange={(e) => setEditHub(e.target.value)} className={inputClass}>
                {/* Built-in tours always fall back to their original region. */}
                {!editRecord?.seeded && <option value="">None</option>}
                {HUBS.map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </Dropdown>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{hubHint(editHub)}</p>
              </div>
            )}
            <div className="sm:col-span-2">
              <label className={labelClass}>Locations / Stops (comma-separated)</label>
              <input
                value={editLocationsText}
                onChange={(e) => setEditLocationsText(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Duration (Days)</label>
              <input
                type="number"
                min={1}
                required
                value={editDays}
                onChange={(e) => setEditDays(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Duration (Nights)</label>
              <input
                type="number"
                min={0}
                value={editNights}
                onChange={(e) => setEditNights(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Adult Price (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={editAdultPrice}
                onChange={(e) => setEditAdultPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Child Price (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="Optional"
                value={editChildPrice}
                onChange={(e) => setEditChildPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Group Price / Person (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="Optional"
                value={editGroupPrice}
                onChange={(e) => setEditGroupPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Min Group for Group Rate</label>
              <input
                type="number"
                min={2}
                placeholder="Optional"
                value={editMinGroupDiscount}
                onChange={(e) => setEditMinGroupDiscount(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Minimum Participants</label>
              <input
                type="number"
                min={1}
                value={editMinParticipants}
                onChange={(e) => setEditMinParticipants(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Maximum Participants</label>
              <input
                type="number"
                min={0}
                placeholder="Unlimited"
                value={editMaxGroup}
                onChange={(e) => setEditMaxGroup(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Meeting Point</label>
              <input
                value={editMeetingPoint}
                onChange={(e) => setEditMeetingPoint(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Departure Location</label>
              <input
                value={editDepartureLocation}
                onChange={(e) => setEditDepartureLocation(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Cancellation & Refund Policy</label>
              <textarea
                rows={2}
                value={editCancellationPolicy}
                onChange={(e) => setEditCancellationPolicy(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Package Status</label>
              <Dropdown
                value={editPackageStatus}
                onChange={(e) =>
                  setEditPackageStatus(
                    e.target.value as NonNullable<TripPackage['packageStatus']>,
                  )
                }
                className={inputClass}
              >
                <option value="Draft">Draft</option>
                <option value="Published">Published</option>
                <option value="Inactive">Inactive</option>
                <option value="Suspended">Suspended</option>
              </Dropdown>
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editFeatured}
                  onChange={(e) => setEditFeatured(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>Promote as Featured Package</span>
              </label>
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingPkgId(null)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      {/* Inspect & Manage Trip Package Modal */}
      <Modal
        open={Boolean(selectedPkg)}
        onClose={() => setSelectedPkgId(null)}
        title={selectedPkg ? `${selectedPkg.title} (${shortId(selectedPkg.id)})` : 'Trip Package Details'}
        subtitle={
          selectedPkg
            ? joinParts(
                selectedPkg.category,
                selectedPkg.destination,
                `${selectedPkg.durationDays}D/${selectedPkg.durationNights}N`,
                selectedPkg.createdAt && `Created ${formatShortDate(selectedPkg.createdAt)}`,
              )
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {selectedPkg && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FilterTabs
                value={detailTab}
                onChange={setDetailTab}
                options={[
                  { value: 'overview', label: 'Info, Policy & Status' },
                  {
                    value: 'media',
                    label: 'Photos & Videos',
                    count: (selectedPkg.images?.length ?? 0) + (selectedPkg.videos?.length ?? 0),
                  },
                  { value: 'pricing-inclusions', label: 'Pricing & Inclusions' },
                  {
                    value: 'itinerary',
                    label: 'Itinerary',
                    count: selectedPkg.itinerary?.length ?? 0,
                  },
                ]}
              />
              {canWrite && (
                <button
                  type="button"
                  onClick={() => openEditModal(selectedPkg)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Package</span>
                </button>
              )}
            </div>

            {/* Tab 1: Info, Highlights, Locations, Meeting Point, Policy, Approval, Status & Featured */}
            {detailTab === 'overview' && (
              <div className="space-y-5">
                <div className="space-y-3 pb-4 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <span className="text-slate-500">Description</span>
                    <p className="mt-1 text-slate-800 dark:text-slate-200 leading-relaxed">
                      {selectedPkg.description?.trim() || 'No package description entered yet.'}
                    </p>
                  </div>

                  {/* Highlights */}
                  <div>
                    <span className="text-slate-500">
                      Highlights ({(selectedPkg.highlights ?? []).length})
                    </span>
                    <ul className="mt-1.5 space-y-1">
                      {(selectedPkg.highlights ?? []).map((hl, idx) => (
                        <li
                          key={`${hl}-${idx}`}
                          className="flex items-center justify-between gap-2 text-slate-800 dark:text-slate-200"
                        >
                          <span>· {hl}</span>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => handleRemoveHighlight(idx)}
                              className="text-rose-600 hover:underline cursor-pointer shrink-0"
                            >
                              Remove
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                    {canWrite && (
                      <form onSubmit={handleAddHighlight} className="flex gap-2 mt-2">
                        <input
                          value={newHighlightInput}
                          onChange={(e) => setNewHighlightInput(e.target.value)}
                          placeholder="Add package highlight..."
                          className={inputClass}
                        />
                        <button
                          type="submit"
                          disabled={busy || !newHighlightInput.trim()}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Add Highlight
                        </button>
                      </form>
                    )}
                  </div>

                  {/* Locations */}
                  <div className="pt-2">
                    <span className="text-slate-500">
                      Destination Stops ({(selectedPkg.locations ?? []).length})
                    </span>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {uniq(selectedPkg.locations ?? []).map((loc) => (
                        <div
                          key={loc}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                        >
                          <MapPin className="w-3 h-3 text-teal-700 dark:text-teal-400" />
                          <span>{loc}</span>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => handleRemoveLocation(loc)}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              aria-label={`Remove ${loc}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    {canWrite && (
                      <form onSubmit={handleAddLocation} className="flex gap-2 mt-2">
                        <input
                          value={newLocationInput}
                          onChange={(e) => setNewLocationInput(e.target.value)}
                          placeholder="Add stop or landmark..."
                          className={inputClass}
                        />
                        <button
                          type="submit"
                          disabled={busy || !newLocationInput.trim()}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Add Stop
                        </button>
                      </form>
                    )}
                  </div>
                </div>

                {/* Meeting Point, Departure Location & Cancellation Policy */}
                <form
                  onSubmit={handleSaveLogistics}
                  className="space-y-3 pb-4 border-b border-slate-100 dark:border-slate-800"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Meeting Point</label>
                      <input
                        disabled={!canWrite}
                        value={detailMeetingPoint}
                        onChange={(e) => setDetailMeetingPoint(e.target.value)}
                        placeholder="Exact assembly point for travelers"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Departure Location</label>
                      <input
                        disabled={!canWrite}
                        value={detailDepartureLocation}
                        onChange={(e) => setDetailDepartureLocation(e.target.value)}
                        placeholder="City, port, or terminal"
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={labelClass}>Cancellation & Refund Policy</label>
                    <textarea
                      rows={2}
                      disabled={!canWrite}
                      value={detailPolicy}
                      onChange={(e) => setDetailPolicy(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  {canWrite && (
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                      >
                        Save Meeting Point & Policy
                      </button>
                    </div>
                  )}
                </form>

                {/* Status, Featured Promotion & Operator Submission Approval */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Package Status
                      </span>
                      <StatusText status={getEffectiveStatus(selectedPkg)} />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['Draft', 'Published', 'Inactive', 'Suspended'] as const).map((st) => {
                        const active = getEffectiveStatus(selectedPkg) === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={!canWrite || active}
                            onClick={() =>
                              updateTripPackage(selectedPkg.id, { packageStatus: st })
                            }
                            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-50 ${
                              active
                                ? 'bg-teal-700 border-teal-700 text-white'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Featured Package
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          selectedPkg.featured
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {selectedPkg.featured ? 'Promoted on Website' : 'Standard Listing'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() =>
                        updateTripPackage(selectedPkg.id, { featured: !selectedPkg.featured })
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-40 ${
                        selectedPkg.featured
                          ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${selectedPkg.featured ? 'fill-amber-400 text-amber-500' : ''}`}
                      />
                      <span>
                        {selectedPkg.featured
                          ? 'Remove Featured Promotion'
                          : 'Promote as Featured Package'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Operator Approval Review */}
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Operator Submission Approval
                    </span>
                    <StatusText status={selectedPkg.approvalStatus} />
                  </div>
                  <div>
                    <label className={labelClass}>Approval Note / Rejection Reason</label>
                    <input
                      disabled={!canApprove}
                      value={approvalFeedback}
                      onChange={(e) => setApprovalFeedback(e.target.value)}
                      placeholder="Optional feedback for tour operator..."
                      className={inputClass}
                    />
                  </div>
                  {canApprove && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => approveTripPackage(selectedPkg.id, 'Active', approvalFeedback)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve & Publish</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          approveTripPackage(selectedPkg.id, 'Rejected', approvalFeedback)
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject Submission</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 2: Package Photos & Videos */}
            {detailTab === 'media' && (
              <div className="space-y-6">
                {/* Photos */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Package Photos ({(selectedPkg.images ?? []).length})
                    </h3>
                    {canWrite && (
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Photo</span>
                        <input
                          type="file"
                          accept={IMAGE_ACCEPT}
                          onChange={handleUploadPhotoFile}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>

                  <form onSubmit={handleAddPhotoUrl} className="flex gap-2 mb-4">
                    <input
                      value={newPhotoUrl}
                      disabled={!canWrite}
                      onChange={(e) => setNewPhotoUrl(e.target.value)}
                      placeholder="Paste photo path or URL..."
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={busy || !canWrite || !newPhotoUrl.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Add Photo</span>
                    </button>
                  </form>

                  {(selectedPkg.images ?? []).length === 0 ? (
                    <div className="py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-500">
                      <Compass className="w-6 h-6 mx-auto mb-2 text-slate-400" />
                      No package photos uploaded yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(selectedPkg.images ?? []).map((img, idx) => (
                        <div
                          key={`${img.slice(0, 24)}-${idx}`}
                          className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                        >
                          <img
                            src={img}
                            alt={`${selectedPkg.title} photo ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-36 object-cover rounded-md bg-slate-100 dark:bg-slate-800"
                          />
                          {replacingPhotoIdx === idx ? (
                            <div className="flex gap-1.5">
                              <input
                                value={replacePhotoUrl}
                                onChange={(e) => setReplacePhotoUrl(e.target.value)}
                                placeholder="New photo URL..."
                                className="flex-1 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveReplacePhoto(idx)}
                                className="px-2 py-1 text-xs font-medium rounded bg-teal-700 text-white cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setReplacingPhotoIdx(null)}
                                className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-600 dark:text-slate-300">
                                {idx === 0 ? 'Cover Photo' : `Photo #${idx + 1}`}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {idx !== 0 && canWrite && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetCoverPhoto(idx)}
                                    className="text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                                  >
                                    Set Cover
                                  </button>
                                )}
                                {canWrite && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplacingPhotoIdx(idx);
                                      setReplacePhotoUrl(img);
                                    }}
                                    className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                                  >
                                    Update
                                  </button>
                                )}
                                {canWrite && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePhoto(idx)}
                                    title="Delete photo"
                                    className="p-1 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Videos */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Package Videos ({(selectedPkg.videos ?? []).length})
                    </h3>
                    {canWrite && (
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Video</span>
                        <input
                          type="file"
                          accept={VIDEO_ACCEPT}
                          onChange={handleUploadVideoFile}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>

                  <form onSubmit={handleAddVideoUrl} className="flex gap-2">
                    <input
                      value={newVideoUrl}
                      disabled={!canWrite}
                      onChange={(e) => setNewVideoUrl(e.target.value)}
                      placeholder="Paste MP4 / video stream URL..."
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={busy || !canWrite || !newVideoUrl.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>Add Video URL</span>
                    </button>
                  </form>

                  {(selectedPkg.videos ?? []).length === 0 ? (
                    <div className="py-5 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-500">
                      No promotional videos added yet. Upload a video clip or paste a video URL.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(selectedPkg.videos ?? []).map((vid, idx) => (
                        <div
                          key={`${vid.slice(0, 24)}-${idx}`}
                          className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                        >
                          {isVideoFile(vid) ? (
                            <video
                              src={vid}
                              controls
                              className="w-full h-36 rounded-md bg-slate-950 object-cover"
                            />
                          ) : (
                            <a
                              href={isMediaUrl(vid) ? vid : undefined}
                              target="_blank"
                              rel="noreferrer"
                              className="w-full h-36 rounded-md bg-slate-950 px-4 flex items-center justify-center text-center text-xs text-white underline break-all"
                            >
                              {vid}
                            </a>
                          )}
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-600 dark:text-slate-300 truncate">
                              Video #{idx + 1}
                            </span>
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => handleDeleteVideo(idx)}
                                className="text-rose-600 hover:underline cursor-pointer shrink-0"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 3: Adult/Child/Group Pricing, Min/Max Participants, Inclusions & Exclusions */}
            {detailTab === 'pricing-inclusions' && (
              <div className="space-y-6">
                <form onSubmit={handleSavePricingAndGroup} className="space-y-4">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Package Pricing & Participant Limits
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    <div>
                      <label className={labelClass}>Adult Price (USD)</label>
                      <input
                        type="number"
                        disabled={!canWrite}
                        min={0}
                        step="any"
                        required
                        value={detailAdultPrice}
                        onChange={(e) => setDetailAdultPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Child Price (USD)</label>
                      <input
                        type="number"
                        disabled={!canWrite}
                        min={0}
                        step="any"
                        placeholder="Optional"
                        value={detailChildPrice}
                        onChange={(e) => setDetailChildPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Group Rate / Pax (USD)</label>
                      <input
                        type="number"
                        disabled={!canWrite}
                        min={0}
                        step="any"
                        placeholder="Optional"
                        value={detailGroupPrice}
                        onChange={(e) => setDetailGroupPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Group Rate Min Pax</label>
                      <input
                        type="number"
                        min={2}
                        disabled={!canWrite}
                        placeholder="Optional"
                        value={detailMinGroupDiscount}
                        onChange={(e) => setDetailMinGroupDiscount(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Minimum Participants</label>
                      <input
                        type="number"
                        min={1}
                        disabled={!canWrite}
                        value={detailMinPax}
                        onChange={(e) => setDetailMinPax(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Maximum Participants</label>
                      <input
                        type="number"
                        disabled={!canWrite}
                        min={0}
                        placeholder="Unlimited"
                        value={detailMaxPax}
                        onChange={(e) => setDetailMaxPax(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  {canWrite && (
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                      >
                        Save Pricing & Limits
                      </button>
                    </div>
                  )}
                </form>

                {/* Package Inclusions */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Package Inclusions ({(selectedPkg.inclusions ?? []).length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {Array.from(
                      new Set([...STANDARD_INCLUSIONS, ...(selectedPkg.inclusions ?? [])]),
                    ).map((inc) => {
                      const active = (selectedPkg.inclusions ?? []).includes(inc);
                      return (
                        <button
                          key={inc}
                          type="button"
                          disabled={!canWrite}
                          onClick={() => toggleInclusion(inc)}
                          className={`flex items-center justify-between px-3 py-2 text-xs rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                            active
                              ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-slate-100 font-medium'
                              : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <span className="truncate">{inc}</span>
                          {active && <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  {canWrite && (
                    <form onSubmit={handleAddCustomInclusion} className="flex gap-2">
                      <input
                        value={customInclusion}
                        onChange={(e) => setCustomInclusion(e.target.value)}
                        placeholder="Add custom inclusion (e.g., Sunset Cocktail Cruise)..."
                        className={inputClass}
                      />
                      <button
                        type="submit"
                        disabled={busy || !customInclusion.trim()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </form>
                  )}
                </div>

                {/* Package Exclusions */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Package Exclusions ({(selectedPkg.exclusions ?? []).length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {Array.from(
                      new Set([...STANDARD_EXCLUSIONS, ...(selectedPkg.exclusions ?? [])]),
                    ).map((exc) => {
                      const active = (selectedPkg.exclusions ?? []).includes(exc);
                      return (
                        <button
                          key={exc}
                          type="button"
                          disabled={!canWrite}
                          onClick={() => toggleExclusion(exc)}
                          className={`flex items-center justify-between px-3 py-2 text-xs rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                            active
                              ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-slate-900 dark:text-slate-100 font-medium'
                              : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <span className="truncate">{exc}</span>
                          {active && <X className="w-3.5 h-3.5 text-rose-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  {canWrite && (
                    <form onSubmit={handleAddCustomExclusion} className="flex gap-2">
                      <input
                        value={customExclusion}
                        onChange={(e) => setCustomExclusion(e.target.value)}
                        placeholder="Add custom exclusion (e.g., Single Room Supplement)..."
                        className={inputClass}
                      />
                      <button
                        type="submit"
                        disabled={busy || !customExclusion.trim()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}

            {/* Tab 4: Daily Travel Itinerary Builder */}
            {detailTab === 'itinerary' && (
              <div className="space-y-5">
                {(selectedPkg.itinerary ?? []).length === 0 ? (
                  <div className="py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-500">
                    No daily schedule entries yet. Add Day 1 below to build the package itinerary.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {(selectedPkg.itinerary ?? []).map((item) => (
                      <div key={item.day} className="p-3.5 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            Day {item.day}: {item.title}
                          </div>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => handleRemoveItineraryDay(item.day)}
                              className="text-rose-600 hover:underline cursor-pointer shrink-0"
                            >
                              Delete Day
                            </button>
                          )}
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                          {item.activities}
                        </p>
                        {(item.meals || item.accommodation) && (
                          <div className="text-slate-500 dark:text-slate-400">
                            {item.meals && <span>Meals: {item.meals}</span>}
                            {item.meals && item.accommodation && <span className="mx-1.5">·</span>}
                            {item.accommodation && (
                              <span>Accommodation: {item.accommodation}</span>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {canWrite && (
                  <form
                    onSubmit={handleAddItineraryDay}
                    className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3"
                  >
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Add Day {(selectedPkg.itinerary?.length ?? 0) + 1} Schedule
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-3">
                        <label className={labelClass}>Day Title</label>
                        <input
                          required
                          value={dayTitle}
                          onChange={(e) => setDayTitle(e.target.value)}
                          placeholder="e.g., Arrival, Boat Cruise & Sunset Dinner"
                          className={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className={labelClass}>Daily Activities</label>
                        <textarea
                          rows={2}
                          required
                          value={dayActivities}
                          onChange={(e) => setDayActivities(e.target.value)}
                          placeholder="One activity per line, e.g., Pickup: Hotel pickup at 8:00"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Included Meals (optional)</label>
                        <input
                          value={dayMeals}
                          onChange={(e) => setDayMeals(e.target.value)}
                          placeholder="e.g., Breakfast, Lunch"
                          className={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelClass}>Overnight Accommodation (optional)</label>
                        <input
                          value={dayAccommodation}
                          onChange={(e) => setDayAccommodation(e.target.value)}
                          placeholder="e.g., Muong Hoa Cloud Lodge"
                          className={inputClass}
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Itinerary Day</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

const TRIP_SCHEDULE_STATUSES: Array<
  'Scheduled' | 'Full' | 'Ongoing' | 'Completed' | 'Cancelled'
> = ['Scheduled', 'Full', 'Ongoing', 'Completed', 'Cancelled'];

function normalizeTripScheduleStatus(
  status: TripSchedule['status'],
): 'Scheduled' | 'Full' | 'Ongoing' | 'Completed' | 'Cancelled' {
  if (status === 'Upcoming') return 'Scheduled';
  if (status === 'In Progress') return 'Ongoing';
  return status;
}

function addDaysToIso(isoDate: string, daysToAdd: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + daysToAdd));
  return date.toISOString().slice(0, 10);
}

function findScheduleConflicts(
  candidate: {
    id?: string;
    departureDate: string;
    returnDate: string;
    guideId: string;
    transportId: string;
    status: TripSchedule['status'];
  },
  existingSchedules: TripSchedule[],
): { guideConflicts: TripSchedule[]; vehicleConflicts: TripSchedule[] } {
  const normalizedCandidateStatus = normalizeTripScheduleStatus(candidate.status);
  if (
    normalizedCandidateStatus === 'Cancelled' ||
    !candidate.departureDate ||
    !candidate.returnDate
  ) {
    return { guideConflicts: [], vehicleConflicts: [] };
  }

  const guideConflicts: TripSchedule[] = [];
  const vehicleConflicts: TripSchedule[] = [];

  for (const other of existingSchedules) {
    if (candidate.id && other.id === candidate.id) continue;
    if (normalizeTripScheduleStatus(other.status) === 'Cancelled') continue;
    if (!other.departureDate || !other.returnDate) continue;

    const overlaps =
      candidate.departureDate <= other.returnDate && other.departureDate <= candidate.returnDate;
    if (!overlaps) continue;

    if (candidate.guideId && other.guideId === candidate.guideId) {
      guideConflicts.push(other);
    }
    if (candidate.transportId && other.transportId === candidate.transportId) {
      vehicleConflicts.push(other);
    }
  }

  return { guideConflicts, vehicleConflicts };
}

export function TripScheduleManagementView() {
  const { state, ws, hasPermission, addTripSchedule, updateTripSchedule, notifyScheduleCustomers } =
    useAdminStore();
  const { submit, busy, invalid } = useSubmit();
  const currentMonth = dayFromNow(0).slice(0, 7);
  const canWrite = hasPermission('write');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'Scheduled' | 'Full' | 'Ongoing' | 'Completed' | 'Cancelled'
  >('ALL');
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [calendarMonth, setCalendarMonth] = useState(currentMonth);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);

  const [packageId, setPackageId] = useState(state.tripPackages[0]?.id ?? '');
  const [departureDate, setDepartureDate] = useState(dayFromNow(7));
  const [returnDate, setReturnDate] = useState(dayFromNow(7));
  const [departureTime, setDepartureTime] = useState('08:00');
  const [returnTime, setReturnTime] = useState('');
  const [guideId, setGuideId] = useState('');
  const [transportId, setTransportId] = useState('');
  const [totalSeats, setTotalSeats] = useState('10');
  const [bookedSeats, setBookedSeats] = useState('');
  const [formStatus, setFormStatus] = useState<'Auto' | (typeof TRIP_SCHEDULE_STATUSES)[number]>('Auto');
  const [notes, setNotes] = useState('');

  const [notifyScheduleId, setNotifyScheduleId] = useState<string | null>(null);
  const [notifySubject, setNotifySubject] = useState('');
  const [notifyMessage, setNotifyMessage] = useState('');

  const conflictsFor = (c: Parameters<typeof findScheduleConflicts>[0]) => {
    const found = findScheduleConflicts(c, state.tripSchedules);
    // Availability windows, days off, and transfers come from the workspace model.
    const other = scheduleConflicts(
      { ...c, vehicleId: c.transportId, status: c.status.toLowerCase() },
      [],
      ws.m.ext,
      ws.m.transfers,
    );
    return { ...found, other: uniq(other) };
  };
  const hasAnyConflict = (c?: ReturnType<typeof conflictsFor>) =>
    Boolean(c && (c.guideConflicts.length > 0 || c.vehicleConflicts.length > 0 || c.other.length > 0));

  const conflictMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof conflictsFor>>();
    for (const sch of state.tripSchedules) {
      if (sch.status !== 'Completed') map.set(sch.id, conflictsFor(sch));
    }
    return map;
  }, [state.tripSchedules, ws.m]);

  const conflictedScheduleIds = useMemo(() => {
    const ids: string[] = [];
    for (const [id, c] of conflictMap.entries()) {
      if (hasAnyConflict(c)) ids.push(id);
    }
    return ids;
  }, [conflictMap]);

  const formConflicts = useMemo(
    () =>
      conflictsFor({
        id: editingScheduleId ?? undefined,
        departureDate,
        returnDate,
        guideId,
        transportId,
        status: formStatus === 'Auto' ? 'Scheduled' : formStatus,
      }),
    [editingScheduleId, departureDate, returnDate, guideId, transportId, formStatus, state.tripSchedules, ws.m],
  );

  const editingSchedule = state.tripSchedules.find((s) => s.id === editingScheduleId);
  const editingRecord = ws.m.schedules.find((s) => s.id === editingScheduleId);
  const hasOverride = editingRecord?.core?.seatsBookedOverride != null;
  const movingCount =
    editingRecord && departureDate && departureDate !== editingRecord.departureDate ? movingBookings(ws, editingRecord) : 0;
  const canOverrideSeats = packageId.startsWith('tour:');
  const parsedTotalSeats = Math.max(1, intOr(totalSeats, 1));
  const parsedBookedSeats = Math.max(0, intOr(bookedSeats, editingSchedule?.bookedSeats ?? 0));
  const calculatedAvailableSeats = Math.max(0, parsedTotalSeats - parsedBookedSeats);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.tripSchedules
      .filter((s) => {
        const normalizedStatus = normalizeTripScheduleStatus(s.status);
        if (statusFilter !== 'ALL' && normalizedStatus !== statusFilter) return false;
        if (!q) return true;
        return (
          s.packageTitle.toLowerCase().includes(q) ||
          s.guideName.toLowerCase().includes(q) ||
          s.transportName.toLowerCase().includes(q) ||
          idMatches(s.id, q) ||
          (s.notes ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.departureDate.localeCompare(b.departureDate));
  }, [state.tripSchedules, search, statusFilter]);

  const seatsFor = (pkg?: TripPackage) => String(Math.min(500, pkg?.maxGroupSize || 10));
  const returnFor = (pkg: TripPackage | undefined, from: string) =>
    addDaysToIso(from, Math.max(0, (pkg?.durationDays || 1) - 1));

  const openCreateModal = () => {
    const defaultPkg = state.tripPackages[0];
    if (!defaultPkg) return invalid('Create a trip package before adding a schedule');
    const defaultDeparture = dayFromNow(7);
    setEditingScheduleId(null);
    setPackageId(defaultPkg.id);
    setDepartureDate(defaultDeparture);
    setReturnDate(returnFor(defaultPkg, defaultDeparture));
    setDepartureTime('08:00');
    setReturnTime('');
    setGuideId('');
    setTransportId('');
    setTotalSeats(seatsFor(defaultPkg));
    setBookedSeats('');
    setFormStatus('Auto');
    setNotes('');
    setFormModalOpen(true);
  };

  const statusOf = (sch: TripSchedule) =>
    ws.m.schedules.find((s) => s.id === sch.id)?.statusMode === 'auto'
      ? ('Auto' as const)
      : normalizeTripScheduleStatus(sch.status);

  const openEditModal = (sch: TripSchedule) => {
    setEditingScheduleId(sch.id);
    setPackageId(sch.packageId);
    setDepartureDate(sch.departureDate);
    setReturnDate(sch.returnDate);
    setDepartureTime(sch.departureTime ?? '');
    setReturnTime(sch.returnTime ?? '');
    setGuideId(sch.guideId);
    setTransportId(sch.transportId);
    setTotalSeats(String(sch.totalSeats));
    setBookedSeats(String(sch.bookedSeats));
    setFormStatus(statusOf(sch));
    setNotes(sch.notes ?? '');
    setFormModalOpen(true);
  };

  const handlePackageSelectChange = (nextPkgId: string) => {
    if (editingScheduleId) return;
    setPackageId(nextPkgId);
    const pkg = state.tripPackages.find((p) => p.id === nextPkgId);
    if (pkg) {
      setTotalSeats(seatsFor(pkg));
      setReturnDate(returnFor(pkg, departureDate));
      if (!nextPkgId.startsWith('tour:')) setBookedSeats('');
    }
  };

  const handleDepartureDateChange = (nextDep: string) => {
    setDepartureDate(nextDep);
    if (!nextDep) return;
    if (!editingScheduleId) {
      setReturnDate(returnFor(state.tripPackages.find((p) => p.id === packageId), nextDep));
    } else if (editingSchedule?.returnDate) {
      // Keep the trip length, as the backend does for the bookings it moves.
      const length = Math.round((Date.parse(editingSchedule.returnDate) - Date.parse(editingSchedule.departureDate)) / 86400000);
      setReturnDate(addDaysToIso(nextDep, Math.max(0, length || 0)));
    } else if (!returnDate || nextDep > returnDate) {
      setReturnDate(nextDep);
    }
  };

  const handleSubmitSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const pkg = state.tripPackages.find((p) => p.id === packageId);
    if (!pkg) return invalid(editingScheduleId ? 'The trip package of this schedule no longer exists' : 'Choose a trip package');
    if (!departureDate) return invalid('Choose a departure date');
    const finalReturnDate = returnDate || returnFor(pkg, departureDate);
    if (finalReturnDate < departureDate) return invalid('Return date must be on or after the departure date');
    const finalTotal = intOr(totalSeats);
    if (finalTotal < 1 || finalTotal > 500) return invalid('Capacity must be between 1 and 500');
    const manualSeats = canOverrideSeats && bookedSeats.trim() !== '';
    const finalBooked = intOr(bookedSeats);
    if (manualSeats && finalBooked < 0) return invalid('Booked seats cannot be negative');
    if (manualSeats && finalBooked > finalTotal && finalBooked !== editingSchedule?.bookedSeats)
      return invalid('Booked seats cannot exceed capacity');

    const values: Partial<TripSchedule> = {
      departureDate,
      returnDate: finalReturnDate,
      departureTime,
      returnTime,
      guideId,
      transportId,
      totalSeats: finalTotal,
      notes: notes.trim(),
    };

    let ok: boolean;
    if (editingSchedule) {
      const patch = changedOnly<TripSchedule>(values, {
        departureDate: editingSchedule.departureDate,
        returnDate: editingSchedule.returnDate,
        departureTime: editingSchedule.departureTime ?? '',
        returnTime: editingSchedule.returnTime ?? '',
        guideId: editingSchedule.guideId,
        transportId: editingSchedule.transportId,
        totalSeats: editingSchedule.totalSeats,
        notes: editingSchedule.notes ?? '',
      });
      // The adapter cannot return a schedule to automatic status or seat counting.
      const reset: Doc = {};
      if (manualSeats && finalBooked !== editingSchedule.bookedSeats) patch.bookedSeats = finalBooked;
      else if (!manualSeats && hasOverride) reset.override = '';
      if (formStatus !== statusOf(editingSchedule)) {
        if (formStatus === 'Auto') reset.statusMode = 'auto';
        else patch.status = formStatus;
      }
      if (Object.keys(reset).length > 0 && editingRecord) {
        const { transportId: vehicleId, totalSeats: capacity, bookedSeats: override, status, ...rest } = patch;
        const body: Doc = { ...rest, ...reset };
        if (vehicleId !== undefined) body.vehicleId = vehicleId;
        if (capacity !== undefined) body.capacity = capacity;
        if (override !== undefined) body.override = override;
        if (status) body.statusMode = status.toLowerCase();
        ok = await submit(() => ws.run(() => setSchedule(ws, editingRecord, body), 'Schedule updated'));
      } else {
        ok = Object.keys(patch).length === 0 || (await submit(() => updateTripSchedule(editingSchedule.id, patch)));
      }
    } else {
      ok = await submit(() =>
        addTripSchedule({
          ...values,
          packageId: pkg.id,
          ...(manualSeats ? { bookedSeats: finalBooked } : {}),
          ...(formStatus !== 'Auto' ? { status: formStatus } : {}),
        }),
      );
    }
    if (!ok) return;
    setFormModalOpen(false);
    setEditingScheduleId(null);
  };

  const openNotifyModal = (sch: TripSchedule) => {
    setNotifyScheduleId(sch.id);
    setNotifySubject(`Schedule Update: ${sch.packageTitle} (${formatShortDate(sch.departureDate)})`);
    const at = (date: string, time?: string) => `${formatShortDate(date)}${time ? ` at ${time}` : ''}`;
    const from = movedFrom(ws.m.schedules.find((s) => s.id === sch.id));
    setNotifyMessage(
      [
        from ? `Your trip has moved from ${formatShortDate(from)} to ${formatShortDate(sch.departureDate)}, and your booking was updated.` : '',
        `Departure: ${at(sch.departureDate, sch.departureTime)}. Return: ${at(sch.returnDate, sch.returnTime)}.`,
        sch.guideId && sch.guideName !== 'Unassigned' ? `Assigned guide: ${sch.guideName}.` : '',
        sch.transportId && sch.transportName !== 'Unassigned' ? `Vehicle: ${sch.transportName}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
  };

  const activeNotifySchedule = useMemo(
    () => state.tripSchedules.find((s) => s.id === notifyScheduleId) ?? null,
    [state.tripSchedules, notifyScheduleId],
  );

  const notifyMovedFrom = movedFrom(ws.m.schedules.find((s) => s.id === notifyScheduleId));
  const affectedCustomersForNotify = useMemo(() => {
    if (!activeNotifySchedule) return [];
    const ids = new Set(activeNotifySchedule.bookingIds ?? []);
    return state.bookings.filter((b) => ids.has(b.id) && (b.status === 'Pending' || b.status === 'Confirmed'));
  }, [activeNotifySchedule, state.bookings]);

  const handleSendScheduleNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNotifySchedule) return;
    if (!notifySubject.trim() || !notifyMessage.trim()) return invalid('Enter a subject and message');
    const ok = await submit(() =>
      notifyScheduleCustomers(activeNotifySchedule.id, {
        subject: notifySubject.trim(),
        message: notifyMessage.trim(),
      }),
    );
    if (ok) setNotifyScheduleId(null);
  };

  const handleExport = () => {
    exportToCsv(
      'an-viet-trip-schedules.csv',
      [
        { key: 'id', label: 'Schedule ID', accessor: (s) => s.id },
        { key: 'packageTitle', label: 'Trip Package', accessor: (s) => s.packageTitle },
        { key: 'departureDate', label: 'Departure Date', accessor: (s) => s.departureDate },
        {
          key: 'departureTime',
          label: 'Departure Time',
          accessor: (s) => s.departureTime ?? '',
        },
        { key: 'returnDate', label: 'Return Date', accessor: (s) => s.returnDate },
        { key: 'returnTime', label: 'Return Time', accessor: (s) => s.returnTime ?? '' },
        { key: 'guideName', label: 'Assigned Guide', accessor: (s) => s.guideName },
        { key: 'transportName', label: 'Assigned Vehicle', accessor: (s) => s.transportName },
        { key: 'totalSeats', label: 'Participant Capacity', accessor: (s) => s.totalSeats },
        { key: 'bookedSeats', label: 'Booked Seats', accessor: (s) => s.bookedSeats },
        {
          key: 'availableSeats',
          label: 'Available Seats',
          accessor: (s) => Math.max(0, s.totalSeats - s.bookedSeats),
        },
        {
          key: 'status',
          label: 'Trip Status',
          accessor: (s) => normalizeTripScheduleStatus(s.status),
        },
        { key: 'notes', label: 'Schedule Notes', accessor: (s) => s.notes ?? '' },
      ],
      filtered,
    );
  };

  const calendarData = useMemo(() => {
    const [yearStr, monthStr] = calendarMonth.split('-');
    const year = Number(yearStr) || Number(currentMonth.slice(0, 4));
    const monthIndex = (Number(monthStr) || Number(currentMonth.slice(5, 7))) - 1;
    const firstDay = new Date(Date.UTC(year, monthIndex, 1));
    const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    const leadingEmpty = firstDay.getUTCDay();
    const monthLabel = firstDay.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });

    const cells: Array<{ dateStr: string | null; dayNum: number | null; trips: TripSchedule[] }> =
      [];
    for (let i = 0; i < leadingEmpty; i += 1) {
      cells.push({ dateStr: null, dayNum: null, trips: [] });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const mm = String(monthIndex + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      const dateStr = `${year}-${mm}-${dd}`;
      const trips = filtered.filter((s) => s.departureDate <= dateStr && dateStr <= s.returnDate);
      cells.push({ dateStr, dayNum: day, trips });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ dateStr: null, dayNum: null, trips: [] });
    }
    return { monthLabel, year, monthIndex, cells };
  }, [calendarMonth, filtered]);

  const shiftCalendarMonth = (delta: number) => {
    const d = new Date(Date.UTC(calendarData.year, calendarData.monthIndex + delta, 1));
    setCalendarMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Trip Schedule"
        description="Schedule package departures, manage dates and times, track available seats, assign guides and vehicles, detect conflicts, and notify guests."
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search schedule ID, package, guide, or vehicle..."
        onExportCsv={handleExport}
        primaryActionLabel="Create Schedule"
        primaryActionDisabled={!canWrite}
        onPrimaryAction={openCreateModal}
        extraFilters={
          <div className="flex flex-wrap items-center gap-2.5">
            <FilterTabs
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'ALL', label: 'All', count: state.tripSchedules.length },
                ...TRIP_SCHEDULE_STATUSES.map((st) => ({
                  value: st,
                  label: st,
                  count: state.tripSchedules.filter(
                    (s) => normalizeTripScheduleStatus(s.status) === st,
                  ).length,
                })),
              ]}
            />
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>List</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('calendar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'calendar'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Calendar</span>
              </button>
            </div>
          </div>
        }
      />

      {conflictedScheduleIds.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30">
          <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Schedule Conflict Detected ({conflictedScheduleIds.length}{' '}
                {conflictedScheduleIds.length === 1 ? 'schedule' : 'schedules'})
              </p>
              <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                Tour guide or transportation conflicts detected across{' '}
                <span className="font-mono">{conflictedScheduleIds.map(shortId).join(', ')}</span>. Edit the
                affected schedule to reassign guide, vehicle, or departure dates.
              </p>
            </div>
          </div>
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                const first = state.tripSchedules.find((s) => s.id === conflictedScheduleIds[0]);
                if (first) openEditModal(first);
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Resolve {shortId(conflictedScheduleIds[0])}
            </button>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="No scheduled trips found"
          description="Create a departure schedule and assign departure/return times, capacity, guide, and vehicle."
          actionLabel="Create Schedule"
          onAction={canWrite ? openCreateModal : undefined}
        />
      ) : viewMode === 'list' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Schedule</th>
                  <th className="py-3 px-4 whitespace-nowrap">Departure</th>
                  <th className="py-3 px-4 whitespace-nowrap">Return</th>
                  <th className="py-3 px-4 whitespace-nowrap">Assigned Guide &amp; Vehicle</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Seats &amp; Availability</th>
                  <th className="py-3 px-4 whitespace-nowrap">Trip Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((sch) => {
                  const availableSeats = Math.max(0, sch.totalSeats - sch.bookedSeats);
                  const normalizedStatus = normalizeTripScheduleStatus(sch.status);
                  const conflicts = conflictMap.get(sch.id) ?? {
                  guideConflicts: [],
                  vehicleConflicts: [],
                  other: [],
                };
                const hasConflict = hasAnyConflict(conflicts);
                  const sentCount = sch.notificationsLog?.length ?? 0;

                  return (
                    <tr
                      key={sch.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 min-w-[210px]">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {sch.packageTitle}
                        </p>
                        <p className="text-xs font-mono text-slate-400">
                          {shortId(sch.id)}
                          {sentCount > 0 && (
                            <span className="ml-2 font-sans text-teal-700 dark:text-teal-400">
                              · {sentCount} notice{sentCount === 1 ? '' : 's'} sent
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {formatShortDate(sch.departureDate)}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" />
                          <span>{sch.departureTime || '—'}</span>
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {formatShortDate(sch.returnDate)}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" />
                          <span>{sch.returnTime || '—'}</span>
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <p className="font-medium text-slate-800 dark:text-slate-200">
                          {sch.guideName}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                          {sch.transportName}
                        </p>
                        {hasConflict && (
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>
                              {[
                                conflicts.guideConflicts.length > 0
                                  ? `Guide overlap (${conflicts.guideConflicts.map((c) => shortId(c.id)).join(', ')})`
                                  : null,
                                conflicts.vehicleConflicts.length > 0
                                  ? `Vehicle overlap (${conflicts.vehicleConflicts.map((c) => shortId(c.id)).join(', ')})`
                                  : null,
                                ...conflicts.other,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {sch.bookedSeats}/{sch.totalSeats} booked
                        </p>
                        <p
                          className={`mt-0.5 font-sans font-medium ${
                            availableSeats === 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-teal-700 dark:text-teal-400'
                          }`}
                        >
                          {availableSeats === 0
                            ? '0 seats left (Full)'
                            : `${availableSeats} seats left`}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <div className="flex flex-col gap-1.5 items-start">
                          <StatusText status={normalizedStatus} />
                          <Dropdown
                            aria-label={`Change status for ${sch.id}`}
                            disabled={!canWrite}
                            value={normalizedStatus}
                            onChange={(e) =>
                              updateTripSchedule(sch.id, {
                                status: e.target.value as TripSchedule['status'],
                              })
                            }
                            className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
                          >
                            {TRIP_SCHEDULE_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </Dropdown>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => openNotifyModal(sch)}
                            title="Notify booked customers"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Bell className="w-3.5 h-3.5" />
                            <span>Notify</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => openEditModal(sch)}
                            title="Edit schedule"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {calendarData.monthLabel}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any departure item to inspect or edit dates, times, guide, vehicle, or
                capacity.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {calendarMonth !== currentMonth && (
                <button
                  type="button"
                  onClick={() => setCalendarMonth(currentMonth)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Today
                </button>
              )}
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => shiftCalendarMonth(-1)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => shiftCalendarMonth(1)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-2.5 px-3 text-center">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
            {calendarData.cells.map((cell, idx) => (
              <div
                key={cell.dateStr ?? `empty-${idx}`}
                className={`min-h-[118px] p-2 ${
                  cell.dateStr
                    ? 'bg-white dark:bg-slate-900'
                    : 'bg-slate-50/60 dark:bg-slate-950/40'
                }`}
              >
                {cell.dayNum !== null && (
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                      {cell.dayNum}
                    </span>
                    {cell.trips.length > 0 && (
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {cell.trips.length}
                      </span>
                    )}
                  </div>
                )}
                <div className="space-y-1.5">
                  {cell.trips.map((sch) => {
                    const normalizedStatus = normalizeTripScheduleStatus(sch.status);
                    const availableSeats = Math.max(0, sch.totalSeats - sch.bookedSeats);
                    const conflicts = conflictMap.get(sch.id);
                    const hasConflict = hasAnyConflict(conflicts);
                    const isDeparture = cell.dateStr === sch.departureDate;
                    const isReturn = cell.dateStr === sch.returnDate;

                    return (
                      <div
                        key={`${cell.dateStr}-${sch.id}`}
                        className={`rounded-md border p-1.5 text-[11px] leading-tight transition-colors ${
                          hasConflict
                            ? 'border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40'
                            : normalizedStatus === 'Cancelled'
                              ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/20'
                              : normalizedStatus === 'Ongoing'
                                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => openEditModal(sch)}
                          className="w-full text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {sch.packageTitle}
                            </span>
                            {hasConflict && (
                              <AlertTriangle className="w-3 h-3 text-amber-700 dark:text-amber-400 shrink-0" />
                            )}
                          </div>
                          <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>
                              {isDeparture
                                ? `Dep ${sch.departureTime ?? ''}`.trim()
                                : isReturn
                                  ? `Ret ${sch.returnTime ?? ''}`.trim()
                                  : 'In tour'}
                            </span>
                            <span>{availableSeats} left</span>
                          </div>
                        </button>
                        {isDeparture && canWrite && (
                          <div className="mt-1 pt-1 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between">
                            <StatusText status={normalizedStatus} />
                            <button
                              type="button"
                              onClick={() => openNotifyModal(sch)}
                              className="text-[10px] font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                            >
                              Notify
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal
        open={formModalOpen}
        onClose={() => {
          setFormModalOpen(false);
          setEditingScheduleId(null);
        }}
        title={
          editingScheduleId
            ? `Edit Schedule (${shortId(editingScheduleId)})`
            : 'Create Trip Departure Schedule'
        }
        subtitle="Set departure/return dates & times, participant capacity, guide, vehicle, and trip status."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmitSchedule} className="space-y-4">
          {hasAnyConflict(formConflicts) ? (
            <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">Schedule Conflict Warning</p>
                  {formConflicts.guideConflicts.map((c) => (
                    <p key={`gc-${c.id}`}>
                      Assigned guide overlaps with <span className="font-mono">{shortId(c.id)}</span> (
                      {c.packageTitle}, {formatShortDate(c.departureDate)}–
                      {formatShortDate(c.returnDate)}).
                    </p>
                  ))}
                  {formConflicts.vehicleConflicts.map((c) => (
                    <p key={`vc-${c.id}`}>
                      Assigned vehicle overlaps with <span className="font-mono">{shortId(c.id)}</span> (
                      {c.packageTitle}, {formatShortDate(c.departureDate)}–
                      {formatShortDate(c.returnDate)}).
                    </p>
                  ))}
                  {formConflicts.other.map((c) => (
                    <p key={c}>{c}.</p>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Trip Package</label>
              <Dropdown
                required
                disabled={Boolean(editingScheduleId)}
                value={packageId}
                onChange={(e) => handlePackageSelectChange(e.target.value)}
                className={`${inputClass} disabled:opacity-60 disabled:cursor-not-allowed`}
              >
                {editingSchedule && !state.tripPackages.some((p) => p.id === packageId) && (
                  <option value={packageId}>{editingSchedule.packageTitle}</option>
                )}
                {state.tripPackages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.durationDays}D/{p.durationNights}N ·{' '}
                    {p.maxGroupSize > 0 ? `Max ${p.maxGroupSize}` : 'Unlimited'})
                  </option>
                ))}
              </Dropdown>
            </div>

            <div>
              <label className={labelClass}>Departure Date</label>
              <input
                type="date"
                required
                value={departureDate}
                onChange={(e) => handleDepartureDateChange(e.target.value)}
                className={inputClass}
              />
              {movingCount > 0 && (
                <p role="status" className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                  {movingCount} linked {movingCount === 1 ? 'booking moves' : 'bookings move'} to this date when you save. Use Notify afterwards to tell guests.
                </p>
              )}
            </div>
            <div>
              <label className={labelClass}>Departure Time</label>
              <input
                type="time"
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Return Date</label>
              <input
                type="date"
                required
                min={departureDate}
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Return Time</label>
              <input
                type="time"
                value={returnTime}
                onChange={(e) => setReturnTime(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Assigned Tour Guide</label>
              <Dropdown
                value={guideId}
                onChange={(e) => setGuideId(e.target.value)}
                className={inputClass}
              >
                <option value="">Unassigned</option>
                {guideId && !state.tourGuides.some((g) => g.id === guideId) && (
                  <option value={guideId}>{editingSchedule?.guideName || shortId(guideId)}</option>
                )}
                {state.tourGuides
                  .filter((g) => g.status === 'Active' || g.id === guideId || g.id === editingSchedule?.guideId)
                  .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.fullName} ({joinParts(g.regionSpecialty, g.status)})
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Assigned Vehicle</label>
              <Dropdown
                value={transportId}
                onChange={(e) => setTransportId(e.target.value)}
                className={inputClass}
              >
                <option value="">Unassigned</option>
                {transportId && !state.transportation.some((t) => t.id === transportId) && (
                  <option value={transportId}>{editingSchedule?.transportName || shortId(transportId)}</option>
                )}
                {state.transportation
                  .filter(
                    (t) =>
                      t.status === 'Available' ||
                      t.status === 'Assigned' ||
                      t.id === transportId ||
                      t.id === editingSchedule?.transportId,
                  )
                  .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.vehicleName} ({t.capacity} seats · {t.status})
                  </option>
                ))}
              </Dropdown>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
            <div>
              <label className={labelClass}>Participant Capacity</label>
              <input
                type="number"
                min={1}
                required
                max={500}
                value={totalSeats}
                onChange={(e) => setTotalSeats(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>{hasOverride ? 'Booked Seats (manual)' : 'Booked Seats'}</label>
              <input
                type="number"
                min={0}
                max={Math.max(parsedTotalSeats, editingSchedule?.bookedSeats ?? 0)}
                disabled={!canOverrideSeats}
                placeholder={hasOverride ? 'Automatic' : editingSchedule ? String(editingSchedule.bookedSeats) : 'Automatic'}
                title={
                  !canOverrideSeats
                    ? 'Counted from bookings'
                    : hasOverride
                      ? 'Clear to count bookings automatically'
                      : 'Leave empty to count bookings automatically'
                }
                value={bookedSeats}
                onChange={(e) => setBookedSeats(e.target.value)}
                className={`${inputClass} disabled:opacity-60`}
              />
            </div>
            <div>
              <label className={labelClass}>Available Seats</label>
              <div className="px-3 py-2 text-sm font-mono font-semibold tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-teal-700 dark:text-teal-400">
                {calculatedAvailableSeats} remaining
              </div>
            </div>
            <div>
              <label className={labelClass}>Trip Status</label>
              <Dropdown
                value={formStatus}
                onChange={(e) =>
                  setFormStatus(e.target.value as typeof formStatus)
                }
                className={inputClass}
              >
                <option value="Auto">
                  {editingSchedule && editingRecord?.statusMode === 'auto'
                    ? `Automatic (${editingSchedule.status})`
                    : 'Automatic'}
                </option>
                {TRIP_SCHEDULE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </Dropdown>
            </div>
          </div>

          <div>
            <label className={labelClass}>Departure Notes &amp; Operational Remarks</label>
            <textarea
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Pickup timing reminder, guide handoff notes, or ferry check-in instructions..."
              className={inputClass}
            />
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              {editingScheduleId && canWrite && (
                <button
                  type="button"
                  onClick={() => {
                    const target = state.tripSchedules.find((s) => s.id === editingScheduleId);
                    setFormModalOpen(false);
                    setEditingScheduleId(null);
                    if (target) openNotifyModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Notify Customers</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormModalOpen(false);
                  setEditingScheduleId(null);
                }}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !canWrite}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {editingScheduleId ? 'Save Changes' : 'Create Schedule'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(activeNotifySchedule)}
        onClose={() => {
          setNotifyScheduleId(null);
        }}
        title={
          activeNotifySchedule
            ? `Schedule Notification · ${shortId(activeNotifySchedule.id)}`
            : 'Schedule Notification'
        }
        subtitle={
          activeNotifySchedule
            ? `${activeNotifySchedule.packageTitle} · ${formatShortDate(activeNotifySchedule.departureDate)} ${activeNotifySchedule.departureTime ?? ''}`.trim()
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {activeNotifySchedule && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3 text-xs">
              <p className="font-medium text-slate-800 dark:text-slate-200">
                Booked Recipients ({affectedCustomersForNotify.length})
              </p>
              <p className="mt-1 text-slate-500 dark:text-slate-400">
                {affectedCustomersForNotify.length > 0
                  ? affectedCustomersForNotify
                      .map((c) => c.guestInfo?.leadGuestEmail ? `${c.customerName} (${c.guestInfo.leadGuestEmail})` : c.customerName)
                      .join(', ')
                  : 'No pending or confirmed bookings are linked to this schedule.'}
              </p>
              {notifyMovedFrom && affectedCustomersForNotify.length > 0 && (
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  This departure moved from {formatShortDate(notifyMovedFrom)} to {formatShortDate(activeNotifySchedule.departureDate)}. Linked bookings moved with it.
                </p>
              )}
            </div>

            <form onSubmit={handleSendScheduleNotification} className="space-y-3">
              <div>
                <label className={labelClass}>Notification Subject</label>
                <input
                  type="text"
                  required
                  value={notifySubject}
                  onChange={(e) => setNotifySubject(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Message to Booked Customers</label>
                <textarea
                  rows={4}
                  required
                  value={notifyMessage}
                  onChange={(e) => setNotifyMessage(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNotifyScheduleId(null);
                  }}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={busy || !canWrite}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Notification</span>
                </button>
              </div>
            </form>

            {(activeNotifySchedule.notificationsLog ?? []).length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Sent Notification History
                </h3>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {(activeNotifySchedule.notificationsLog ?? []).map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {entry.subject}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                          {entry.recipientsCount} recipients · {formatShortDate(entry.sentAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600 dark:text-slate-400">{entry.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

const GUIDE_STATUSES: Array<'Active' | 'Inactive' | 'Suspended'> = [
  'Active',
  'Inactive',
  'Suspended',
];

const GUIDE_LANGUAGES = [
  'Vietnamese',
  'English',
  'Chinese',
  'French',
  'Japanese',
  'Korean',
  'Hmong',
  'German',
  'Burmese',
];

const GUIDE_SPECIALIZATIONS = [
  'Adventure',
  'Cultural',
  'Trekking',
  'Food Tours',
  'Coastal & Cruise',
  'Nature',
  'Sightseeing',
  'River & Delta',
  'History',
];

const LICENSE_TYPES: [string, string][] = [
  ['International Guide Card', 'International Card'],
  ['Domestic Guide Card', 'Domestic Card'],
  ['Specialist Permit', 'Specialist Permit'],
];

const EMPTY_VERIFICATION: GuideVerification = {
  status: 'Pending',
  identityVerified: false,
  credentialVerified: false,
  backgroundChecked: false,
};

const ratingText = (rating: number, suffix = ' ★') => (rating > 0 ? `${rating.toFixed(1)}${suffix}` : '—');

function normalizeGuideStatus(status: TourGuide['status']): 'Active' | 'Inactive' | 'Suspended' {
  if (status === 'Available' || status === 'On Tour') return 'Active';
  if (status === 'Pending Approval') return 'Inactive';
  return status;
}

function getGuideInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function TourGuideManagementView() {
  const {
    state,
    hasPermission,
    ws,
    upload,
    openFile,
    addTourGuide,
    updateTourGuide,
    recordGuidePayout,
    updateGuidePayoutStatus,
    assignGuideToSchedule,
  } = useAdminStore();
  const canWrite = hasPermission('write');
  const canApprove = hasPermission('approve');
  const canFinance = ws.can('finance');
  const canAssign = ws.can('schedules');
  const currency = state.settings.currency;
  const { submit, busy, invalid } = useSubmit();
  // The mapped guide falls back to a default license type, so read the stored one.
  const storedLicenseType = (id: string) => String(ws.m.ext('guides', id).licenseType ?? '');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'Active' | 'Inactive' | 'Suspended'
  >('ALL');

  // Add / Edit Guide modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingGuideId, setEditingGuideId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [profilePhoto, setProfilePhoto] = useState('');
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const [customLanguage, setCustomLanguage] = useState('');
  const [selectedSpecs, setSelectedSpecs] = useState<string[]>([]);
  const [customSpec, setCustomSpec] = useState('');
  const [regionSpecialty, setRegionSpecialty] = useState('');
  const [yearsExperience, setYearsExperience] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [licenseType, setLicenseType] = useState('');
  const [licenseExpiry, setLicenseExpiry] = useState('');
  const [feePerTrip, setFeePerTrip] = useState('');
  const [guideStatus, setGuideStatus] = useState<'Active' | 'Inactive' | 'Suspended'>('Active');

  // Guide Profile / Verification / Credentials / Availability / Assignment / Performance / Payouts modal
  const [detailGuideId, setDetailGuideId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<
    'profile' | 'credentials' | 'availability' | 'performance' | 'payments'
  >('profile');

  // Verification inline edit state inside detail modal
  const [idDocumentInput, setIdDocumentInput] = useState('');
  const [verificationNoteInput, setVerificationNoteInput] = useState('');

  // Credential upload form inside detail modal
  const [credTitle, setCredTitle] = useState('');
  const [credDocNum, setCredDocNum] = useState('');
  const [credIssuer, setCredIssuer] = useState('');
  const [credExpiry, setCredExpiry] = useState('');
  const [credFileUrl, setCredFileUrl] = useState('');

  // Availability slot form
  const [availStart, setAvailStart] = useState(dayFromNow(0));
  const [availEnd, setAvailEnd] = useState(dayFromNow(7));
  const [availNote, setAvailNote] = useState('');

  // Trip assignment selector
  const [assignScheduleId, setAssignScheduleId] = useState('');

  // Payout record form
  const [payoutScheduleId, setPayoutScheduleId] = useState('');
  const [payoutTripTitle, setPayoutTripTitle] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutDate, setPayoutDate] = useState(dayFromNow(0));
  const [payoutMethod, setPayoutMethod] = useState<GuidePayoutRecord['method']>('Bank Transfer');
  const [payoutStatus, setPayoutStatus] = useState<GuidePayoutRecord['status']>('Pending');
  const [payoutNotes, setPayoutNotes] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.tourGuides.filter((g) => {
      const normalizedStatus = normalizeGuideStatus(g.status);
      if (statusFilter !== 'ALL' && normalizedStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        g.fullName.toLowerCase().includes(q) ||
        idMatches(g.id, q) ||
        g.regionSpecialty.toLowerCase().includes(q) ||
      g.email.toLowerCase().includes(q) ||
      g.phone.toLowerCase().includes(q) ||
        g.licenseNumber.toLowerCase().includes(q) ||
        g.languages.some((l) => l.toLowerCase().includes(q)) ||
        (g.specializations ?? []).some((s) => s.toLowerCase().includes(q)) ||
        (g.address ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.tourGuides, search, statusFilter]);

  const activeDetailGuide = useMemo(
    () => state.tourGuides.find((g) => g.id === detailGuideId) ?? null,
    [state.tourGuides, detailGuideId],
  );

  const assignableSchedules = state.tripSchedules.filter(
    (s) => isOpenSchedule(s) && s.guideId !== detailGuideId,
  );
  const assignTarget = assignableSchedules.some((s) => s.id === assignScheduleId)
    ? assignScheduleId
    : (assignableSchedules.find((s) => !s.guideId) ?? assignableSchedules[0])?.id ?? '';
  const payoutSchedules = [
    ...state.tripSchedules.filter((s) => s.guideId === detailGuideId),
    ...state.tripSchedules.filter((s) => s.guideId !== detailGuideId && s.status !== 'Cancelled'),
  ];

  const openCreateModal = () => {
    setEditingGuideId(null);
    setFullName('');
    setEmail('');
    setPhone('');
    setAddress('');
    setProfilePhoto('');
    setSelectedLanguages([]);
    setCustomLanguage('');
    setSelectedSpecs([]);
    setCustomSpec('');
    setRegionSpecialty('');
    setYearsExperience('');
    setLicenseNumber('');
    setLicenseType('');
    setLicenseExpiry('');
    setFeePerTrip('');
    setGuideStatus('Active');
    setFormOpen(true);
  };

  const openEditModal = (g: TourGuide) => {
    setEditingGuideId(g.id);
    setFullName(g.fullName);
    setEmail(g.email);
    setPhone(g.phone);
    setAddress(g.address ?? '');
    setProfilePhoto(g.profilePhoto ?? '');
    setSelectedLanguages(g.languages);
    setCustomLanguage('');
    setSelectedSpecs(g.specializations ?? []);
    setCustomSpec('');
    setRegionSpecialty(g.regionSpecialty);
    setYearsExperience(optNum(g.yearsExperience));
    setLicenseNumber(g.licenseNumber);
    setLicenseType(storedLicenseType(g.id));
    setLicenseExpiry(g.licenseExpiry ?? '');
    setFeePerTrip(optNum(g.feePerTrip));
    setGuideStatus(normalizeGuideStatus(g.status));
    setFormOpen(true);
  };

  const openDetailModal = (
    g: TourGuide,
    initialTab: 'profile' | 'credentials' | 'availability' | 'performance' | 'payments' = 'profile',
  ) => {
    setDetailGuideId(g.id);
    setDetailTab(initialTab);
    setIdDocumentInput(g.verification?.idDocumentNumber ?? '');
    setVerificationNoteInput(g.verification?.note ?? '');
    setPayoutAmount(optNum(g.feePerTrip));
    setAssignScheduleId('');
    const mine = state.tripSchedules.filter((s) => s.guideId === g.id && s.status !== 'Cancelled');
    const unpaid = mine.filter((s) => !(g.payouts ?? []).some((p) => p.scheduleId === s.id));
    const assignedSched = [...unpaid].reverse().find((s) => s.status === 'Completed') ?? unpaid[0];
    setPayoutScheduleId(assignedSched?.id ?? '');
    setPayoutTripTitle(assignedSched?.packageTitle ?? '');
    setPayoutDate(dayFromNow(0));
    setPayoutStatus('Pending');
    setCredExpiry('');
    setCredTitle('');
    setCredDocNum('');
    setCredIssuer('');
    setCredFileUrl('');
    setAvailNote('');
    setPayoutNotes('');
  };

  const toggleLanguage = (lang: string) => {
    setSelectedLanguages((prev) =>
      prev.includes(lang) ? prev.filter((item) => item !== lang) : [...prev, lang],
    );
  };

  const toggleSpec = (spec: string) => {
    setSelectedSpecs((prev) =>
      prev.includes(spec) ? prev.filter((item) => item !== spec) : [...prev, spec],
    );
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = await upload(file);
    if (url) setProfilePhoto(url);
  };

  const handleCredentialFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = await upload(file, false);
    if (!url) return;
    setCredFileUrl(url);
    setCredTitle((prev) => prev || file.name.replace(/\.[^.]+$/, ''));
  };

  const handleSaveGuideForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return invalid('Enter the guide’s full name');
    const mergedLanguages = uniq(selectedLanguages, splitList(customLanguage, ','));
    const mergedSpecs = uniq(selectedSpecs, splitList(customSpec, ','));
    if (mergedLanguages.length > 12) return invalid('A guide can have up to 12 languages');
    if (mergedLanguages.some((l) => l.length > 40)) return invalid('Language names can be up to 40 characters');
    const parsedExp = intOr(yearsExperience);
    if (parsedExp < 0 || parsedExp > 60) return invalid('Experience must be between 0 and 60 years');
    const parsedFee = numOr(feePerTrip);
    if (parsedFee < 0 || parsedFee > 10000) return invalid('Fee must be between 0 and 10,000 USD');
    const photo = profilePhoto.trim();
    if (photo && !isMediaUrl(photo)) return invalid(MEDIA_URL_ERROR);

    const values: Partial<TourGuide> = {
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      address: address.trim(),
      profilePhoto: photo,
      languages: mergedLanguages,
      specializations: mergedSpecs,
      regionSpecialty: regionSpecialty.trim(),
      yearsExperience: parsedExp,
      licenseNumber: licenseNumber.trim(),
      licenseType: (licenseType || undefined) as TourGuide['licenseType'],
      licenseExpiry,
      feePerTrip: parsedFee,
      status: guideStatus,
    };

    const prev = state.tourGuides.find((g) => g.id === editingGuideId);
    let ok: boolean;
    if (prev) {
      const patch = changedOnly<TourGuide>(values, {
        fullName: prev.fullName,
        email: prev.email,
        phone: prev.phone,
        address: prev.address ?? '',
        profilePhoto: prev.profilePhoto ?? '',
        languages: prev.languages,
        specializations: prev.specializations ?? [],
        regionSpecialty: prev.regionSpecialty,
        yearsExperience: prev.yearsExperience ?? 0,
        licenseNumber: prev.licenseNumber,
        licenseType: (storedLicenseType(prev.id) || undefined) as TourGuide['licenseType'],
        licenseExpiry: prev.licenseExpiry ?? '',
        feePerTrip: prev.feePerTrip ?? 0,
        status: normalizeGuideStatus(prev.status),
      });
      const clearType = !licenseType && Boolean(storedLicenseType(prev.id));
      if (clearType) delete patch.licenseType;
      ok =
        (Object.keys(patch).length === 0 || (await submit(() => updateTourGuide(prev.id, patch)))) &&
        (!clearType ||
          (await submit(() =>
            ws.run(
              () => api.patch('guides', prev.id, { licenseType: '' }),
              Object.keys(patch).length ? undefined : 'Tour guide updated',
            ),
          )));
    } else {
      ok = await submit(() => addTourGuide(values));
    }
    if (!ok) return;
    setFormOpen(false);
    setEditingGuideId(null);
  };

  const saveGuide = (patch: Partial<TourGuide>) =>
    activeDetailGuide ? submit(() => updateTourGuide(activeDetailGuide.id, patch)) : Promise.resolve(false);

  const saveVerification = (patch: Partial<GuideVerification>, extra: Partial<TourGuide> = {}) =>
    saveGuide({
      ...extra,
      verification: { ...(activeDetailGuide?.verification ?? EMPTY_VERIFICATION), ...patch },
    });

  const verificationInputs = () => ({
    idDocumentNumber: idDocumentInput.trim(),
    note: verificationNoteInput.trim() || undefined,
  });

  const handleAddCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailGuide) return;
    if (!credTitle.trim()) return invalid('Enter a credential title');
    const nextDoc: GuideCredentialDoc = {
      id: newId('doc'),
      title: credTitle.trim(),
      docNumber: credDocNum.trim(),
      issuer: credIssuer.trim(),
      expiryDate: credExpiry,
      fileUrl: credFileUrl || undefined,
      verified: false,
    };
    if (!(await saveGuide({ credentials: [nextDoc, ...(activeDetailGuide.credentials ?? [])] }))) return;
    setCredTitle('');
    setCredDocNum('');
    setCredIssuer('');
    setCredExpiry('');
    setCredFileUrl('');
  };

  const handleRemoveCredential = async (doc: GuideCredentialDoc) => {
    if (!activeDetailGuide || !(await ws.confirm(`Remove ${doc.title || 'this document'}?`, 'Remove'))) return;
    await saveGuide({ credentials: (activeDetailGuide.credentials ?? []).filter((d) => d.id !== doc.id) });
  };

  const handleAddAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailGuide) return;
    if (!availStart || !availEnd) return invalid('Choose the start and end dates');
    if (availEnd < availStart) return invalid('The end date must be on or after the start date');
    const slot: GuideAvailabilitySlot = {
      id: newId('av'),
      startDate: availStart,
      endDate: availEnd,
      note: availNote.trim() || undefined,
    };
    if (await saveGuide({ availableDates: [...(activeDetailGuide.availableDates ?? []), slot] })) setAvailNote('');
  };

  const handleAddPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailGuide || !canFinance) return;
    const matchedSchedule = state.tripSchedules.find((s) => s.id === payoutScheduleId);
    const title = payoutTripTitle.trim() || matchedSchedule?.packageTitle || '';
    if (!title) return invalid('Enter a trip or duty title');
    const amount = numOr(payoutAmount);
    if (amount <= 0) return invalid('Enter an amount greater than zero');
    const ok = await submit(() =>
      recordGuidePayout(activeDetailGuide.id, {
        scheduleId: matchedSchedule?.id,
        tripTitle: title,
        amount,
        payoutDate: payoutDate || dayFromNow(0),
        method: payoutMethod,
        status: payoutStatus,
        notes: payoutNotes.trim() || undefined,
      }),
    );
    if (!ok) return;
    setPayoutNotes('');
    setPayoutScheduleId('');
    setPayoutTripTitle('');
  };

  const handleExport = () => {
    exportToCsv(
      'an-viet-tour-guides.csv',
      [
        { key: 'id', label: 'Guide ID', accessor: (g) => g.id },
        { key: 'fullName', label: 'Full Name', accessor: (g) => g.fullName },
        { key: 'email', label: 'Email', accessor: (g) => g.email },
        { key: 'phone', label: 'Phone', accessor: (g) => g.phone },
        { key: 'address', label: 'Address', accessor: (g) => g.address ?? '' },
        { key: 'languages', label: 'Languages', accessor: (g) => g.languages.join('; ') },
        {
          key: 'specializations',
          label: 'Specializations',
          accessor: (g) => (g.specializations ?? []).join('; '),
        },
        { key: 'regionSpecialty', label: 'Specialty Region', accessor: (g) => g.regionSpecialty },
        {
          key: 'yearsExperience',
          label: 'Experience (Years)',
          accessor: (g) => g.yearsExperience ?? 0,
        },
        { key: 'licenseNumber', label: 'License Number', accessor: (g) => g.licenseNumber },
        {
          key: 'verification',
          label: 'Verification Status',
          accessor: (g) => g.verification?.status ?? 'Pending',
        },
        {
          key: 'completedTripsCount',
          label: 'Completed Trips',
          accessor: (g) => g.completedTripsCount ?? 0,
        },
        { key: 'rating', label: 'Customer Rating', accessor: (g) => g.rating || '' },
        { key: 'feePerTrip', label: 'Daily Fee (USD)', accessor: (g) => g.feePerTrip || '' },
        {
          key: 'status',
          label: 'Guide Status',
          accessor: (g) => normalizeGuideStatus(g.status),
        },
      ],
      filtered,
    );
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Tour Guide"
        description="Manage guide profiles, identity verification, language skills, specializations, credentials, availability, trip assignments, performance, and payouts."
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search guide name, ID, language, specialization, or license..."
        onExportCsv={handleExport}
        primaryActionLabel="Add Guide"
        primaryActionDisabled={!canWrite}
        onPrimaryAction={openCreateModal}
        extraFilters={
          <FilterTabs
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'ALL', label: 'All', count: state.tourGuides.length },
              ...GUIDE_STATUSES.map((st) => ({
                value: st,
                label: st,
                count: state.tourGuides.filter((g) => normalizeGuideStatus(g.status) === st).length,
              })),
            ]}
          />
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="No tour guides found"
          description="Register a new tour guide or clear your active search and status filters."
          actionLabel="Add Guide"
          onAction={canWrite ? openCreateModal : undefined}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Tour Guide Profile</th>
                  <th className="py-3 px-4 whitespace-nowrap">Languages &amp; Specialization</th>
                  <th className="py-3 px-4 whitespace-nowrap">License &amp; Verification</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Performance</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Fee &amp; Payouts</th>
                  <th className="py-3 px-4 whitespace-nowrap">Guide Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((g) => {
                  const normalizedStatus = normalizeGuideStatus(g.status);
                  const verificationStatus = g.verification?.status ?? 'Pending';
                  const assignedSchedulesCount = state.tripSchedules.filter(
                    (s) => s.guideId === g.id && s.status !== 'Cancelled' && s.status !== 'Completed',
                  ).length;
                  const completedTrips = g.completedTripsCount ?? 0;
                  const pendingPayoutTotal = (g.payouts ?? [])
                    .filter((p) => p.status === 'Pending')
                    .reduce((sum, p) => sum + p.amount, 0);

                  return (
                    <tr
                      key={g.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 min-w-[240px]">
                        <div className="flex items-center gap-3">
                          {g.profilePhoto ? (
                            <img
                              src={g.profilePhoto}
                              alt={g.fullName}
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                              {getGuideInitials(g.fullName)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {g.fullName}{' '}
                              <span className="ml-1 font-mono text-[11px] font-normal text-slate-400">
                                {shortId(g.id)}
                              </span>
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {joinParts(g.email, g.phone) || '—'}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {g.address || g.regionSpecialty}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs min-w-[200px]">
                        <p className="font-medium text-slate-800 dark:text-slate-200">
                          {g.languages.join(' · ') || '—'}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                          {(g.specializations ?? []).join(', ') || g.regionSpecialty}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                          {joinParts(Boolean(g.yearsExperience) && `${g.yearsExperience} yrs experience`, g.regionSpecialty)}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <p className="font-mono font-medium text-slate-800 dark:text-slate-200">
                          {g.licenseNumber || '—'}
                        </p>
                        <p className="mt-0.5">
                          <StatusText status={verificationStatus} />
                          <span className="ml-1.5 text-[11px] text-slate-400 tabular-nums">
                            ({(g.credentials ?? []).length} docs)
                          </span>
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-mono tabular-nums whitespace-nowrap">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {ratingText(g.rating)} · {completedTrips} done
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 font-sans mt-0.5">
                          {assignedSchedulesCount} active trips · {(g.availableDates ?? []).length}{' '}
                          avail slots
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-mono tabular-nums whitespace-nowrap">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {g.feePerTrip ? `${formatCurrency(g.feePerTrip, currency)}/day` : '—'}
                        </p>
                        <p
                          className={`mt-0.5 font-sans ${
                            pendingPayoutTotal > 0
                              ? 'text-amber-700 dark:text-amber-400 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {pendingPayoutTotal > 0
                            ? `${formatCurrency(pendingPayoutTotal, currency)} pending`
                            : (g.payouts ?? []).length > 0
                              ? 'All payouts settled'
                              : 'No payouts'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1.5">
                          <StatusText status={normalizedStatus} />
                          <Dropdown
                            aria-label={`Change guide status for ${g.fullName}`}
                            disabled={!canWrite}
                            value={normalizedStatus}
                            onChange={(e) =>
                              updateTourGuide(g.id, {
                                status: e.target.value as TourGuide['status'],
                              })
                            }
                            className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
                          >
                            {GUIDE_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </Dropdown>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetailModal(g, 'profile')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Manage</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => openEditModal(g)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Tour Guide Modal */}
      <Modal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingGuideId(null);
        }}
        title={editingGuideId ? `Edit Tour Guide (${shortId(editingGuideId)})` : 'Add New Tour Guide'}
        subtitle="Manage guide profile photo, contact, address, languages, specialization, experience, license, and status."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveGuideForm} className="space-y-4">
          {/* Profile Photo & Basic Identity */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            {profilePhoto ? (
              <img
                src={profilePhoto}
                alt={fullName || 'Guide avatar'}
                className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-sm font-semibold text-slate-500 shrink-0">
                {fullName ? getGuideInitials(fullName) : <User className="w-6 h-6" />}
              </div>
            )}
            <div className="flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Photo</span>
                  <input
                    type="file"
                    accept={IMAGE_ACCEPT}
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
                {profilePhoto && (
                  <button
                    type="button"
                    onClick={() => setProfilePhoto('')}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
              <input
                type="text"
                value={profilePhoto}
                onChange={(e) => setProfilePhoto(e.target.value)}
                placeholder="Or paste profile photo URL..."
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Full Name</label>
              <input
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Nguyen Van Minh"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Guide Status</label>
              <Dropdown
                value={guideStatus}
                onChange={(e) =>
                  setGuideStatus(e.target.value as 'Active' | 'Inactive' | 'Suspended')
                }
                className={inputClass}
              >
                {GUIDE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Email Address</label>
              <input
                type="email"
                maxLength={200}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="guide@anviet.vn"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Phone Number</label>
              <input
                maxLength={40}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+84 912 345 678"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street, District, City / Province"
                className={inputClass}
              />
            </div>
          </div>

          {/* Language Skills */}
          <div className="space-y-2">
            <label className={labelClass}>Language Skills</label>
            <div className="flex flex-wrap gap-2">
              {uniq(GUIDE_LANGUAGES, selectedLanguages).map((lang) => {
                const active = selectedLanguages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => toggleLanguage(lang)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      active
                        ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={customLanguage}
              onChange={(e) => setCustomLanguage(e.target.value)}
              placeholder="Other languages (comma-separated, e.g., Spanish, Thai)"
              className={inputClass}
            />
          </div>

          {/* Specialization & Experience */}
          <div className="space-y-2">
            <label className={labelClass}>Tour Specializations</label>
            <div className="flex flex-wrap gap-2">
              {uniq(GUIDE_SPECIALIZATIONS, selectedSpecs).map((spec) => {
                const active = selectedSpecs.includes(spec);
                return (
                  <button
                    key={spec}
                    type="button"
                    onClick={() => toggleSpec(spec)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      active
                        ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {spec}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={customSpec}
              onChange={(e) => setCustomSpec(e.target.value)}
              placeholder="Additional specializations (comma-separated)"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Region Specialty</label>
              <input
                value={regionSpecialty}
                onChange={(e) => setRegionSpecialty(e.target.value)}
                placeholder="e.g., Ninh Binh & Red River Delta"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Experience (Years)</label>
              <input
                type="number"
                min={0}
                max={60}
                value={yearsExperience}
                onChange={(e) => setYearsExperience(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className={labelClass}>License Number</label>
              <input
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                placeholder="VNAT-55102"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>License Type</label>
              <Dropdown
                value={licenseType}
                onChange={(e) =>
                  setLicenseType(e.target.value)
                }
                className={inputClass}
              >
                <option value="">Not specified</option>
                {LICENSE_TYPES.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
                {licenseType && !LICENSE_TYPES.some(([value]) => value === licenseType) && (
                  <option value={licenseType}>{licenseType}</option>
                )}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>License Expiry</label>
              <input
                type="date"
                value={licenseExpiry}
                onChange={(e) => setLicenseExpiry(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Daily Fee (USD)</label>
              <input
                type="number"
                min={0}
                max={10000}
                step="any"
                value={feePerTrip}
                onChange={(e) => setFeePerTrip(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingGuideId(null);
              }}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !canWrite}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {editingGuideId ? 'Save Guide Changes' : 'Register Guide'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Guide Operations Modal: Profile, Verification, Credentials, Availability & Assignment, Performance, Payouts */}
      <Modal
        open={Boolean(activeDetailGuide)}
        onClose={() => setDetailGuideId(null)}
        title={
          activeDetailGuide
            ? `${activeDetailGuide.fullName} (${shortId(activeDetailGuide.id)})`
            : 'Tour Guide Profile'
        }
        subtitle={
          activeDetailGuide
            ? joinParts(
                activeDetailGuide.regionSpecialty,
                Boolean(activeDetailGuide.yearsExperience) && `${activeDetailGuide.yearsExperience} yrs experience`,
                normalizeGuideStatus(activeDetailGuide.status),
              )
            : undefined
        }
        maxWidthClass="max-w-4xl"
      >
        {activeDetailGuide && (
          <div className="space-y-5">
            {/* Tab Navigation */}
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3">
              {[
                { id: 'profile', label: 'Profile & Verification', icon: ShieldCheck },
                {
                  id: 'credentials',
                  label: `Licenses (${(activeDetailGuide.credentials ?? []).length})`,
                  icon: FileCheck,
                },
                { id: 'availability', label: 'Availability & Trips', icon: CalendarDays },
                { id: 'performance', label: 'Performance', icon: Award },
                { id: 'payments', label: 'Fees & Payouts', icon: CreditCard },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = detailTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDetailTab(tab.id as typeof detailTab)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {detailTab === 'profile' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                    <div className="flex items-start gap-4">
                      {activeDetailGuide.profilePhoto ? (
                        <img
                          src={activeDetailGuide.profilePhoto}
                          alt={activeDetailGuide.fullName}
                          className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-base font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                          {getGuideInitials(activeDetailGuide.fullName)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            {activeDetailGuide.fullName}
                          </h3>
                          <StatusText status={normalizeGuideStatus(activeDetailGuide.status)} />
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {joinParts(activeDetailGuide.email, activeDetailGuide.phone) || 'No contact details'}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                          Address: {activeDetailGuide.address || 'Not recorded'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div>
                        <p className="text-slate-400">Languages</p>
                        <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                          {activeDetailGuide.languages.join(', ') || '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Specializations</p>
                        <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                          {(activeDetailGuide.specializations ?? []).join(', ') || '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Experience</p>
                        <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                          {activeDetailGuide.yearsExperience ? `${activeDetailGuide.yearsExperience} years` : '—'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Guide Status Control
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Set guide operational status to Active, Inactive, or Suspended.
                    </p>
                    <Dropdown
                      aria-label="Guide status control"
                      disabled={!canWrite}
                      value={normalizeGuideStatus(activeDetailGuide.status)}
                      onChange={(e) =>
                        updateTourGuide(activeDetailGuide.id, {
                          status: e.target.value as TourGuide['status'],
                        })
                      }
                      className={inputClass}
                    >
                      {GUIDE_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </Dropdown>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = activeDetailGuide;
                          setDetailGuideId(null);
                          openEditModal(target);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit Full Profile</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Identity Verification Section */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Identity &amp; Credential Verification
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Verify national ID/passport, VNAT guide credentials, and background check.
                      </p>
                    </div>
                    <StatusText status={activeDetailGuide.verification?.status ?? 'Pending'} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      {
                        key: 'identityVerified' as const,
                        label: 'National ID / Passport Verified',
                        checked: activeDetailGuide.verification?.identityVerified ?? false,
                      },
                      {
                        key: 'credentialVerified' as const,
                        label: 'VNAT License Verified',
                        checked: activeDetailGuide.verification?.credentialVerified ?? false,
                      },
                      {
                        key: 'backgroundChecked' as const,
                        label: 'Background Check Cleared',
                        checked: activeDetailGuide.verification?.backgroundChecked ?? false,
                      },
                    ].map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        disabled={!canApprove}
                        onClick={() => {
                          const current = activeDetailGuide.verification ?? EMPTY_VERIFICATION;
                          const updated = { ...current, [item.key]: !item.checked };
                          const allDone =
                            updated.identityVerified &&
                            updated.credentialVerified &&
                            updated.backgroundChecked;
                          void saveVerification({
                            ...updated,
                            ...verificationInputs(),
                            status: allDone ? 'Verified' : current.status,
                          });
                        }}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border text-xs font-medium text-left transition-colors cursor-pointer disabled:opacity-50 ${
                          item.checked
                            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span>{item.label}</span>
                        {item.checked ? (
                          <Check className="w-4 h-4 shrink-0" />
                        ) : (
                          <span className="text-[11px] text-slate-400">Pending</span>
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>ID / Passport Number</label>
                      <input
                        value={idDocumentInput}
                        onChange={(e) => setIdDocumentInput(e.target.value)}
                        placeholder="CCCD / Passport number"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Verification Note</label>
                      <input
                        value={verificationNoteInput}
                        onChange={(e) => setVerificationNoteInput(e.target.value)}
                        placeholder="Compliance review notes..."
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs text-slate-400">
                      {activeDetailGuide.verification?.status !== 'Verified'
                        ? 'Not yet signed off by compliance'
                        : activeDetailGuide.verification.verifiedBy
                          ? `Verified by ${activeDetailGuide.verification.verifiedBy} on ${formatShortDate(activeDetailGuide.verification.verifiedAt ?? '')}`
                          : 'Verified'}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!canApprove}
                        onClick={() => {
                          void saveVerification({ ...verificationInputs(), status: 'Rejected' });
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50 cursor-pointer"
                      >
                        Reject Verification
                      </button>
                      <button
                        type="button"
                        disabled={!canApprove}
                        onClick={() => {
                          void saveVerification(
                            {
                              ...verificationInputs(),
                              status: 'Verified',
                              identityVerified: true,
                              credentialVerified: true,
                              backgroundChecked: true,
                            },
                            { status: 'Active' },
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Verify &amp; Activate Guide</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {detailTab === 'credentials' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Uploaded Tour Guide Credentials ({(activeDetailGuide.credentials ?? []).length})
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Primary License:{' '}
                        <span className="font-mono">{activeDetailGuide.licenseNumber || '—'}</span>
                        {storedLicenseType(activeDetailGuide.id) && ` · ${storedLicenseType(activeDetailGuide.id)}`}
                        {activeDetailGuide.licenseExpiry && ` (Exp: ${formatShortDate(activeDetailGuide.licenseExpiry)})`}
                      </p>
                    </div>
                  </div>

                  {(activeDetailGuide.credentials ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                      No credential documents uploaded yet. Add a license or safety certificate below.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(activeDetailGuide.credentials ?? []).map((doc) => (
                        <div
                          key={doc.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <DocThumb url={doc.fileUrl} title={doc.title} onOpen={openFile} />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {doc.title}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {doc.docNumber && <span className="font-mono">{doc.docNumber}</span>}
                                {[doc.issuer, doc.expiryDate && `Exp ${formatShortDate(doc.expiryDate)}`]
                                  .filter(Boolean)
                                  .map((part, i) => (i === 0 && !doc.docNumber ? part : ` · ${part}`))
                                  .join('')}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={!canApprove}
                              onClick={() => submit(() => updateTourGuide(activeDetailGuide.id, {
                                  credentials: (activeDetailGuide.credentials ?? []).map((d) =>
                                    d.id === doc.id ? { ...d, verified: !d.verified } : d,
                                  ),
                                }))
                              }
                              className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer disabled:opacity-50 ${
                                doc.verified
                                  ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30'
                                  : 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {doc.verified ? 'Verified' : 'Verify Doc'}
                            </button>
                            <button
                              type="button"
                              disabled={!canWrite}
                              aria-label={`Remove ${doc.title}`}
                              onClick={() =>
                                handleRemoveCredential(doc)
                              }
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-700 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {canWrite && (
                  <form
                    onSubmit={handleAddCredential}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-800/30"
                  >
                    <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Upload New Guide Credential
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>Credential Title</label>
                        <input
                          required
                          value={credTitle}
                          onChange={(e) => setCredTitle(e.target.value)}
                          placeholder="e.g., VNAT International Card"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Credential / Document Number</label>
                        <input
                          value={credDocNum}
                          onChange={(e) => setCredDocNum(e.target.value)}
                          placeholder="e.g., VNAT-10492"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Issuing Authority</label>
                        <input
                          value={credIssuer}
                          onChange={(e) => setCredIssuer(e.target.value)}
                          placeholder="Vietnam National Administration of Tourism"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Expiry Date</label>
                        <input
                          type="date"
                          value={credExpiry}
                          onChange={(e) => setCredExpiry(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{credFileUrl ? 'File Attached ✓' : 'Attach Scan / Image'}</span>
                        <input
                          type="file"
                          accept={DOC_ACCEPT}
                          onChange={handleCredentialFileUpload}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Credential</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {detailTab === 'availability' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Working Dates Availability */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Available Working Dates
                  </h4>
                  {(activeDetailGuide.availableDates ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">
                      No available working date windows recorded. The guide is treated as generally available.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(activeDetailGuide.availableDates ?? []).map((slot) => (
                        <div
                          key={slot.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
                        >
                          <div>
                            <p className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatShortDate(slot.startDate)} — {formatShortDate(slot.endDate)}
                            </p>
                            {slot.note && (
                              <p className="text-slate-500 dark:text-slate-400">{slot.note}</p>
                            )}
                          </div>
                          {canWrite && (
                            <button
                              type="button"
                              aria-label="Remove availability window"
                              onClick={() => submit(() => updateTourGuide(activeDetailGuide.id, {
                                  availableDates: (activeDetailGuide.availableDates ?? []).filter(
                                    (a) => a.id !== slot.id,
                                  ),
                                }))
                              }
                              className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {canWrite && (
                    <form
                      onSubmit={handleAddAvailability}
                      className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className={labelClass}>From Date</label>
                          <input
                            type="date"
                            required
                            value={availStart}
                            onChange={(e) => {
                          setAvailStart(e.target.value);
                          if (e.target.value > availEnd) setAvailEnd(e.target.value);
                        }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>To Date</label>
                          <input
                            type="date"
                            required
                            min={availStart}
                            value={availEnd}
                            onChange={(e) => setAvailEnd(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                      </div>
                      <input
                        value={availNote}
                        onChange={(e) => setAvailNote(e.target.value)}
                        placeholder="Availability note (e.g., Northern routes only)"
                        className={inputClass}
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Available Window</span>
                      </button>
                    </form>
                  )}
                </div>

                {/* Trip Assignment */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Trip Assignments
                  </h4>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {state.tripSchedules.filter((s) => s.guideId === activeDetailGuide.id)
                      .length === 0 ? (
                      <p className="text-xs text-slate-500 py-3">
                        No trip schedules currently assigned to this guide.
                      </p>
                    ) : (
                      state.tripSchedules
                        .filter((s) => s.guideId === activeDetailGuide.id)
                        .map((sch) => (
                          <div
                            key={sch.id}
                            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {sch.packageTitle}
                              </p>
                              <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                                <span className="font-mono">{shortId(sch.id)}</span> ·{' '}
                                {formatShortDate(sch.departureDate)}–
                                {formatShortDate(sch.returnDate)}
                              </p>
                            </div>
                            <StatusText status={sch.status} />
                          </div>
                        ))
                    )}
                  </div>

                  {canAssign && assignableSchedules.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <label className={labelClass}>Assign Guide to Scheduled Trip</label>
                      <div className="flex gap-2">
                        <Dropdown
                          value={assignTarget}
                          onChange={(e) => setAssignScheduleId(e.target.value)}
                          className={inputClass}
                        >
                          {assignableSchedules.map((s) => (
                            <option key={s.id} value={s.id}>
                              {shortId(s.id)} · {s.packageTitle} ({formatShortDate(s.departureDate)})
                              {s.guideId && ` · ${s.guideName}`}
                            </option>
                          ))}
                        </Dropdown>
                        <button
                          type="button"
                          disabled={!assignTarget || busy}
                          onClick={() =>
                            submit(() => assignGuideToSchedule(activeDetailGuide.id, assignTarget))
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Briefcase className="w-3.5 h-3.5" />
                          <span>Assign Trip</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {detailTab === 'performance' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    {
                      label: 'Completed Trips',
                      value: String(activeDetailGuide.completedTripsCount ?? 0),
                    },
                    {
                      label: 'Active Scheduled Trips',
                      value: String(
                        state.tripSchedules.filter(
                          (s) =>
                            s.guideId === activeDetailGuide.id &&
                              s.status !== 'Cancelled' &&
                              s.status !== 'Completed',
                        ).length,
                      ),
                    },
                    {
                      label: 'Customer Rating',
                      value: ratingText(activeDetailGuide.rating, ' / 5.0'),
                    },
                    {
                      label: 'Experience',
                      value: activeDetailGuide.yearsExperience ? `${activeDetailGuide.yearsExperience} yrs` : '—',
                    },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5"
                    >
                      <p className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</p>
                      <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
                        {kpi.value}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Customer Reviews for This Guide
                  </h4>
                  {(() => {
                    const linked = new Set(
                      ws.m.realReviews.filter((r) => r.guideId === activeDetailGuide.id).map((r) => r.id),
                    );
                    const matchedReviews = state.reviews.filter(
                      (r) => linked.has(r.id) || (r.targetType === 'Tour Guide' && r.targetId === activeDetailGuide.id),
                    );
                    if (matchedReviews.length === 0) {
                      return (
                        <p className="text-xs text-slate-500 py-3">
                          No customer reviews linked to this guide yet.
                        </p>
                      );
                    }
                    return (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {matchedReviews.map((rev) => (
                          <div key={rev.id} className="py-2.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {joinParts(rev.customerName, rev.targetName)}
                              </span>
                              <span className="font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                                {ratingText(rev.rating)}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-600 dark:text-slate-300">{rev.comment}</p>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {detailTab === 'payments' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Standard Daily Fee</p>
                    <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
                      {activeDetailGuide.feePerTrip ? formatCurrency(activeDetailGuide.feePerTrip, currency) : '—'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Total Paid Out</p>
                    <p className="mt-1 text-lg font-semibold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                      {formatCurrency(
                        (activeDetailGuide.payouts ?? [])
                          .filter((p) => p.status === 'Paid')
                          .reduce((sum, p) => sum + p.amount, 0),
                        currency,
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Pending Payouts</p>
                    <p className="mt-1 text-lg font-semibold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                      {formatCurrency(
                        (activeDetailGuide.payouts ?? [])
                          .filter((p) => p.status === 'Pending')
                          .reduce((sum, p) => sum + p.amount, 0),
                        currency,
                      )}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                        <th className="py-2.5 px-3">Payout / Trip</th>
                        <th className="py-2.5 px-3">{MANUAL_PAYMENTS ? 'Method & Date' : 'Date'}</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(activeDetailGuide.payouts ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400">
                            No payout records logged for this guide yet.
                          </td>
                        </tr>
                      ) : (
                        (activeDetailGuide.payouts ?? []).map((p) => (
                          <tr key={p.id}>
                            <td className="py-2.5 px-3">
                              <p className="font-medium text-slate-900 dark:text-slate-100">
                                {p.tripTitle}
                              </p>
                              <p className="font-mono text-[11px] text-slate-400">
                                {shortId(p.id)}
                                {p.scheduleId ? ` · ${shortId(p.scheduleId)}` : ''}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 tabular-nums">
                              {MANUAL_PAYMENTS ? `${p.method} · ` : ''}{formatShortDate(p.payoutDate)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                              {formatCurrency(p.amount, currency)}
                            </td>
                            <td className="py-2.5 px-3">
                              <StatusText status={p.status} />
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {canFinance && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateGuidePayoutStatus(
                                      activeDetailGuide.id,
                                      p.id,
                                      p.status === 'Paid' ? 'Pending' : 'Paid',
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  {p.status === 'Paid' ? 'Mark Pending' : 'Mark Paid'}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {canFinance && (
                  <form
                    onSubmit={handleAddPayout}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-800/30"
                  >
                    <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Record Guide Fee / Payout
                    </h4>
                    <div className={`grid grid-cols-1 ${MANUAL_PAYMENTS ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
                      <div>
                        <label className={labelClass}>Linked Schedule (Optional)</label>
                        <Dropdown
                          value={payoutScheduleId}
                          onChange={(e) => {
                            const id = e.target.value;
                            setPayoutScheduleId(id);
                            const found = state.tripSchedules.find((s) => s.id === id);
                            if (found) setPayoutTripTitle(found.packageTitle);
                          }}
                          className={inputClass}
                        >
                          <option value="">Custom trip duty</option>
                          {payoutSchedules.map((s) => (
                            <option key={s.id} value={s.id}>
                              {shortId(s.id)} · {s.packageTitle} ({formatShortDate(s.departureDate)})
                            </option>
                          ))}
                        </Dropdown>
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelClass}>Trip / Duty Title</label>
                        <input
                          required
                          value={payoutTripTitle}
                          onChange={(e) => setPayoutTripTitle(e.target.value)}
                          placeholder="Trip name or guide assignment"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Amount (USD)</label>
                        <input
                          type="number"
                          required
                          min={0.01}
                          step="any"
                          value={payoutAmount}
                          onChange={(e) => setPayoutAmount(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      {MANUAL_PAYMENTS && (
                        <div>
                          <label className={labelClass}>Payout Method</label>
                          <Dropdown
                            value={payoutMethod}
                            onChange={(e) =>
                              setPayoutMethod(e.target.value as GuidePayoutRecord['method'])
                            }
                            className={inputClass}
                          >
                            {PAYMENT_METHODS.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </Dropdown>
                        </div>
                      )}
                      <div>
                        <label className={labelClass}>Payout Status</label>
                        <Dropdown
                          value={payoutStatus}
                          onChange={(e) =>
                            setPayoutStatus(e.target.value as GuidePayoutRecord['status'])
                          }
                          className={inputClass}
                        >
                          <option value="Pending">Pending</option>
                          <option value="Paid">Paid</option>
                        </Dropdown>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      <div>
                        <label className={labelClass}>Payout Date</label>
                        <input
                          type="date"
                          required
                          value={payoutDate}
                          onChange={(e) => setPayoutDate(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-2 flex gap-2">
                        <input
                          value={payoutNotes}
                          onChange={(e) => setPayoutNotes(e.target.value)}
                          placeholder="Settlement note or reference..."
                          className={inputClass}
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Record Payout</span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

const VEHICLE_STATUSES: Array<'Available' | 'Assigned' | 'Under Maintenance' | 'Inactive'> = [
  'Available',
  'Assigned',
  'Under Maintenance',
  'Inactive',
];

const VEHICLE_TYPES: Transportation['type'][] = ['Car', 'SUV', 'Van', 'Limousine', 'Minibus', 'Bus', 'Motorbike', 'Boat'];
const MAINTENANCE_STATUSES: VehicleMaintenanceRecord['status'][] = ['Completed', 'In Progress', 'Scheduled'];

function parseVehiclePricing(airport: string, hotel: string, station: string, daily: string, perKm: string) {
  const pricing: VehiclePricing = {
    airportTransferPrice: numOr(airport),
    hotelTransferPrice: numOr(hotel),
    stationTransferPrice: numOr(station),
    dailyRentalPrice: numOr(daily),
    perKmRate: numOr(perKm),
  };
  if (Object.values(pricing).some((v) => (v ?? 0) < 0)) return 'Prices cannot be negative';
  if (pricing.airportTransferPrice > 10000) return 'Airport transfer price cannot exceed 10,000 USD';
  return pricing;
}

const vehiclePricingOf = (t: Transportation): VehiclePricing => ({
  airportTransferPrice: t.pricing?.airportTransferPrice ?? 0,
  hotelTransferPrice: t.pricing?.hotelTransferPrice ?? 0,
  stationTransferPrice: t.pricing?.stationTransferPrice ?? 0,
  dailyRentalPrice: t.pricing?.dailyRentalPrice ?? 0,
  perKmRate: t.pricing?.perKmRate ?? 0,
});

/** The adapter saves driver details together, so send all three or none. */
function driverPatch(t: Transportation, name: string, phone: string, license: string): Partial<Transportation> {
  const next = { driverName: name.trim(), driverPhone: phone.trim(), driverLicenseNumber: license.trim() };
  const same =
    next.driverName === t.driverName &&
    next.driverPhone === t.driverPhone &&
    next.driverLicenseNumber === (t.driverLicenseNumber ?? '');
  return same ? {} : next;
}

function normalizeVehicleStatus(
  status: Transportation['status'],
): 'Available' | 'Assigned' | 'Under Maintenance' | 'Inactive' {
  if (status === 'Ready') return 'Available';
  if (status === 'In Transit') return 'Assigned';
  if (status === 'Maintenance') return 'Under Maintenance';
  return status;
}

export function TransportationManagementView() {
  const {
    state,
    hasPermission,
    ws,
    upload,
    openFile,
    addTransportation,
    updateTransportation,
    assignVehicleToSchedule,
  } = useAdminStore();
  const canWrite = hasPermission('write');
  const canAssign = ws.can('schedules');
  const currency = state.settings.currency;
  const { submit, busy, invalid } = useSubmit();
  const priceText = (v?: number) => (v ? formatCurrency(v, currency) : '—');
  const findDriver = (name: string) =>
    ws.m.drivers.find((d) => String(d.name ?? '').toLowerCase() === name.trim().toLowerCase());

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'Available' | 'Assigned' | 'Under Maintenance' | 'Inactive'
  >('ALL');

  // Add / Edit Vehicle modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [vehicleName, setVehicleName] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [type, setType] = useState<Transportation['type']>('Van');
  const [capacity, setCapacity] = useState('16');
  const [baseRegion, setBaseRegion] = useState('');
  const [vehicleStatus, setVehicleStatus] = useState<
    'Available' | 'Assigned' | 'Under Maintenance' | 'Inactive'
  >('Available');
  const [images, setImages] = useState<string[]>([]);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverLicenseNumber, setDriverLicenseNumber] = useState('');
  const [airportPrice, setAirportPrice] = useState('');
  const [hotelPrice, setHotelPrice] = useState('');
  const [stationPrice, setStationPrice] = useState('');
  const [dailyPrice, setDailyPrice] = useState('');
  const [perKmRate, setPerKmRate] = useState('');
  const [insuranceProvider, setInsuranceProvider] = useState('');
  const [insurancePolicy, setInsurancePolicy] = useState('');
  const [insuranceExpiry, setInsuranceExpiry] = useState('');

  // Manage Vehicle Operations modal
  const [detailVehicleId, setDetailVehicleId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<
    'overview' | 'availability' | 'transfers' | 'maintenance' | 'documents'
  >('overview');

  // Quick driver edit inside detail modal
  const [quickDriverName, setQuickDriverName] = useState('');
  const [quickDriverPhone, setQuickDriverPhone] = useState('');
  const [quickDriverLicense, setQuickDriverLicense] = useState('');

  // Quick pricing edit inside detail modal
  const [quickAirportPrice, setQuickAirportPrice] = useState('');
  const [quickHotelPrice, setQuickHotelPrice] = useState('');
  const [quickStationPrice, setQuickStationPrice] = useState('');
  const [quickDailyPrice, setQuickDailyPrice] = useState('');
  const [quickPerKm, setQuickPerKm] = useState('');

  // Availability form
  const [availStart, setAvailStart] = useState(dayFromNow(0));
  const [availEnd, setAvailEnd] = useState(dayFromNow(10));
  const [availNote, setAvailNote] = useState('');

  // Trip schedule assignment
  const [assignScheduleId, setAssignScheduleId] = useState('');

  // Transfer form
  const [transferType, setTransferType] = useState<VehicleTransferRecord['transferType']>('Airport');
  const [transferGuest, setTransferGuest] = useState('');
  const [transferPickup, setTransferPickup] = useState('');
  const [transferDropoff, setTransferDropoff] = useState('');
  const [transferDate, setTransferDate] = useState(dayFromNow(1));
  const [transferTime, setTransferTime] = useState('09:30');
  const [transferPassengers, setTransferPassengers] = useState('2');
  const [transferPrice, setTransferPrice] = useState('');

  // Maintenance form
  const [maintDate, setMaintDate] = useState(dayFromNow(0));
  const [maintServiceType, setMaintServiceType] = useState('');
  const [maintWorkshop, setMaintWorkshop] = useState('');
  const [maintCost, setMaintCost] = useState('');
  const [maintNextDate, setMaintNextDate] = useState('');
  const [maintStatus, setMaintStatus] = useState<VehicleMaintenanceRecord['status']>('Completed');
  const [maintNotes, setMaintNotes] = useState('');

  // Insurance & Document form
  const [editInsProvider, setEditInsProvider] = useState('');
  const [editInsPolicy, setEditInsPolicy] = useState('');
  const [editInsExpiry, setEditInsExpiry] = useState('');
  const [docTitle, setDocTitle] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [docProvider, setDocProvider] = useState('');
  const [docExpiry, setDocExpiry] = useState('');
  const [docFileUrl, setDocFileUrl] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.transportation.filter((t) => {
      const normalizedStatus = normalizeVehicleStatus(t.status);
      if (statusFilter !== 'ALL' && normalizedStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        t.vehicleName.toLowerCase().includes(q) ||
        (t.model ?? '').toLowerCase().includes(q) ||
        t.plateNumber.toLowerCase().includes(q) ||
        t.driverName.toLowerCase().includes(q) ||
        t.baseRegion.toLowerCase().includes(q) ||
      (t.type ?? '').toLowerCase().includes(q) ||
        idMatches(t.id, q)
      );
    });
  }, [state.transportation, search, statusFilter]);

  const activeDetailVehicle = useMemo(
    () => state.transportation.find((t) => t.id === detailVehicleId) ?? null,
    [state.transportation, detailVehicleId],
  );

  const assignableSchedules = state.tripSchedules.filter(
    (s) => isOpenSchedule(s) && s.transportId !== detailVehicleId,
  );
  const assignTarget = assignableSchedules.some((s) => s.id === assignScheduleId)
    ? assignScheduleId
    : (assignableSchedules.find((s) => !s.transportId) ?? assignableSchedules[0])?.id ?? '';

  const openCreateModal = () => {
    setEditingVehicleId(null);
    setVehicleName('');
    setModel('');
    setYear('');
    setPlateNumber('');
    setType('Van');
    setCapacity('16');
    setBaseRegion('');
    setVehicleStatus('Available');
    setImages([]);
    setImageUrlInput('');
    setDriverName('');
    setDriverPhone('');
    setDriverLicenseNumber('');
    setAirportPrice('');
    setHotelPrice('');
    setStationPrice('');
    setDailyPrice('');
    setPerKmRate('');
    setInsuranceProvider('');
    setInsurancePolicy('');
    setInsuranceExpiry('');
    setFormOpen(true);
  };

  const openEditModal = (t: Transportation) => {
    setEditingVehicleId(t.id);
    setVehicleName(t.vehicleName);
    setModel(t.model ?? '');
    setYear(optNum(t.year));
    setPlateNumber(t.plateNumber);
    setType(t.type);
    setCapacity(String(t.capacity));
    setBaseRegion(t.baseRegion);
    setVehicleStatus(normalizeVehicleStatus(t.status));
    setImages(t.images ?? (t.imageUrl ? [t.imageUrl] : []));
    setImageUrlInput('');
    setDriverName(t.driverName);
    setDriverPhone(t.driverPhone);
    setDriverLicenseNumber(t.driverLicenseNumber ?? '');
    setAirportPrice(optNum(t.pricing?.airportTransferPrice));
    setHotelPrice(optNum(t.pricing?.hotelTransferPrice));
    setStationPrice(optNum(t.pricing?.stationTransferPrice));
    setDailyPrice(optNum(t.pricing?.dailyRentalPrice));
    setPerKmRate(optNum(t.pricing?.perKmRate));
    setInsuranceProvider(t.insuranceProvider ?? '');
    setInsurancePolicy(t.insurancePolicyNumber ?? '');
    setInsuranceExpiry(t.insuranceExpiry ?? '');
    setFormOpen(true);
  };

  const openDetailModal = (
    t: Transportation,
    initialTab: 'overview' | 'availability' | 'transfers' | 'maintenance' | 'documents' = 'overview',
  ) => {
    setDetailVehicleId(t.id);
    setDetailTab(initialTab);
    setQuickDriverName(t.driverName);
    setQuickDriverPhone(t.driverPhone);
    setQuickDriverLicense(t.driverLicenseNumber ?? '');
    setQuickAirportPrice(optNum(t.pricing?.airportTransferPrice));
    setQuickHotelPrice(optNum(t.pricing?.hotelTransferPrice));
    setQuickStationPrice(optNum(t.pricing?.stationTransferPrice));
    setQuickDailyPrice(optNum(t.pricing?.dailyRentalPrice));
    setQuickPerKm(optNum(t.pricing?.perKmRate));
    setAvailNote('');
    setTransferType('Airport');
    setTransferPrice(optNum(t.pricing?.airportTransferPrice));
    setTransferGuest('');
    setTransferPickup('');
    setTransferDropoff('');
    setTransferDate(dayFromNow(1));
    setTransferPassengers(String(Math.max(1, Math.min(2, t.capacity))));
    setAssignScheduleId('');
    setEditInsProvider(t.insuranceProvider ?? '');
    setEditInsPolicy(t.insurancePolicyNumber ?? '');
    setEditInsExpiry(t.insuranceExpiry ?? '');
    setDocTitle('');
    setDocNumber('');
    setDocProvider('');
    setDocExpiry('');
    setDocFileUrl('');
    setMaintDate(dayFromNow(0));
    setMaintServiceType('');
    setMaintWorkshop('');
    setMaintCost('');
    setMaintNextDate('');
    setMaintNotes('');
  };

  const handleVehicleImageFiles = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onResult: (urls: string[]) => void,
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    const urls: string[] = [];
    for (const file of files) {
      const url = await upload(file);
      if (url) urls.push(url);
    }
    if (urls.length > 0) onResult(urls);
  };

  const handleDocumentFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = await upload(file, false);
    if (!url) return;
    setDocFileUrl(url);
    setDocTitle((prev) => prev || file.name.replace(/\.[^.]+$/, ''));
  };

  const handleSaveVehicleForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleName.trim()) return invalid('Enter a vehicle name');
    if (!type.trim()) return invalid('Choose a vehicle type');
    const seats = intOr(capacity);
    if (seats < 1 || seats > 60) return invalid('Capacity must be between 1 and 60');
    const pendingUrl = imageUrlInput.trim();
    if (pendingUrl && !isMediaUrl(pendingUrl)) return invalid(MEDIA_URL_ERROR);
    const finalImages = uniq(images, [pendingUrl]);
    const pricing = parseVehiclePricing(airportPrice, hotelPrice, stationPrice, dailyPrice, perKmRate);
    if (typeof pricing === 'string') return invalid(pricing);

    const values: Partial<Transportation> = {
      vehicleName: vehicleName.trim(),
      model: model.trim(),
      year: intOr(year) || undefined,
      plateNumber: plateNumber.trim(),
      type,
      capacity: seats,
      baseRegion: baseRegion.trim(),
      status: vehicleStatus,
      images: finalImages,
      pricing,
      insuranceProvider: insuranceProvider.trim(),
      insurancePolicyNumber: insurancePolicy.trim(),
      insuranceExpiry,
    };

    const prev = state.transportation.find((t) => t.id === editingVehicleId);
    let ok: boolean;
    if (prev) {
      const patch = {
        ...changedOnly<Transportation>(values, {
          vehicleName: prev.vehicleName,
          model: prev.model ?? '',
          year: prev.year || undefined,
          plateNumber: prev.plateNumber,
          type: prev.type,
          capacity: prev.capacity,
          baseRegion: prev.baseRegion,
          status: normalizeVehicleStatus(prev.status),
          images: uniq(prev.images ?? []),
          pricing: vehiclePricingOf(prev),
          insuranceProvider: prev.insuranceProvider ?? '',
          insurancePolicyNumber: prev.insurancePolicyNumber ?? '',
          insuranceExpiry: prev.insuranceExpiry ?? '',
        }),
        ...driverPatch(prev, driverName, driverPhone, driverLicenseNumber),
      };
      ok = Object.keys(patch).length === 0 || (await submit(() => updateTransportation(prev.id, patch)));
    } else {
      ok = await submit(() =>
        addTransportation({
          ...values,
          plateNumber: plateNumber.trim().toUpperCase(),
          driverName: driverName.trim(),
          driverPhone: driverPhone.trim(),
          driverLicenseNumber: driverLicenseNumber.trim(),
        }),
      );
    }
    if (!ok) return;
    setFormOpen(false);
    setEditingVehicleId(null);
  };

  const saveVehicle = (patch: Partial<Transportation>) =>
    activeDetailVehicle ? submit(() => updateTransportation(activeDetailVehicle.id, patch)) : Promise.resolve(false);

  const handleSaveQuickDriverAndPricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailVehicle) return;
    const pricing = parseVehiclePricing(quickAirportPrice, quickHotelPrice, quickStationPrice, quickDailyPrice, quickPerKm);
    if (typeof pricing === 'string') return invalid(pricing);
    const patch = {
      ...driverPatch(activeDetailVehicle, quickDriverName, quickDriverPhone, quickDriverLicense),
      ...changedOnly<Transportation>({ pricing }, { pricing: vehiclePricingOf(activeDetailVehicle) }),
    };
    if (Object.keys(patch).length > 0) await saveVehicle(patch);
  };

  const handleAddAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailVehicle) return;
    if (!availStart || !availEnd) return invalid('Choose the start and end dates');
    if (availEnd < availStart) return invalid('The end date must be on or after the start date');
    const slot: VehicleAvailabilitySlot = {
      id: newId('vav'),
      startDate: availStart,
      endDate: availEnd,
      note: availNote.trim() || undefined,
    };
    if (await saveVehicle({ availableDates: [...(activeDetailVehicle.availableDates ?? []), slot] })) setAvailNote('');
  };

  const handleAddTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailVehicle) return;
    if (!transferGuest.trim() || !transferPickup.trim() || !transferDropoff.trim())
      return invalid('Enter the guest, pickup, and dropoff');
    if (!transferDate) return invalid('Choose a transfer date');
    const passengers = intOr(transferPassengers, 1);
    if (passengers < 1 || passengers > activeDetailVehicle.capacity)
      return invalid(`Passengers must be between 1 and ${activeDetailVehicle.capacity}`);
    const price = numOr(transferPrice);
    if (price < 0) return invalid('Price cannot be negative');
    const entry: VehicleTransferRecord = {
      id: newId('trf'),
      transferType,
      guestName: transferGuest.trim(),
      pickupLocation: transferPickup.trim(),
      dropoffLocation: transferDropoff.trim(),
      transferDate,
      transferTime,
      passengers,
      price,
      status: 'Scheduled',
    };
    if (!(await saveVehicle({ transfers: [entry, ...(activeDetailVehicle.transfers ?? [])] }))) return;
    setTransferGuest('');
    setTransferPickup('');
    setTransferDropoff('');
  };

  // Patch only the status so transfer types the view does not model are kept.
  const handleTransferStatus = (id: string, status: VehicleTransferRecord['status']) =>
    submit(() => ws.run(() => api.patch('transfers', id, { status: TRANSFER.from(status) }), 'Transfer updated'));
  const transferKind = (tr: VehicleTransferRecord) =>
    wsLabel(ws.m.ext('transfers', tr.id).kind) || tr.transferType;

  const handleAddMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailVehicle) return;
    if (!maintServiceType.trim()) return invalid('Enter a service description');
    const cost = numOr(maintCost);
    if (cost < 0) return invalid('Cost cannot be negative');
    const record: VehicleMaintenanceRecord = {
      id: newId('mnt'),
      serviceDate: maintDate,
      serviceType: maintServiceType.trim(),
      workshop: maintWorkshop.trim(),
      cost,
      nextServiceDate: maintNextDate || undefined,
      notes: maintNotes.trim() || undefined,
      status: maintStatus,
    };
    const ok = await saveVehicle({
      maintenanceRecords: [record, ...(activeDetailVehicle.maintenanceRecords ?? [])],
      ...(maintStatus === 'In Progress' ? { status: 'Under Maintenance' as const } : {}),
    });
    if (!ok) return;
    setMaintServiceType('');
    setMaintWorkshop('');
    setMaintCost('');
    setMaintNextDate('');
    setMaintNotes('');
  };

  const handleSaveInsurance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailVehicle) return;
    const patch = changedOnly<Transportation>(
      {
        insuranceProvider: editInsProvider.trim(),
        insurancePolicyNumber: editInsPolicy.trim(),
        insuranceExpiry: editInsExpiry,
      },
      {
        insuranceProvider: activeDetailVehicle.insuranceProvider ?? '',
        insurancePolicyNumber: activeDetailVehicle.insurancePolicyNumber ?? '',
        insuranceExpiry: activeDetailVehicle.insuranceExpiry ?? '',
      },
    );
    if (Object.keys(patch).length > 0) await saveVehicle(patch);
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailVehicle) return;
    if (!docTitle.trim()) return invalid('Enter a document title');
    const doc: VehicleDocumentRecord = {
      id: newId('vdoc'),
      title: docTitle.trim(),
      docNumber: docNumber.trim(),
      provider: docProvider.trim() || undefined,
      expiryDate: docExpiry,
      fileUrl: docFileUrl || undefined,
      verified: false,
    };
    if (!(await saveVehicle({ documents: [doc, ...(activeDetailVehicle.documents ?? [])] }))) return;
    setDocTitle('');
    setDocNumber('');
    setDocProvider('');
    setDocExpiry('');
    setDocFileUrl('');
  };

  const handleRemoveDocument = async (doc: VehicleDocumentRecord) => {
    if (!activeDetailVehicle || !(await ws.confirm(`Delete ${doc.title || 'this document'}?`, 'Delete'))) return;
    await saveVehicle({ documents: (activeDetailVehicle.documents ?? []).filter((d) => d.id !== doc.id) });
  };

  const driverOptions = (
    <datalist id="vehicle-drivers">
      {ws.m.drivers
        .filter((d) => d.status !== 'inactive' && d.name)
        .map((d) => (
          <option key={d.id} value={String(d.name)} />
        ))}
    </datalist>
  );

  const handleExport = () => {
    exportToCsv(
      'an-viet-transportation.csv',
      [
        { key: 'id', label: 'Fleet ID', accessor: (t) => t.id },
        { key: 'vehicleName', label: 'Vehicle Name', accessor: (t) => t.vehicleName },
        { key: 'model', label: 'Model', accessor: (t) => t.model ?? '' },
        { key: 'plateNumber', label: 'Registration Number', accessor: (t) => t.plateNumber },
        { key: 'type', label: 'Vehicle Type', accessor: (t) => t.type },
        { key: 'capacity', label: 'Passenger Capacity', accessor: (t) => t.capacity },
        { key: 'driverName', label: 'Assigned Driver', accessor: (t) => t.driverName },
        { key: 'driverPhone', label: 'Driver Contact', accessor: (t) => t.driverPhone },
        {
          key: 'dailyRentalPrice',
          label: 'Daily Rental (USD)',
          accessor: (t) => t.pricing?.dailyRentalPrice || '',
        },
        {
          key: 'airportTransferPrice',
          label: 'Airport Transfer (USD)',
          accessor: (t) => t.pricing?.airportTransferPrice || '',
        },
        {
          key: 'insuranceExpiry',
          label: 'Insurance Expiry',
          accessor: (t) => t.insuranceExpiry ?? '',
        },
        { key: 'baseRegion', label: 'Base Region', accessor: (t) => t.baseRegion },
        {
          key: 'status',
          label: 'Vehicle Status',
          accessor: (t) => normalizeVehicleStatus(t.status),
        },
      ],
      filtered,
    );
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Transportation"
        description="Manage fleet vehicles, photos, passenger capacity, driver assignments, availability, trip schedules, transfers, pricing, maintenance, and insurance."
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search vehicle, model, plate, driver, or hub..."
        onExportCsv={handleExport}
        primaryActionLabel="Add Vehicle"
        primaryActionDisabled={!canWrite}
        onPrimaryAction={openCreateModal}
        extraFilters={
          <FilterTabs
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'ALL', label: 'All', count: state.transportation.length },
              ...VEHICLE_STATUSES.map((st) => ({
                value: st,
                label: st,
                count: state.transportation.filter((t) => normalizeVehicleStatus(t.status) === st)
                  .length,
              })),
            ]}
          />
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="No fleet vehicles found"
          description="Register a new vehicle or clear your active search and status filters."
          actionLabel="Add Vehicle"
          onAction={canWrite ? openCreateModal : undefined}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Vehicle &amp; Model</th>
                  <th className="py-3 px-4 whitespace-nowrap">Registration &amp; Type</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Seats</th>
                  <th className="py-3 px-4 whitespace-nowrap">Assigned Driver</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Pricing &amp; Transfers</th>
                  <th className="py-3 px-4 whitespace-nowrap">Insurance &amp; Docs</th>
                  <th className="py-3 px-4 whitespace-nowrap">Vehicle Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((t) => {
                  const normalizedStatus = normalizeVehicleStatus(t.status);
                  const primaryImg = t.images?.[0] ?? t.imageUrl;
                  const scheduledTransfersCount = (t.transfers ?? []).filter(
                    (tr) => tr.status === 'Scheduled' || tr.status === 'In Progress',
                  ).length;

                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 min-w-[230px]">
                        <div className="flex items-center gap-3">
                          {primaryImg ? (
                            <MediaThumb src={primaryImg} alt={t.vehicleName} className="w-12 h-10" />
                          ) : (
                            <div className="w-12 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                              <Car className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {t.vehicleName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {t.model || t.type} {t.year ? `(${t.year})` : ''} ·{' '}
                              <span className="font-mono text-slate-400">{shortId(t.id)}</span>
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <p className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {t.plateNumber || '—'}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                          {joinParts(t.type, t.baseRegion)}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {t.capacity} pax
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <p className="font-medium text-slate-800 dark:text-slate-200">
                          {t.driverName || 'Unassigned'}
                        </p>
                        <p className="font-mono text-slate-400 mt-0.5">{t.driverPhone}</p>
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-mono tabular-nums whitespace-nowrap">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {t.pricing?.dailyRentalPrice ? `${priceText(t.pricing.dailyRentalPrice)}/day` : '—'}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 font-sans mt-0.5">
                          Airport {priceText(t.pricing?.airportTransferPrice)} ·{' '}
                          {scheduledTransfersCount} active transfers
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap tabular-nums">
                        <p className="text-slate-800 dark:text-slate-200">
                          Exp {t.insuranceExpiry ? formatShortDate(t.insuranceExpiry) : 'N/A'}
                        </p>
                        <p className="text-slate-400 mt-0.5">
                          {(t.documents ?? []).length} docs · {(t.maintenanceRecords ?? []).length}{' '}
                          service logs
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1.5">
                          <StatusText status={normalizedStatus} />
                          <Dropdown
                            aria-label={`Change status for ${t.vehicleName}`}
                            disabled={!canWrite}
                            value={normalizedStatus}
                            onChange={(e) =>
                              updateTransportation(t.id, {
                                status: e.target.value as Transportation['status'],
                              })
                            }
                            className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
                          >
                            {VEHICLE_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </Dropdown>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetailModal(t, 'overview')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Manage</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => openEditModal(t)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Vehicle Modal */}
      <Modal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingVehicleId(null);
        }}
        title={editingVehicleId ? `Edit Vehicle (${shortId(editingVehicleId)})` : 'Add Fleet Vehicle'}
        subtitle="Manage vehicle information, capacity, images, driver assignment, pricing, insurance, and status."
        maxWidthClass="max-w-3xl"
      >
        {driverOptions}
        <form onSubmit={handleSaveVehicleForm} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Vehicle Name</label>
              <input
                required
                maxLength={120}
                value={vehicleName}
                onChange={(e) => setVehicleName(e.target.value)}
                placeholder="e.g., Hyundai Solati Luxury 16"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Vehicle Status</label>
              <Dropdown
                value={vehicleStatus}
                onChange={(e) =>
                  setVehicleStatus(
                    e.target.value as 'Available' | 'Assigned' | 'Under Maintenance' | 'Inactive',
                  )
                }
                className={inputClass}
              >
                {VEHICLE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Model</label>
              <input
                maxLength={80}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g., Solati H350 Limousine"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Model Year</label>
              <input
                type="number"
                min={1950}
                max={Number(dayFromNow(0).slice(0, 4)) + 2}
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Registration / Plate Number</label>
              <input
                maxLength={40}
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value)}
                placeholder="e.g., 29B-994.21"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Vehicle Type</label>
              <Dropdown
                required
                value={type}
                onChange={(e) => setType(e.target.value as Transportation['type'])}
                className={inputClass}
              >
                {uniq(VEHICLE_TYPES, state.transportation.map((t) => t.type), [type]).map((vt) => (
                  <option key={vt} value={vt}>
                    {vt}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Passenger Capacity</label>
              <input
                type="number"
                min={1}
                max={60}
                required
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Base Hub / Region</label>
              <input
                value={baseRegion}
                onChange={(e) => setBaseRegion(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* Vehicle Images Upload */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5 bg-slate-50/50 dark:bg-slate-800/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Vehicle Photos ({images.length})
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>Upload Vehicle Photos</span>
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  multiple
                  onChange={(e) =>
                    handleVehicleImageFiles(e, (urls) => setImages((prev) => [...prev, ...urls]))
                  }
                  className="hidden"
                />
              </label>
            </div>
            <div className="flex gap-2">
              <input
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                placeholder="Or paste vehicle photo URL..."
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = imageUrlInput.trim();
                  if (!trimmed) return;
                  if (!isMediaUrl(trimmed)) return invalid(MEDIA_URL_ERROR);
                  setImages((prev) => uniq(prev, [trimmed]));
                  setImageUrlInput('');
                }}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Add URL
              </button>
            </div>
            {images.length > 0 && (
              <div className="flex flex-wrap gap-2.5 pt-1">
                {images.map((src, idx) => (
                  <div key={`${idx}-${src.slice(0, 24)}`} className="relative group">
                    <MediaThumb src={src} alt={`Vehicle photo ${idx + 1}`} className="w-20 h-14" />
                    <button
                      type="button"
                      aria-label="Remove vehicle photo"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-md bg-rose-600 text-white flex items-center justify-center opacity-90 hover:opacity-100 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Driver Management */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Assigned Driver / Captain</label>
              <ComboInput
                list="vehicle-drivers"
                maxLength={120}
                value={driverName}
                onChange={(e) => {
                  setDriverName(e.target.value);
                  const known = findDriver(e.target.value);
                  if (known) {
                    setDriverPhone(String(known.phone ?? ''));
                    setDriverLicenseNumber(String(known.licenseNumber ?? ''));
                  }
                }}
                placeholder="Driver full name"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Driver Phone</label>
              <input
                maxLength={40}
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
                placeholder="+84 900 223 344"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Driver License Number</label>
              <input
                value={driverLicenseNumber}
                onChange={(e) => setDriverLicenseNumber(e.target.value)}
                placeholder="DL-7901-88421"
                className={inputClass}
              />
            </div>
          </div>

          {/* Transportation Pricing */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className={labelClass}>Airport Transfer (USD)</label>
              <input
                type="number"
                min={0}
                max={10000}
                step="any"
                value={airportPrice}
                onChange={(e) => setAirportPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Hotel Transfer (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                value={hotelPrice}
                onChange={(e) => setHotelPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Station Transfer (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                value={stationPrice}
                onChange={(e) => setStationPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Daily Rental (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                value={dailyPrice}
                onChange={(e) => setDailyPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Per Km Rate (USD)</label>
              <input
                type="number"
                min={0}
                step="any"
                value={perKmRate}
                onChange={(e) => setPerKmRate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* Insurance Basics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Insurance Provider</label>
              <input
                value={insuranceProvider}
                onChange={(e) => setInsuranceProvider(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Policy Number</label>
              <input
                value={insurancePolicy}
                onChange={(e) => setInsurancePolicy(e.target.value)}
                placeholder="BV-AUTO-51482"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Insurance Expiry Date</label>
              <input
                type="date"
                value={insuranceExpiry}
                onChange={(e) => setInsuranceExpiry(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingVehicleId(null);
              }}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !canWrite}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {editingVehicleId ? 'Save Vehicle Changes' : 'Register Vehicle'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Vehicle Operations Modal */}
      <Modal
        open={Boolean(activeDetailVehicle)}
        onClose={() => setDetailVehicleId(null)}
        title={
          activeDetailVehicle
            ? `${activeDetailVehicle.vehicleName} (${activeDetailVehicle.plateNumber || shortId(activeDetailVehicle.id)})`
            : 'Vehicle Operations'
        }
        subtitle={
          activeDetailVehicle
            ? joinParts(
                activeDetailVehicle.type,
                `${activeDetailVehicle.capacity} passengers`,
                activeDetailVehicle.baseRegion,
                normalizeVehicleStatus(activeDetailVehicle.status),
              )
            : undefined
        }
        maxWidthClass="max-w-4xl"
      >
        {activeDetailVehicle && (
          <div className="space-y-5">
            {/* Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3">
              {[
                { id: 'overview', label: 'Overview, Driver & Pricing', icon: Car },
                { id: 'availability', label: 'Availability & Schedules', icon: CalendarDays },
                {
                  id: 'transfers',
                  label: `Transfers (${(activeDetailVehicle.transfers ?? []).length})`,
                  icon: MapPin,
                },
                {
                  id: 'maintenance',
                  label: `Maintenance (${(activeDetailVehicle.maintenanceRecords ?? []).length})`,
                  icon: Wrench,
                },
                {
                  id: 'documents',
                  label: `Insurance & Docs (${(activeDetailVehicle.documents ?? []).length})`,
                  icon: FileText,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = detailTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDetailTab(tab.id as typeof detailTab)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {detailTab === 'overview' && (
              <div className="space-y-4">
                {/* Photos & Status */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Vehicle Gallery ({(activeDetailVehicle.images ?? []).length})
                      </h4>
                      {canWrite && (
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload Photo</span>
                          <input
                            type="file"
                            accept={IMAGE_ACCEPT}
                            multiple
                            onChange={(e) =>
                              handleVehicleImageFiles(e, (urls) =>
                                void updateTransportation(activeDetailVehicle.id, {
                                  images: [...(activeDetailVehicle.images ?? []), ...urls],
                                }),
                              )
                            }
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                    {(activeDetailVehicle.images ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                        No vehicle photos uploaded yet. Use Upload Photo or Edit Vehicle to add
                        images.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2.5">
                        {(activeDetailVehicle.images ?? []).map((src, idx) => (
                          <div key={`${idx}-${src.slice(0, 20)}`} className="relative">
                            <MediaThumb
                              src={src}
                              alt={`${activeDetailVehicle.vehicleName} ${idx + 1}`}
                              className="w-24 h-16"
                            />
                            {canWrite && (
                              <button
                                type="button"
                                aria-label="Delete vehicle image"
                                onClick={async () => {
                                  if (!(await ws.confirm('Delete this photo?', 'Delete'))) return;
                                  await saveVehicle({ images: (activeDetailVehicle.images ?? []).filter(
                                    (_, i) => i !== idx,
                                  ) });
                                }}
                                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-md bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Vehicle Status &amp; Specs
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Model: {activeDetailVehicle.model || '—'}
                      {activeDetailVehicle.year ? ` (${activeDetailVehicle.year})` : ''}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Capacity: <span className="font-mono">{activeDetailVehicle.capacity}</span>{' '}
                      passengers
                    </p>
                    <Dropdown
                      aria-label="Vehicle operational status"
                      disabled={!canWrite}
                      value={normalizeVehicleStatus(activeDetailVehicle.status)}
                      onChange={(e) =>
                        updateTransportation(activeDetailVehicle.id, {
                          status: e.target.value as Transportation['status'],
                        })
                      }
                      className={inputClass}
                    >
                      {VEHICLE_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </Dropdown>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = activeDetailVehicle;
                          setDetailVehicleId(null);
                          openEditModal(target);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit Full Vehicle Details</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Driver Management & Transportation Pricing */}
                {driverOptions}
                <form
                  onSubmit={handleSaveQuickDriverAndPricing}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Driver Assignment &amp; Pricing Rates
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className={labelClass}>Assigned Driver / Captain</label>
                      <ComboInput
                        list="vehicle-drivers"
                        maxLength={120}
                        value={quickDriverName}
                        onChange={(e) => {
                  setQuickDriverName(e.target.value);
                  const known = findDriver(e.target.value);
                  if (known) {
                    setQuickDriverPhone(String(known.phone ?? ''));
                    setQuickDriverLicense(String(known.licenseNumber ?? ''));
                  }
                }}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Driver Contact</label>
                      <input
                        maxLength={40}
                        value={quickDriverPhone}
                        onChange={(e) => setQuickDriverPhone(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Driver License Number</label>
                      <input
                        value={quickDriverLicense}
                        onChange={(e) => setQuickDriverLicense(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div>
                      <label className={labelClass}>Airport Transfer (USD)</label>
                      <input
                        type="number"
                        min={0}
                        max={10000}
                        step="any"
                        value={quickAirportPrice}
                        onChange={(e) => setQuickAirportPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Hotel Transfer (USD)</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={quickHotelPrice}
                        onChange={(e) => setQuickHotelPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Station Transfer (USD)</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={quickStationPrice}
                        onChange={(e) => setQuickStationPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Daily Rental (USD)</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={quickDailyPrice}
                        onChange={(e) => setQuickDailyPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Per Km Rate (USD)</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={quickPerKm}
                        onChange={(e) => setQuickPerKm(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>

                  {canWrite && (
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                      >
                        Save Driver &amp; Pricing
                      </button>
                    </div>
                  )}
                </form>
              </div>
            )}

            {detailTab === 'availability' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Vehicle Availability Dates
                  </h4>
                  {(activeDetailVehicle.availableDates ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">
                      No availability date windows defined. The vehicle is treated as generally available.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(activeDetailVehicle.availableDates ?? []).map((slot) => (
                        <div
                          key={slot.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
                        >
                          <div>
                            <p className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatShortDate(slot.startDate)} — {formatShortDate(slot.endDate)}
                            </p>
                            {slot.note && (
                              <p className="text-slate-500 dark:text-slate-400">{slot.note}</p>
                            )}
                          </div>
                          {canWrite && (
                            <button
                              type="button"
                              aria-label="Remove availability slot"
                              onClick={() => submit(() => updateTransportation(activeDetailVehicle.id, {
                                  availableDates: (activeDetailVehicle.availableDates ?? []).filter(
                                    (a) => a.id !== slot.id,
                                  ),
                                }))
                              }
                              className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {canWrite && (
                    <form
                      onSubmit={handleAddAvailability}
                      className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className={labelClass}>From Date</label>
                          <input
                            type="date"
                            required
                            value={availStart}
                            onChange={(e) => {
                          setAvailStart(e.target.value);
                          if (e.target.value > availEnd) setAvailEnd(e.target.value);
                        }}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>To Date</label>
                          <input
                            type="date"
                            required
                            min={availStart}
                            value={availEnd}
                            onChange={(e) => setAvailEnd(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                      </div>
                      <input
                        value={availNote}
                        onChange={(e) => setAvailNote(e.target.value)}
                        placeholder="Operating hub or route availability note..."
                        className={inputClass}
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Available Window</span>
                      </button>
                    </form>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Trip Schedule Assignments
                  </h4>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {state.tripSchedules.filter((s) => s.transportId === activeDetailVehicle.id)
                      .length === 0 ? (
                      <p className="text-xs text-slate-500 py-3">
                        This vehicle is not assigned to any scheduled trips yet.
                      </p>
                    ) : (
                      state.tripSchedules
                        .filter((s) => s.transportId === activeDetailVehicle.id)
                        .map((sch) => (
                          <div
                            key={sch.id}
                            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {sch.packageTitle}
                              </p>
                              <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                                <span className="font-mono">{shortId(sch.id)}</span> ·{' '}
                                {formatShortDate(sch.departureDate)}–
                                {formatShortDate(sch.returnDate)}
                              </p>
                            </div>
                            <StatusText status={sch.status} />
                          </div>
                        ))
                    )}
                  </div>

                  {canAssign && assignableSchedules.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <label className={labelClass}>Assign Vehicle to Trip Schedule</label>
                      <div className="flex gap-2">
                        <Dropdown
                          value={assignTarget}
                          onChange={(e) => setAssignScheduleId(e.target.value)}
                          className={inputClass}
                        >
                          {assignableSchedules.map((s) => (
                            <option key={s.id} value={s.id}>
                              {shortId(s.id)} · {s.packageTitle} ({formatShortDate(s.departureDate)})
                              {s.transportId && ` · ${s.transportName}`}
                            </option>
                          ))}
                        </Dropdown>
                        <button
                          type="button"
                          disabled={!assignTarget || busy}
                          onClick={() =>
                            submit(() => assignVehicleToSchedule(activeDetailVehicle.id, assignTarget))
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Briefcase className="w-3.5 h-3.5" />
                          <span>Assign Trip</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {detailTab === 'transfers' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                        <th className="py-2.5 px-3">Type &amp; Guest</th>
                        <th className="py-2.5 px-3">Route (Pickup → Dropoff)</th>
                        <th className="py-2.5 px-3">Schedule</th>
                        <th className="py-2.5 px-3 text-right">Fee</th>
                        <th className="py-2.5 px-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(activeDetailVehicle.transfers ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400">
                            No airport, hotel, or station transfers scheduled for this vehicle yet.
                          </td>
                        </tr>
                      ) : (
                        (activeDetailVehicle.transfers ?? []).map((tr) => (
                          <tr key={tr.id}>
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-slate-900 dark:text-slate-100">
                                {transferKind(tr)} Transfer
                              </p>
                              <p className="text-slate-500 dark:text-slate-400">
                                {tr.guestName} ({tr.passengers} pax)
                              </p>
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                              {tr.pickupLocation} → {tr.dropoffLocation}
                            </td>
                            <td className="py-2.5 px-3 tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {joinParts(formatShortDate(tr.transferDate), tr.transferTime)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                              {formatCurrency(tr.price, currency)}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <Dropdown
                                aria-label={`Transfer status ${tr.id}`}
                                disabled={!canWrite}
                                value={tr.status}
                                onChange={(e) =>
                                  handleTransferStatus(tr.id, e.target.value as VehicleTransferRecord['status'])
                                }
                                className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
                              >
                                <option value="Scheduled">Scheduled</option>
                                <option value="In Progress">In Progress</option>
                                <option value="Completed">Completed</option>
                                <option value="Cancelled">Cancelled</option>
                              </Dropdown>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {canWrite && (
                  <form
                    onSubmit={handleAddTransfer}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-800/30"
                  >
                    <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Schedule Airport / Hotel / Station Transfer
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className={labelClass}>Transfer Type</label>
                        <Dropdown
                          value={transferType}
                          onChange={(e) => {
                            const nextType = e.target
                              .value as VehicleTransferRecord['transferType'];
                            setTransferType(nextType);
                            const pricing = activeDetailVehicle.pricing;
                            if (pricing) {
                              setTransferPrice(
                                optNum(
                                  nextType === 'Airport'
                                    ? pricing.airportTransferPrice
                                    : nextType === 'Hotel'
                                      ? pricing.hotelTransferPrice
                                      : pricing.stationTransferPrice),
                              );
                            }
                          }}
                          className={inputClass}
                        >
                          <option value="Airport">Airport Transfer</option>
                          <option value="Hotel">Hotel Transfer</option>
                          <option value="Station">Train / Bus Station Transfer</option>
                        </Dropdown>
                      </div>
                      <div>
                        <label className={labelClass}>Guest Name</label>
                        <input
                          required
                          value={transferGuest}
                          onChange={(e) => setTransferGuest(e.target.value)}
                          placeholder="Lead passenger name"
                          className={inputClass}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className={labelClass}>Passengers</label>
                          <input
                            type="number"
                            min={1}
                            max={activeDetailVehicle.capacity}
                            required
                            value={transferPassengers}
                            onChange={(e) => setTransferPassengers(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Price (USD)</label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={transferPrice}
                            onChange={(e) => setTransferPrice(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                      </div>
                      <div>
                        <label className={labelClass}>Pickup Location</label>
                        <input
                          required
                          value={transferPickup}
                          onChange={(e) => setTransferPickup(e.target.value)}
                          placeholder="e.g., Noi Bai Airport (HAN)"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Dropoff Location</label>
                        <input
                          required
                          value={transferDropoff}
                          onChange={(e) => setTransferDropoff(e.target.value)}
                          placeholder="e.g., Old Quarter Hotel"
                          className={inputClass}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className={labelClass}>Date</label>
                          <input
                            type="date"
                            required
                            value={transferDate}
                            onChange={(e) => setTransferDate(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Time</label>
                          <input
                            type="time"
                            value={transferTime}
                            onChange={(e) => setTransferTime(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Schedule Transfer</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {detailTab === 'maintenance' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                        <th className="py-2.5 px-3">Date &amp; Service</th>
                        <th className="py-2.5 px-3">Workshop &amp; Notes</th>
                        <th className="py-2.5 px-3 text-right">Cost</th>
                        <th className="py-2.5 px-3">Next Due</th>
                        <th className="py-2.5 px-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(activeDetailVehicle.maintenanceRecords ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400">
                            No maintenance or servicing records logged yet.
                          </td>
                        </tr>
                      ) : (
                        (activeDetailVehicle.maintenanceRecords ?? []).map((m) => (
                          <tr key={m.id}>
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-slate-900 dark:text-slate-100">
                                {m.serviceType}
                              </p>
                              <p className="text-slate-400 tabular-nums">
                                {formatShortDate(m.serviceDate)}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                              <p className="font-medium">{m.workshop || '—'}</p>
                              {m.notes && <p className="text-slate-400">{m.notes}</p>}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                              {formatCurrency(m.cost, currency)}
                            </td>
                            <td className="py-2.5 px-3 tabular-nums text-slate-600 dark:text-slate-300">
                              {m.nextServiceDate ? formatShortDate(m.nextServiceDate) : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <Dropdown
                                aria-label={`Maintenance status ${m.id}`}
                                disabled={!canWrite}
                                value={m.status}
                                onChange={(e) => submit(() => updateTransportation(activeDetailVehicle.id, {
                                    maintenanceRecords: (
                                      activeDetailVehicle.maintenanceRecords ?? []
                                    ).map((item) =>
                                      item.id === m.id
                                        ? {
                                            ...item,
                                            status: e.target
                                              .value as VehicleMaintenanceRecord['status'],
                                          }
                                        : item,
                                    ),
                                  }))
                                }
                                className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
                              >
                                {uniq(MAINTENANCE_STATUSES, [m.status]).map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </Dropdown>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {canWrite && (
                  <form
                    onSubmit={handleAddMaintenance}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-800/30"
                  >
                    <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Record Maintenance &amp; Servicing
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className={labelClass}>Service / Repair Description</label>
                        <input
                          required
                          value={maintServiceType}
                          onChange={(e) => setMaintServiceType(e.target.value)}
                          placeholder="e.g., 30,000 km Oil Change & Tire Rotation"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Workshop / Garage</label>
                        <input
                          value={maintWorkshop}
                          onChange={(e) => setMaintWorkshop(e.target.value)}
                          placeholder="Service center name"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Service Date</label>
                        <input
                          type="date"
                          required
                          value={maintDate}
                          onChange={(e) => setMaintDate(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Cost (USD)</label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={maintCost}
                          onChange={(e) => setMaintCost(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Status</label>
                        <Dropdown
                          value={maintStatus}
                          onChange={(e) =>
                            setMaintStatus(e.target.value as VehicleMaintenanceRecord['status'])
                          }
                          className={inputClass}
                        >
                          <option value="Completed">Completed</option>
                          <option value="In Progress">In Progress (Marks Maintenance)</option>
                          <option value="Scheduled">Scheduled</option>
                        </Dropdown>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      <div>
                        <label className={labelClass}>Next Service Due</label>
                        <input
                          type="date"
                          value={maintNextDate}
                          onChange={(e) => setMaintNextDate(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-2 flex gap-2">
                        <input
                          value={maintNotes}
                          onChange={(e) => setMaintNotes(e.target.value)}
                          placeholder="Parts replaced or inspection remarks..."
                          className={inputClass}
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Log Servicing</span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            )}

            {detailTab === 'documents' && (
              <div className="space-y-4">
                <form
                  onSubmit={handleSaveInsurance}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Vehicle Insurance Coverage &amp; Expiry
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className={labelClass}>Insurance Provider</label>
                      <input
                        value={editInsProvider}
                        onChange={(e) => setEditInsProvider(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Policy Number</label>
                      <input
                        value={editInsPolicy}
                        onChange={(e) => setEditInsPolicy(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Insurance Expiry Date</label>
                      <input
                        type="date"
                        value={editInsExpiry}
                        onChange={(e) => setEditInsExpiry(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  {canWrite && (
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                      >
                        Update Insurance Details
                      </button>
                    </div>
                  )}
                </form>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Registration &amp; Compliance Documents ({(activeDetailVehicle.documents ?? []).length})
                  </h4>
                  {(activeDetailVehicle.documents ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                      No vehicle registration, permit, or inspection documents uploaded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(activeDetailVehicle.documents ?? []).map((doc) => (
                        <div
                          key={doc.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <DocThumb url={doc.fileUrl} title={doc.title} onOpen={openFile} />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {doc.title}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {doc.docNumber && <span className="font-mono">{doc.docNumber}</span>}
                                {[doc.provider, doc.expiryDate && `Exp ${formatShortDate(doc.expiryDate)}`]
                                  .filter(Boolean)
                                  .map((part, i) => (i === 0 && !doc.docNumber ? part : ` · ${part}`))
                                  .join('')}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={!canWrite}
                              onClick={() => submit(() => updateTransportation(activeDetailVehicle.id, {
                                  documents: (activeDetailVehicle.documents ?? []).map((d) =>
                                    d.id === doc.id ? { ...d, verified: !d.verified } : d,
                                  ),
                                }))
                              }
                              className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer disabled:opacity-50 ${
                                doc.verified
                                  ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30'
                                  : 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {doc.verified ? 'Verified' : 'Verify Doc'}
                            </button>
                            <button
                              type="button"
                              disabled={!canWrite}
                              aria-label={`Delete ${doc.title}`}
                              onClick={() =>
                                handleRemoveDocument(doc)
                              }
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-700 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {canWrite && (
                  <form
                    onSubmit={handleAddDocument}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-800/30"
                  >
                    <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Upload Vehicle Document
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>Document Title</label>
                        <input
                          required
                          value={docTitle}
                          onChange={(e) => setDocTitle(e.target.value)}
                          placeholder="e.g., Technical Inspection Certificate"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Document Number</label>
                        <input
                          value={docNumber}
                          onChange={(e) => setDocNumber(e.target.value)}
                          placeholder="e.g., REG-29B-99421"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Issuing Authority / Insurer</label>
                        <input
                          value={docProvider}
                          onChange={(e) => setDocProvider(e.target.value)}
                          placeholder="Department of Transport"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Expiry Date</label>
                        <input
                          type="date"
                          value={docExpiry}
                          onChange={(e) => setDocExpiry(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{docFileUrl ? 'File Attached ✓' : 'Attach Scan / Image'}</span>
                        <input
                          type="file"
                          accept={DOC_ACCEPT}
                          onChange={handleDocumentFile}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Document</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
