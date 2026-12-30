import React, { useEffect, useMemo, useState } from 'react';
import { ComboInput, Dropdown } from '@/components/ui/dropdown';
import {
  BedDouble,
  Building2,
  CalendarOff,
  Check,
  Eye,
  FileText,
  ImagePlus,
  MapPin,
  MessageSquareWarning,
  Pencil,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { cityCenter, editsTranslated, TRANSLATION_HINT } from '@/components/ws/catalog';
import { api, label, list, type Doc } from '@/lib/ws/core';
import { HOUSE_IN } from '@/lib/ws/model';
import { useAdminStore } from '../../context/AdminStoreContext';
import { uploaded } from '../../data/actions';
import { guessRegion, privateId, privateUrl, ROOM_TYPES } from '../../data/map';
import type { Homestay, HomestayHouseRules, Room } from '../../types/admin';
import { exportToCsv, formatCurrency, formatShortDate, numOr } from '../../utils/csv';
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

const STANDARD_FACILITIES = [
  'Wi-Fi',
  'Parking',
  'Swimming pool',
  'Kitchen',
  'Air conditioning',
  'Breakfast',
  'Washer',
  'Garden',
  'Elevator',
  'Airport shuttle',
];

const REGIONS: Homestay['region'][] = ['Northern Highlands', 'Central Heritage', 'Southern Coast', 'Mekong Delta'];
const OWNER_TYPES = ['Homeowner', 'Provider'];
const PROPERTY_STATUSES = ['Active', 'Pending', 'Inactive', 'Suspended'];
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
const DOC_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
const MAX_PRICE = 100000;
const hintClass = 'mt-1 text-[11px] text-slate-500 dark:text-slate-400';
const smallBtnClass =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer';

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const joinDot = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const isMediaUrl = (url: string) => /^(https?:\/\/|\/)/.test(url);
const safeSrc = (url?: string) => (url && isMediaUrl(url) ? url : undefined);
const isImageFile = (file: File) => file.type.startsWith('image/');

/** Unique options (case-insensitive), keeping the spelling of the first occurrence. */
function mergeOptions(...groups: (string | undefined)[][]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of groups.flat()) {
    const key = (v ?? '').trim().toLowerCase();
    if (!v || !key || seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

/** Options for a select, always including the exact current value. */
function withCurrent(options: string[], current?: string) {
  return current && !options.includes(current) ? [...options, current] : options;
}

/** Facility checklist where an existing facility keeps its own spelling. */
function facilityOptions(presets: string[], current: string[]) {
  const merged = presets.map((p) => current.find((c) => sameText(c, p)) ?? p);
  return Array.from(new Set([...merged, ...current]));
}

function parsePrice(value: string, required: boolean): number | null {
  if (!value.trim()) return required ? null : 0;
  const n = numOr(value, NaN);
  return Number.isFinite(n) && n >= 0 && n <= MAX_PRICE ? n : null;
}

function parseCount(value: string, min: number, max: number, fallback?: number): number | null {
  if (!value.trim()) return fallback ?? null;
  const n = numOr(value, NaN);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

function parseCoords(text: string) {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  // The store only accepts coordinates written with a decimal point.
  const fmt = (v: string) => (v.includes('.') ? v : `${v}.0`);
  return { lat, lng, text: `${fmt(m[1])}, ${fmt(m[2])}` };
}

const COORDS_ERROR = 'Enter the map location as latitude, longitude, for example 16.0544, 108.2022';
const PRICE_ERROR = `Enter a nightly price between 0 and ${MAX_PRICE.toLocaleString('en-US')} USD`;
const URL_ERROR = 'Enter a full image link starting with https://';

type HomestayDetailTab = 'overview' | 'media' | 'verification' | 'rules';

const getEffectiveStatus = (h: Homestay): NonNullable<Homestay['propertyStatus']> => {
  if (h.propertyStatus) return h.propertyStatus;
  if (h.approvalStatus === 'Approved') return 'Active';
  if (h.approvalStatus === 'Suspended') return 'Suspended';
  if (h.approvalStatus === 'Rejected') return 'Inactive';
  return 'Pending';
};

const isPendingStay = (h: Homestay) =>
  getEffectiveStatus(h) === 'Pending' || h.approvalStatus === 'Pending Approval';

export function HomestayManagementView() {
  const { state, ws, hasPermission, addHomestay, approveHomestay, updateHomestay, upload, openFile, notify, saving } =
    useAdminStore();
  const { m } = ws;
  const currency = state.settings.currency;
  const canWrite = hasPermission('write');
  const canApprove = hasPermission('approve');
  const nav = ws.nav.module === 'homestays' && !ws.nav.tab ? ws.nav : null;
  const navStay = nav?.id ? state.homestays.find((h) => h.id === nav.id) : undefined;

  const [search, setSearch] = useState(nav?.q ?? '');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'Active' | 'Pending' | 'Inactive' | 'Suspended' | 'Featured'
  >('ALL');
  const [addOpen, setAddOpen] = useState(Boolean(nav?.create && canWrite));

  // Selected homestay by ID for live inspect/manage modal
  const [selectedHomestayId, setSelectedHomestayId] = useState<string | null>(navStay?.id ?? null);
  const [detailTab, setDetailTab] = useState<HomestayDetailTab>('overview');

  // Edit Homestay modal state
  const [editingHomestayId, setEditingHomestayId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editProvince, setEditProvince] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editMapLocation, setEditMapLocation] = useState('');
  const [editRegion, setEditRegion] = useState<Homestay['region']>('Central Heritage');
  const [editOwnerType, setEditOwnerType] = useState<'Homeowner' | 'Provider'>('Homeowner');
  const [editHostName, setEditHostName] = useState('');
  const [editHostEmail, setEditHostEmail] = useState('');
  const [editHostPhone, setEditHostPhone] = useState('');
  const [editTotalRooms, setEditTotalRooms] = useState('1');
  const [editBasePrice, setEditBasePrice] = useState('');
  const [editPropertyStatus, setEditPropertyStatus] =
    useState<NonNullable<Homestay['propertyStatus']>>('Active');
  const [editFeatured, setEditFeatured] = useState(false);

  // Add Homestay form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [province, setProvince] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [mapInput, setMapLocation] = useState<string | null>(null);
  const [regionChoice, setRegion] = useState<Homestay['region'] | ''>('');
  const [ownerType, setOwnerType] = useState<'Homeowner' | 'Provider'>('Homeowner');
  const [hostName, setHostName] = useState('');
  const [hostEmail, setHostEmail] = useState('');
  const [hostPhone, setHostPhone] = useState('');
  const [totalRooms, setTotalRooms] = useState('1');
  const [basePrice, setBasePrice] = useState('');
  const [featured, setFeatured] = useState(false);

  // Media, facilities, approval & rules state inside Inspect modal
  const [newImageUrl, setNewImageUrl] = useState('');
  const [replacingIndex, setReplacingIndex] = useState<number | null>(null);
  const [replaceImageUrl, setReplaceImageUrl] = useState('');
  const [customFacility, setCustomFacility] = useState('');
  const [approvalFeedback, setApprovalFeedback] = useState(navStay?.approvalNote ?? '');
  const [verificationNotes, setVerificationNotes] = useState(navStay?.verification?.notes ?? '');
  const [additionalRulesInput, setAdditionalRulesInput] = useState(navStay?.houseRules?.additionalRules ?? '');
  const [checkInInput, setCheckInInput] = useState(navStay?.houseRules?.checkInTime ?? '');
  const [checkOutInput, setCheckOutInput] = useState(navStay?.houseRules?.checkOutTime ?? '');

  const selectedHomestay = useMemo(
    () => state.homestays.find((h) => h.id === selectedHomestayId) ?? null,
    [state.homestays, selectedHomestayId],
  );
  const editingHomestay = state.homestays.find((h) => h.id === editingHomestayId) ?? null;
  const roomsOf = (id: string) => state.rooms.filter((r) => r.homestayId === id);
  const editHasRooms = editingHomestay ? roomsOf(editingHomestay.id).length > 0 : false;
  const selectedRooms = selectedHomestay ? roomsOf(selectedHomestay.id) : [];
  const selectedDocs = selectedHomestay
    ? list<Doc>(m.ext('homestays', selectedHomestay.id).documents).filter((d) => d.id && !d.noFile)
    : [];

  const editStay = editingHomestay ? m.stayById.get(editingHomestay.id) : undefined;
  const editCore = editStay?.core;
  const showTranslationHint =
    !!editCore &&
    editsTranslated([editCore.title, editName], [editCore.summary, editDescription], [editCore.city, editCity], [editCore.neighborhood, editDistrict.trim() || editCity]);

  const knownCity = cityCenter(city, province);
  const mapLocation = mapInput ?? (knownCity ? `${knownCity.lat}, ${knownCity.lng}` : '');
  const knownDestination = state.destinations.find((d) => sameText(d.name, city));
  const region: Homestay['region'] =
    regionChoice || knownDestination?.region || guessRegion(`${city} ${province}`, parseCoords(mapLocation)?.lat);

  const findProvider = (value: string) =>
    value.trim() ? m.providers.find((p) => sameText(String(p.name ?? ''), value)) : undefined;

  const hostHint = (value: string) => {
    if (!value.trim()) return 'Leave the owner name empty to keep this as an in-house listing.';
    return findProvider(value)
      ? 'This listing will be linked to the existing owner or provider.'
      : 'A new owner or provider record will be created with this name.';
  };

  /** Picking a known owner fills in their contact details; switching away drops the inherited ones. */
  const changeHost = (
    next: string,
    cur: { name: string; email: string; phone: string },
    set: { name: (v: string) => void; email: (v: string) => void; phone: (v: string) => void; type: (v: 'Homeowner' | 'Provider') => void },
    original?: Homestay | null,
  ) => {
    set.name(next);
    const contactOf = (value: string) => {
      if (original && original.hostName && sameText(original.hostName, value)) {
        return { email: original.hostEmail, phone: original.hostPhone ?? '', type: original.ownerType ?? 'Homeowner' };
      }
      const p = findProvider(value);
      return p
        ? { email: String(p.email ?? ''), phone: String(p.phone ?? ''), type: (p.type && p.type !== 'host' ? 'Provider' : 'Homeowner') as 'Homeowner' | 'Provider' }
        : null;
    };
    const target = contactOf(next);
    const before = contactOf(cur.name);
    if (target) {
      if (target.email || before?.email === cur.email) set.email(target.email);
      if (target.phone || before?.phone === cur.phone) set.phone(target.phone);
      set.type(target.type);
    } else if (before) {
      if (before.email === cur.email) set.email('');
      if (before.phone === cur.phone) set.phone('');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.homestays.filter((h) => {
      const effectiveStatus = getEffectiveStatus(h);
      if (statusFilter === 'Featured') {
        if (!h.featured) return false;
      } else if (statusFilter === 'Pending') {
        if (!isPendingStay(h)) return false;
      } else if (statusFilter !== 'ALL' && effectiveStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        h.name.toLowerCase().includes(q) ||
        h.location.toLowerCase().includes(q) ||
        (h.province ?? '').toLowerCase().includes(q) ||
        (h.city ?? '').toLowerCase().includes(q) ||
        (h.district ?? '').toLowerCase().includes(q) ||
        h.hostName.toLowerCase().includes(q) ||
        h.id.toLowerCase().includes(q)
      );
    });
  }, [state.homestays, search, statusFilter]);

  const invalid = (text: string) => notify(text, 'error');

  const openDetailModal = (h: Homestay, tab: HomestayDetailTab = 'overview') => {
    setSelectedHomestayId(h.id);
    setDetailTab(tab);
    setNewImageUrl('');
    setReplacingIndex(null);
    setReplaceImageUrl('');
    setCustomFacility('');
    setApprovalFeedback(h.approvalNote ?? '');
    setVerificationNotes(h.verification?.notes ?? '');
    setAdditionalRulesInput(h.houseRules?.additionalRules ?? '');
    setCheckInInput(h.houseRules?.checkInTime ?? '');
    setCheckOutInput(h.houseRules?.checkOutTime ?? '');
  };

  const openEditModal = (h: Homestay) => {
    setEditingHomestayId(h.id);
    setEditName(h.name);
    setEditDescription(h.description ?? '');
    setEditAddress(h.address ?? '');
    setEditProvince(h.province ?? '');
    setEditCity(h.city ?? '');
    setEditDistrict(h.district ?? '');
    setEditMapLocation(h.mapLocation ?? '');
    setEditRegion(h.region);
    setEditOwnerType(h.ownerType ?? 'Homeowner');
    setEditHostName(h.hostName);
    setEditHostEmail(h.hostEmail);
    setEditHostPhone(h.hostPhone ?? '');
    setEditTotalRooms(String(h.totalRooms ?? 0));
    setEditBasePrice(String(h.basePricePerNight ?? 0));
    setEditPropertyStatus(getEffectiveStatus(h));
    setEditFeatured(Boolean(h.featured));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const old = editingHomestay;
    if (!old || saving) return;
    if (!editName.trim()) return invalid('Enter the property name');
    if (!editDescription.trim()) return invalid('Enter a description');
    if (!editCity.trim()) return invalid('Enter the city');
    const price = parsePrice(editBasePrice, true);
    if (price === null) return invalid(PRICE_ERROR);
    const rooms = editHasRooms ? old.totalRooms : parseCount(editTotalRooms, 0, 500, old.totalRooms);
    if (rooms === null) return invalid('Enter a whole number of rooms between 0 and 500');

    const patch: Partial<Homestay> = {
      name: editName.trim(),
      description: editDescription.trim(),
      address: editAddress.trim(),
      province: editProvince.trim(),
      city: editCity.trim(),
      district: editDistrict.trim(),
      basePricePerNight: price,
      propertyStatus: editPropertyStatus,
      featured: editFeatured,
    };
    const coordsText = editMapLocation.trim();
    if (coordsText !== (old.mapLocation ?? '')) {
      if (!coordsText) return invalid('Saved coordinates cannot be removed. Enter new coordinates or restore the previous ones.');
      const coords = parseCoords(coordsText);
      if (!coords) return invalid(COORDS_ERROR);
      patch.mapLocation = coords.text;
    }
    if (!editHasRooms) patch.totalRooms = rooms;
    if (editRegion !== old.region) patch.region = editRegion;
    if (editOwnerType !== (old.ownerType ?? 'Homeowner')) patch.ownerType = editOwnerType;
    const host = { hostName: editHostName.trim(), hostEmail: editHostEmail.trim(), hostPhone: editHostPhone.trim() };
    if (host.hostName !== old.hostName || host.hostEmail !== old.hostEmail || host.hostPhone !== (old.hostPhone ?? '')) {
      Object.assign(patch, host);
    }

    if (await updateHomestay(old.id, patch)) setEditingHomestayId(null);
  };

  const handleExport = () => {
    exportToCsv(
      'an-viet-homestays.csv',
      [
        { key: 'id', label: 'Property ID', accessor: (h) => h.id },
        { key: 'name', label: 'Property Name', accessor: (h) => h.name },
        { key: 'location', label: 'Location', accessor: (h) => h.location },
        { key: 'province', label: 'Province', accessor: (h) => h.province ?? '' },
        { key: 'city', label: 'City', accessor: (h) => h.city ?? '' },
        { key: 'district', label: 'District', accessor: (h) => h.district ?? '' },
        { key: 'region', label: 'Region', accessor: (h) => h.region },
        { key: 'ownerType', label: 'Owner Type', accessor: (h) => (h.hostName ? h.ownerType ?? '' : '') },
        { key: 'hostName', label: 'Host Name', accessor: (h) => h.hostName },
        { key: 'totalRooms', label: 'Rooms', accessor: (h) => h.totalRooms },
        { key: 'basePricePerNight', label: 'Base Rate (USD)', accessor: (h) => h.basePricePerNight },
        { key: 'featured', label: 'Featured', accessor: (h) => (h.featured ? 'Yes' : 'No') },
        { key: 'propertyStatus', label: 'Property Status', accessor: (h) => getEffectiveStatus(h) },
        { key: 'approvalStatus', label: 'Approval Status', accessor: (h) => h.approvalStatus },
      ],
      filtered,
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) return invalid('Enter the property name');
    if (!city.trim()) return invalid('Enter the city');
    const coords = parseCoords(mapLocation);
    if (!coords) return invalid(COORDS_ERROR);
    const price = parsePrice(basePrice, true);
    if (price === null) return invalid(PRICE_ERROR);
    const rooms = parseCount(totalRooms, 0, 500, 1);
    if (rooms === null) return invalid('Enter a whole number of rooms between 0 and 500');
    const needsApproval = Boolean(state.settings.requireApproval);
    const ok = await addHomestay({
      name: name.trim(),
      description: description.trim(),
      address: address.trim(),
      province: province.trim(),
      city: city.trim(),
      district: district.trim(),
      mapLocation: coords.text,
      region,
      ...(hostName.trim() ? { ownerType } : {}),
      hostName: hostName.trim(),
      hostEmail: hostEmail.trim(),
      hostPhone: hostPhone.trim(),
      totalRooms: rooms,
      basePricePerNight: price,
      approvalStatus: needsApproval ? 'Pending Approval' : 'Approved',
      propertyStatus: needsApproval ? 'Pending' : 'Active',
      featured,
      facilities: [],
      images: [],
    });
    if (!ok) return;
    setName('');
    setDescription('');
    setAddress('');
    setProvince('');
    setCity('');
    setDistrict('');
    setMapLocation(null);
    setRegion('');
    setOwnerType('Homeowner');
    setHostName('');
    setHostEmail('');
    setHostPhone('');
    setTotalRooms('1');
    setBasePrice('');
    setFeatured(false);
    setAddOpen(false);
  };

  const handleAddImageUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = newImageUrl.trim();
    if (!selectedHomestay || !url) return;
    if (!isMediaUrl(url)) return invalid(URL_ERROR);
    const currentImages = selectedHomestay.images ?? [];
    if (currentImages.includes(url)) return invalid('This photo is already in the gallery');
    if (await updateHomestay(selectedHomestay.id, { images: [...currentImages, url] })) setNewImageUrl('');
  };

  const handleUploadImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedHomestay) return;
    if (!isImageFile(file)) return invalid('Upload a JPG, PNG, or WebP image');
    const url = await upload(file);
    if (!url) return;
    await updateHomestay(selectedHomestay.id, { images: [...(selectedHomestay.images ?? []), url] });
  };

  const handleSetPrimaryImage = (index: number) => {
    if (!selectedHomestay) return;
    const currentImages = [...(selectedHomestay.images ?? [])];
    const [picked] = currentImages.splice(index, 1);
    if (!picked) return;
    void updateHomestay(selectedHomestay.id, {
      images: [picked, ...currentImages],
    });
  };

  const handleSaveReplaceImage = async (index: number) => {
    const url = replaceImageUrl.trim();
    if (!selectedHomestay || !url) return;
    if (!isMediaUrl(url)) return invalid(URL_ERROR);
    const currentImages = [...(selectedHomestay.images ?? [])];
    currentImages[index] = url;
    if (!(await updateHomestay(selectedHomestay.id, { images: currentImages }))) return;
    setReplacingIndex(null);
    setReplaceImageUrl('');
  };

  const handleDeleteImage = (index: number) => {
    if (!selectedHomestay) return;
    const currentImages = (selectedHomestay.images ?? []).filter((_, idx) => idx !== index);
    if (!currentImages.length) return invalid('A property needs at least one photo. Use Update to replace it.');
    void updateHomestay(selectedHomestay.id, { images: currentImages });
  };

  const toggleFacility = (facility: string) => {
    if (!selectedHomestay) return;
    const current = selectedHomestay.facilities ?? [];
    const exists = current.includes(facility);
    void updateHomestay(selectedHomestay.id, {
      facilities: exists ? current.filter((f) => f !== facility) : [...current, facility],
    });
  };

  const handleAddCustomFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHomestay || !customFacility.trim()) return;
    const trimmed = customFacility.trim();
    const current = selectedHomestay.facilities ?? [];
    if (!current.some((f) => sameText(f, trimmed))) {
      if (!(await updateHomestay(selectedHomestay.id, { facilities: [...current, trimmed] }))) return;
    }
    setCustomFacility('');
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedHomestay) return;
    const id = privateId(await upload(file, false));
    const doc = id ? uploaded.get(id) : undefined;
    if (!doc) return;
    const documents = [...list<Doc>(m.ext('homestays', selectedHomestay.id).documents), doc];
    await ws.run(() => api.patch('homestays', selectedHomestay.id, { documents }), 'Document added');
  };

  const handleRemoveDoc = async (doc: Doc) => {
    if (!selectedHomestay) return;
    if (!(await ws.confirm(`Remove ${doc.name || 'this document'}?`, 'Remove'))) return;
    const documents = list<Doc>(m.ext('homestays', selectedHomestay.id).documents).filter((d) => d.id !== doc.id);
    await ws.run(() => api.patch('homestays', selectedHomestay.id, { documents }), 'Document removed');
  };

  const handleDecision = async (decision: 'Approved' | 'Rejected' | 'Changes Requested') => {
    if (!selectedHomestay) return;
    const note = approvalFeedback.trim();
    if (decision === 'Changes Requested' && !note) return invalid('Describe the changes you are requesting');
    if ((await approveHomestay(selectedHomestay.id, decision, decision === 'Approved' ? '' : note)) && decision === 'Approved') {
      setApprovalFeedback('');
    }
  };

  const saveRules = (patch: Partial<HomestayHouseRules> = {}) => {
    if (!selectedHomestay) return;
    void updateHomestay(selectedHomestay.id, {
      houseRules: {
        checkInTime: checkInInput,
        checkOutTime: checkOutInput,
        smokingAllowed: selectedHomestay.houseRules?.smokingAllowed ?? false,
        petsAllowed: selectedHomestay.houseRules?.petsAllowed ?? false,
        additionalRules: additionalRulesInput.trim(),
        ...patch,
      },
    });
  };

  const mapLink = (text?: string) => {
    const c = parseCoords(text ?? '');
    if (!c) return '';
    return state.settings.mapProvider === 'google'
      ? `https://www.google.com/maps?q=${c.lat},${c.lng}`
      : `https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lng}#map=15/${c.lat}/${c.lng}`;
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Homestay"
        description="Manage homestay listings, property details, photo galleries, facilities, location coordinates, owner assignments, verification, approvals, featured promotion, and house rules."
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search properties, province, city, district, or hosts..."
        onExportCsv={handleExport}
        primaryActionLabel="Add Homestay"
        primaryActionDisabled={!canWrite}
        onPrimaryAction={() => setAddOpen(true)}
        extraFilters={
          <FilterTabs
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'ALL', label: 'All', count: state.homestays.length },
              {
                value: 'Active',
                label: 'Active',
                count: state.homestays.filter((h) => getEffectiveStatus(h) === 'Active').length,
              },
              {
                value: 'Pending',
                label: 'Pending',
                count: state.homestays.filter(isPendingStay).length,
              },
              {
                value: 'Inactive',
                label: 'Inactive',
                count: state.homestays.filter((h) => getEffectiveStatus(h) === 'Inactive').length,
              },
              {
                value: 'Suspended',
                label: 'Suspended',
                count: state.homestays.filter((h) => getEffectiveStatus(h) === 'Suspended').length,
              },
              {
                value: 'Featured',
                label: 'Featured',
                count: state.homestays.filter((h) => Boolean(h.featured)).length,
              },
            ]}
          />
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          title={state.homestays.length ? 'No homestays found' : 'No homestays yet'}
          description={
            state.homestays.length
              ? 'No properties match your active search or status filter.'
              : 'Properties you add will appear here.'
          }
          actionLabel="Add Homestay"
          onAction={canWrite ? () => setAddOpen(true) : undefined}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Property</th>
                  <th className="py-3 px-4 whitespace-nowrap">Location</th>
                  <th className="py-3 px-4 whitespace-nowrap">Owner</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Rooms</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Base Rate</th>
                  <th className="py-3 px-4 whitespace-nowrap">Approval</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-center whitespace-nowrap">Featured</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((h) => {
                  const effectiveStatus = getEffectiveStatus(h);
                  const coverSrc = h.images?.[0] ?? h.imageUrl;

                  return (
                    <tr
                      key={h.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetailModal(h)}
                          className="flex items-center gap-3 text-left group cursor-pointer"
                        >
                          <MediaThumb src={coverSrc} alt={h.name} />
                          <div>
                            <p className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400">
                              {h.name}
                            </p>
                            <p className="text-xs text-slate-500 max-w-xs truncate" title={h.id}>
                              {joinDot(
                                h.id,
                                plural(h.images?.length ?? (coverSrc ? 1 : 0), 'photo'),
                                h.createdAt && formatShortDate(h.createdAt),
                              )}
                            </p>
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                          {h.city || h.location || '—'}
                          {h.province && h.province !== h.city ? `, ${h.province}` : ''}
                        </p>
                        <p className="text-xs text-slate-400">
                          {h.district && h.district !== h.city ? `${h.district} · ` : ''}
                          {h.region}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                          {h.hostName || HOUSE_IN}
                        </p>
                        <p className="text-xs text-slate-400">
                          {joinDot(h.hostName && h.ownerType, h.hostEmail || h.hostPhone)}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {h.totalRooms}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {formatCurrency(h.basePricePerNight, currency)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        <StatusText status={h.approvalStatus} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        <StatusText status={effectiveStatus} />
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!canWrite || saving}
                          onClick={() => updateHomestay(h.id, { featured: !h.featured })}
                          title={h.featured ? 'Remove from featured properties' : 'Promote as featured homestay'}
                          aria-label={`Toggle featured for ${h.name}`}
                          className={`p-1.5 rounded-md transition-colors cursor-pointer disabled:opacity-40 ${
                            h.featured
                              ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                              : 'text-slate-300 dark:text-slate-600 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Star className={`w-4 h-4 ${h.featured ? 'fill-amber-400' : ''}`} />
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetailModal(h)}
                            title="Manage photos, facilities, verification, approval & rules"
                            aria-label={`Inspect ${h.name}`}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => openEditModal(h)}
                              title="Edit homestay information"
                              aria-label={`Edit ${h.name}`}
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {h.approvalStatus === 'Pending Approval' && canApprove && (
                            <>
                              <button
                                type="button"
                                onClick={() => approveHomestay(h.id, 'Approved')}
                                title="Approve property"
                                aria-label={`Approve ${h.name}`}
                                className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => approveHomestay(h.id, 'Rejected')}
                                title="Reject property"
                                aria-label={`Reject ${h.name}`}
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

      <datalist id="homestay-cities">
        {m.destinations.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
      <datalist id="homestay-owners">
        {mergeOptions(m.providers.map((p) => String(p.name ?? ''))).map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>

      {/* Add Homestay Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Homestay Property"
        subtitle={
          state.settings.requireApproval
            ? 'Create a new property listing. It stays hidden until it is approved.'
            : 'Create a new property listing with location and owner details'
        }
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Property Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Mai Chau Valley House"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Region</label>
              <Dropdown
                value={region}
                onChange={(e) => setRegion(e.target.value as Homestay['region'])}
                className={inputClass}
              >
                {REGIONS.map((rg) => (
                  <option key={rg} value={rg}>
                    {rg}
                  </option>
                ))}
              </Dropdown>
            </div>
          </div>

          <div>
            <label className={labelClass}>Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Highlights, setting, and guest experience (optional)..."
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Province</label>
              <input
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                placeholder="e.g., Hoa Binh"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>City / Town</label>
              <ComboInput
                required
                list="homestay-cities"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g., Mai Chau"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>District / Commune</label>
              <input
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="e.g., Chieng Chau"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Street Address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g., Lac Village 24"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Map Coordinates (lat, lng)</label>
              <input
                required
                value={mapLocation}
                onChange={(e) => setMapLocation(e.target.value)}
                onBlur={() => { if (!mapInput?.trim()) setMapLocation(null); }}
                placeholder="e.g., 20.6601, 105.0835"
                className={inputClass}
              />
              <p className={hintClass}>
                {mapInput === null && knownCity
                  ? `Filled with the center of ${knownCity.name}. Adjust it for an exact pin.`
                  : 'Required. Filled automatically for well-known cities.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className={labelClass}>Owner Type</label>
              <Dropdown
                value={ownerType}
                onChange={(e) => setOwnerType(e.target.value as 'Homeowner' | 'Provider')}
                className={inputClass}
              >
                <option value="Homeowner">Homeowner</option>
                <option value="Provider">Provider</option>
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Owner Name</label>
              <ComboInput
                list="homestay-owners"
                value={hostName}
                onChange={(e) =>
                  changeHost(
                    e.target.value,
                    { name: hostName, email: hostEmail, phone: hostPhone },
                    { name: setHostName, email: setHostEmail, phone: setHostPhone, type: setOwnerType },
                  )
                }
                placeholder="Optional"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Contact Email</label>
              <input
                type="email"
                value={hostEmail}
                onChange={(e) => setHostEmail(e.target.value)}
                placeholder="owner@example.vn"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Contact Phone</label>
              <input
                value={hostPhone}
                onChange={(e) => setHostPhone(e.target.value)}
                placeholder="+84 912 000 000"
                className={inputClass}
              />
            </div>
            <p className={`${hintClass} sm:col-span-4 -mt-2`}>{hostHint(hostName)}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className={labelClass}>Total Rooms</label>
              <input
                type="number"
                min={0}
                max={500}
                step={1}
                value={totalRooms}
                onChange={(e) => setTotalRooms(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Base Nightly Rate (USD)</label>
              <input
                type="number"
                required
                min={0}
                max={MAX_PRICE}
                step="any"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <label className="flex items-center gap-2 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              <span>Promote as Featured Homestay</span>
            </label>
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
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Add Property
            </button>
          </div>
        </form>
      </Modal>

      {/* Homestay Full Management Modal */}
      <Modal
        open={Boolean(selectedHomestay)}
        onClose={() => setSelectedHomestayId(null)}
        title={selectedHomestay ? selectedHomestay.name : ''}
        subtitle={
          selectedHomestay
            ? joinDot(
                selectedHomestay.id,
                selectedHomestay.location,
                selectedHomestay.hostName ? `${selectedHomestay.ownerType ?? 'Homeowner'}: ${selectedHomestay.hostName}` : HOUSE_IN,
              )
            : ''
        }
        maxWidthClass="max-w-3xl"
      >
        {selectedHomestay && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <FilterTabs<HomestayDetailTab>
                value={detailTab}
                onChange={setDetailTab}
                options={[
                  { value: 'overview', label: 'Info, Location & Status' },
                  {
                    value: 'media',
                    label: 'Images & Facilities',
                    count: (selectedHomestay.images?.length ?? 0) + (selectedHomestay.facilities?.length ?? 0),
                  },
                  { value: 'verification', label: 'Verification & Approval' },
                  { value: 'rules', label: 'House Rules' },
                ]}
              />

              {canWrite && (
                <button
                  type="button"
                  onClick={() => openEditModal(selectedHomestay)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Property</span>
                </button>
              )}
            </div>

            {/* Tab 1: Property Info, Location Management, Owner Assignment, Status & Featured */}
            {detailTab === 'overview' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pb-4 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <div className="col-span-2 sm:col-span-3">
                    <span className="text-slate-500">Description</span>
                    <p className="mt-1 text-slate-800 dark:text-slate-200 leading-relaxed">
                      {selectedHomestay.description?.trim() || 'No description provided yet.'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Address</span>
                    <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                      {selectedHomestay.address?.trim() || selectedHomestay.location || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Province / City / District</span>
                    <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                      {mergeOptions([selectedHomestay.province, selectedHomestay.city, selectedHomestay.district]).join(' · ') ||
                        selectedHomestay.location ||
                        '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Map Coordinates</span>
                    <p className="mt-1 inline-flex items-center gap-1 font-mono text-slate-900 dark:text-slate-100">
                      <MapPin className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                      {mapLink(selectedHomestay.mapLocation) ? (
                        <a
                          href={mapLink(selectedHomestay.mapLocation)}
                          target="_blank"
                          rel="noreferrer"
                          title="Open in maps"
                          className="hover:underline"
                        >
                          {selectedHomestay.mapLocation}
                        </a>
                      ) : (
                        <span>{selectedHomestay.mapLocation?.trim() || 'Not pinned'}</span>
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Assigned Owner</span>
                    <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                      {selectedHomestay.hostName
                        ? `${selectedHomestay.hostName} (${selectedHomestay.ownerType ?? 'Homeowner'})`
                        : HOUSE_IN}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Contact Email & Phone</span>
                    <p className="mt-1 text-slate-800 dark:text-slate-200">
                      {joinDot(selectedHomestay.hostEmail, selectedHomestay.hostPhone) || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Rooms & Base Rate</span>
                    <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {plural(selectedHomestay.totalRooms, 'room')} ·{' '}
                      {formatCurrency(selectedHomestay.basePricePerNight, currency)}/night
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <p className="text-slate-500 dark:text-slate-400">
                    {selectedRooms.length
                      ? `${plural(selectedRooms.length, 'room type')} tracked in Room Management.`
                      : 'No room records yet. This property is booked as a whole.'}
                  </p>
                  {selectedRooms.length > 0 && ws.sees('rooms') && (
                    <button
                      type="button"
                      onClick={() => ws.go({ module: 'rooms', preset: { staySlug: selectedHomestay.id } })}
                      className={smallBtnClass}
                    >
                      <BedDouble className="w-3.5 h-3.5" />
                      <span>View Rooms</span>
                    </button>
                  )}
                  {selectedRooms.length === 0 && ws.can('rooms') && (
                    <button
                      type="button"
                      onClick={() => ws.go({ module: 'rooms', create: true, preset: { staySlug: selectedHomestay.id } })}
                      className={smallBtnClass}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Room</span>
                    </button>
                  )}
                </div>

                {/* Property Status & Featured Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Property Status
                      </span>
                      <StatusText status={getEffectiveStatus(selectedHomestay)} />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['Active', 'Inactive', 'Pending', 'Suspended'] as const).map((st) => {
                        const active = getEffectiveStatus(selectedHomestay) === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={!canWrite || active}
                            onClick={() =>
                              updateHomestay(selectedHomestay.id, { propertyStatus: st })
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
                        Featured Homestay Promotion
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          selectedHomestay.featured
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {selectedHomestay.featured ? 'Featured on Website' : 'Standard Listing'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() =>
                        updateHomestay(selectedHomestay.id, {
                          featured: !selectedHomestay.featured,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-40 ${
                        selectedHomestay.featured
                          ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${selectedHomestay.featured ? 'fill-amber-400 text-amber-500' : ''}`}
                      />
                      <span>
                        {selectedHomestay.featured
                          ? 'Remove Featured Promotion'
                          : 'Promote as Featured Homestay'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Property Images & Facilities */}
            {detailTab === 'media' && (
              <div className="space-y-6">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Property Images ({(selectedHomestay.images ?? []).length})
                    </h3>
                    {canWrite && (
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{saving ? 'Saving…' : 'Upload Photo'}</span>
                        <input
                          type="file"
                          accept={IMAGE_ACCEPT}
                          disabled={saving}
                          onChange={handleUploadImageFile}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>

                  <form onSubmit={handleAddImageUrl} className="flex gap-2 mb-4">
                    <input
                      value={newImageUrl}
                      disabled={!canWrite}
                      onChange={(e) => setNewImageUrl(e.target.value)}
                      placeholder="Paste an image URL (https://...)"
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={saving || !canWrite || !newImageUrl.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Add URL</span>
                    </button>
                  </form>

                  {(selectedHomestay.images ?? []).length === 0 ? (
                    <div className="py-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-500">
                      <Building2 className="w-6 h-6 mx-auto mb-2 text-slate-400" />
                      No property photos uploaded yet. Upload a file or add an image URL above.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(selectedHomestay.images ?? []).map((img, idx) => (
                        <div
                          key={`${img}-${idx}`}
                          className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                        >
                          <img
                            src={safeSrc(img)}
                            alt={`${selectedHomestay.name} photo ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-36 object-cover rounded-md bg-slate-100 dark:bg-slate-800"
                          />
                          {replacingIndex === idx ? (
                            <div className="flex gap-1.5">
                              <input
                                value={replaceImageUrl}
                                onChange={(e) => setReplaceImageUrl(e.target.value)}
                                placeholder="New image URL..."
                                className="flex-1 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveReplaceImage(idx)}
                                className="px-2 py-1 text-xs font-medium rounded bg-teal-700 text-white cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setReplacingIndex(null)}
                                className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-600 dark:text-slate-300">
                                {idx === 0 ? 'Primary Cover' : `Gallery Photo #${idx + 1}`}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {idx !== 0 && canWrite && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetPrimaryImage(idx)}
                                    className="text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                                  >
                                    Set Cover
                                  </button>
                                )}
                                {canWrite && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplacingIndex(idx);
                                      setReplaceImageUrl(img);
                                    }}
                                    className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                                  >
                                    Update
                                  </button>
                                )}
                                {canWrite && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteImage(idx)}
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

                {/* Property Facilities */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Property Facilities ({(selectedHomestay.facilities ?? []).length} enabled)
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {facilityOptions(STANDARD_FACILITIES, selectedHomestay.facilities ?? []).map((fac) => {
                      const active = (selectedHomestay.facilities ?? []).includes(fac);
                      return (
                        <button
                          key={fac}
                          type="button"
                          disabled={!canWrite || saving}
                          onClick={() => toggleFacility(fac)}
                          className={`flex items-center justify-between px-3 py-2 text-xs rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                            active
                              ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-slate-100 font-medium'
                              : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <span className="truncate">{fac}</span>
                          {active && <Check className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <form onSubmit={handleAddCustomFacility} className="flex gap-2">
                    <input
                      value={customFacility}
                      disabled={!canWrite}
                      onChange={(e) => setCustomFacility(e.target.value)}
                      placeholder="Add custom facility (e.g., Sauna, Kayak Rental)..."
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={saving || !canWrite || !customFacility.trim()}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Facility</span>
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* Tab 3: Property Verification & Approval */}
            {detailTab === 'verification' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                    Property Ownership & Required Documents
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {(
                      [
                        { key: 'ownershipDoc', label: 'Property Ownership Deed' },
                        { key: 'identityVerified', label: 'Owner / Provider ID' },
                        { key: 'safetyCompliance', label: 'Fire & Safety Permit' },
                      ] as const
                    ).map((doc) => {
                      const checked = Boolean(selectedHomestay.verification?.[doc.key]);
                      return (
                        <div
                          key={doc.key}
                          className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                              {doc.label}
                            </p>
                            <p
                              className={`text-xs font-medium mt-0.5 ${
                                checked
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {checked ? 'Verified' : 'Pending Review'}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={!canApprove || saving}
                            onClick={() =>
                              updateHomestay(selectedHomestay.id, {
                                verification: {
                                  ownershipDoc: selectedHomestay.verification?.ownershipDoc ?? false,
                                  identityVerified:
                                    selectedHomestay.verification?.identityVerified ?? false,
                                  safetyCompliance:
                                    selectedHomestay.verification?.safetyCompliance ?? false,
                                  notes: verificationNotes,
                                  [doc.key]: !checked,
                                },
                              })
                            }
                            className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer disabled:opacity-40 ${
                              checked
                                ? 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                : 'border-emerald-700 bg-emerald-700 text-white'
                            }`}
                          >
                            {checked ? 'Revoke' : 'Verify'}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-3 flex gap-2">
                    <input
                      value={verificationNotes}
                      disabled={!canApprove}
                      onChange={(e) => setVerificationNotes(e.target.value)}
                      placeholder="Document review notes (e.g., permit reference number)..."
                      className={inputClass}
                    />
                    <button
                      type="button"
                      disabled={!canApprove}
                      onClick={() =>
                        updateHomestay(selectedHomestay.id, {
                          verification: {
                            ownershipDoc: selectedHomestay.verification?.ownershipDoc ?? false,
                            identityVerified: selectedHomestay.verification?.identityVerified ?? false,
                            safetyCompliance: selectedHomestay.verification?.safetyCompliance ?? false,
                            notes: verificationNotes.trim(),
                          },
                        })
                      }
                      className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                    >
                      Save Note
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Ownership Documents ({selectedDocs.length})
                    </h3>
                    {canWrite && (
                      <label className={smallBtnClass}>
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Document</span>
                        <input
                          type="file"
                          accept={DOC_ACCEPT}
                          disabled={saving}
                          onChange={handleUploadDoc}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>
                  {selectedDocs.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No documents uploaded. PDF or image files stay private to admins.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {selectedDocs.map((doc) => (
                        <div key={doc.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() => openFile(privateUrl(doc.id) ?? '')}
                            className="inline-flex items-center gap-2 min-w-0 text-slate-800 dark:text-slate-200 hover:underline cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                            <span className="truncate">{doc.name || 'Document'}</span>
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => handleRemoveDoc(doc)}
                              title="Remove document"
                              aria-label={`Remove ${doc.name || 'document'}`}
                              className="p-1 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Property Approval Workflow: Approve, Reject, or Request Changes */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Property Approval Decision
                    </h3>
                    <StatusText status={selectedHomestay.approvalStatus} />
                  </div>

                  {selectedHomestay.approvalNote && (
                    <p className="text-xs text-amber-700 dark:text-amber-400">
                      Review feedback: {selectedHomestay.approvalNote}
                    </p>
                  )}

                  <div>
                    <label className={labelClass}>
                      Review Note / Requested Changes (saved with the decision)
                    </label>
                    <textarea
                      rows={2}
                      disabled={!canApprove}
                      value={approvalFeedback}
                      onChange={(e) => setApprovalFeedback(e.target.value)}
                      placeholder="e.g., Please upload clearer exterior photos and updated fire safety permit..."
                      className={inputClass}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!canApprove || saving}
                      onClick={() => handleDecision('Approved')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Approve Property</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canApprove || saving}
                      onClick={() => handleDecision('Changes Requested')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-40 cursor-pointer"
                    >
                      <MessageSquareWarning className="w-3.5 h-3.5" />
                      <span>Request Changes</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canApprove || saving}
                      onClick={() => handleDecision('Rejected')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Reject Property</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 4: House Rules */}
            {detailTab === 'rules' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Check-In Time</label>
                    <input
                      type="time"
                      disabled={!canWrite}
                      value={checkInInput}
                      onChange={(e) => setCheckInInput(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Check-Out Time</label>
                    <input
                      type="time"
                      disabled={!canWrite}
                      value={checkOutInput}
                      onChange={(e) => setCheckOutInput(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                        Smoking Policy
                      </p>
                      <p className="text-xs text-slate-500">
                        {selectedHomestay.houseRules?.smokingAllowed
                          ? 'Smoking allowed'
                          : 'No smoking inside property'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!canWrite || saving}
                      onClick={() => saveRules({ smokingAllowed: !selectedHomestay.houseRules?.smokingAllowed })}
                      className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                    >
                      {selectedHomestay.houseRules?.smokingAllowed ? 'Set No Smoking' : 'Allow Smoking'}
                    </button>
                  </div>

                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                        Pet Policy
                      </p>
                      <p className="text-xs text-slate-500">
                        {selectedHomestay.houseRules?.petsAllowed
                          ? 'Pets allowed'
                          : 'No pets allowed'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!canWrite || saving}
                      onClick={() => saveRules({ petsAllowed: !selectedHomestay.houseRules?.petsAllowed })}
                      className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                    >
                      {selectedHomestay.houseRules?.petsAllowed ? 'Disallow Pets' : 'Allow Pets'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className={labelClass}>Additional House Rules</label>
                  <div className="flex items-start gap-2">
                    <textarea
                      rows={2}
                      value={additionalRulesInput}
                      disabled={!canWrite}
                      onChange={(e) => setAdditionalRulesInput(e.target.value)}
                      placeholder="e.g., Quiet hours after 22:00; valid ID required at check-in..."
                      className={inputClass}
                    />
                    <button
                      type="button"
                      disabled={!canWrite || saving}
                      onClick={() => saveRules()}
                      className="px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                    >
                      Save Rules
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Homestay Modal */}
      <Modal
        open={Boolean(editingHomestayId)}
        onClose={() => setEditingHomestayId(null)}
        title="Edit Homestay Information"
        subtitle={editingHomestayId ? `Updating property info, location, and owner assignment for ${editingHomestayId}` : ''}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Property Name</label>
              <input
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Region</label>
              <Dropdown
                value={editRegion}
                onChange={(e) => setEditRegion(e.target.value as Homestay['region'])}
                className={inputClass}
              >
                {REGIONS.map((rg) => (
                  <option key={rg} value={rg}>
                    {rg}
                  </option>
                ))}
              </Dropdown>
            </div>
          </div>

          <div>
            <label className={labelClass}>Description</label>
            <textarea
              rows={2}
              required
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className={inputClass}
            />
          </div>
          {showTranslationHint && (
            <p role="status" className="text-xs text-amber-700 dark:text-amber-400">
              {TRANSLATION_HINT} in the Translations, Import &amp; Details tab.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Province</label>
              <input
                value={editProvince}
                onChange={(e) => setEditProvince(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>City</label>
              <ComboInput
                required
                list="homestay-cities"
                value={editCity}
                onChange={(e) => setEditCity(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>District</label>
              <input
                value={editDistrict}
                onChange={(e) => setEditDistrict(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Street Address</label>
              <input
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Map Coordinates (lat, lng)</label>
              <input
                value={editMapLocation}
                onChange={(e) => setEditMapLocation(e.target.value)}
                placeholder="e.g., 16.0544, 108.2022"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className={labelClass}>Owner Assignment</label>
              <Dropdown
                value={editOwnerType}
                onChange={(e) => setEditOwnerType(e.target.value as 'Homeowner' | 'Provider')}
                className={inputClass}
              >
                {withCurrent(OWNER_TYPES, editOwnerType).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Owner Name</label>
              <ComboInput
                list="homestay-owners"
                value={editHostName}
                onChange={(e) =>
                  changeHost(
                    e.target.value,
                    { name: editHostName, email: editHostEmail, phone: editHostPhone },
                    { name: setEditHostName, email: setEditHostEmail, phone: setEditHostPhone, type: setEditOwnerType },
                    editingHomestay,
                  )
                }
                placeholder="Optional"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Contact Email</label>
              <input
                type="email"
                value={editHostEmail}
                onChange={(e) => setEditHostEmail(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Contact Phone</label>
              <input
                value={editHostPhone}
                onChange={(e) => setEditHostPhone(e.target.value)}
                className={inputClass}
              />
            </div>
            <p className={`${hintClass} sm:col-span-4 -mt-2`}>{editStay && !editStay.providerId && editHostName.trim() && sameText(String(editStay.contactName ?? ''), editHostName) ? 'This stays an in-house listing with this contact person.' : hostHint(editHostName)}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className={labelClass}>Total Rooms</label>
              <input
                type="number"
                min={0}
                max={500}
                step={1}
                disabled={editHasRooms}
                value={editTotalRooms}
                onChange={(e) => setEditTotalRooms(e.target.value)}
                title={editHasRooms ? 'Counted from this property’s room records' : undefined}
                className={`${inputClass} disabled:opacity-60`}
              />
            </div>
            <div>
              <label className={labelClass}>Base Nightly Rate (USD)</label>
              <input
                type="number"
                required
                min={0}
                max={MAX_PRICE}
                step="any"
                value={editBasePrice}
                onChange={(e) => setEditBasePrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Property Status</label>
              <Dropdown
                value={editPropertyStatus}
                onChange={(e) =>
                  setEditPropertyStatus(e.target.value as NonNullable<Homestay['propertyStatus']>)
                }
                className={inputClass}
              >
                {withCurrent(PROPERTY_STATUSES, editPropertyStatus).map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </Dropdown>
            </div>
          </div>

          <label className="flex items-center gap-2 pt-1 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={editFeatured}
              onChange={(e) => setEditFeatured(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
            />
            <span>Promote as Featured Homestay on website</span>
          </label>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingHomestayId(null)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

const ROOM_CATEGORIES = ROOM_TYPES.map((t) => label(t));

const BATHROOM_TYPES: NonNullable<Room['bathroomType']>[] = [
  'Private Ensuite',
  'Shared Bathroom',
  'Open-Air Rain Shower',
];

const BED_TYPES = ['Single', 'Double', 'Queen', 'King', 'Twin', 'Bunk'];

const STANDARD_ROOM_FACILITIES = [
  'Air conditioning',
  'Private bathroom',
  'Hot water',
  'TV',
  'Balcony',
  'Minibar',
  'Safe',
  'Work desk',
  'Wi-Fi',
];

const MAX_CAPACITY = 20;
const MAX_UNITS = 500;
const MAX_ROOM_FACILITIES = 20;

type RoomDetailTab = 'media-facilities' | 'pricing-inventory' | 'availability-status';

const priceText = (v?: number) => (v && v > 0 ? String(v) : '');
const isInactive = (r: Room) => r.roomStatus === 'Inactive';
const matchesRoomFilter = (r: Room, filter: 'ALL' | Room['status'] | 'Inactive') =>
  filter === 'ALL' ? true : filter === 'Inactive' ? isInactive(r) : !isInactive(r) && r.status === filter;

/** Available units shown for a total: the typed value, or the total minus units already held. */
function availableFor(typed: string | null, totalText: string, held: number) {
  if (typed !== null) return typed;
  const total = parseCount(totalText, 0, MAX_UNITS);
  return total === null ? '' : String(Math.max(0, total - held));
}
const heldUnits = (r?: Room | null) => (r ? Math.max(0, (r.totalUnits ?? 0) - (r.availableUnits ?? 0)) : 0);

export function RoomManagementView() {
  const { state, ws, hasPermission, addRoom, updateRoom, deleteRoom, upload, notify, saving } = useAdminStore();
  const { m } = ws;
  const currency = state.settings.currency;
  const canWrite = hasPermission('write');
  const nav = ws.nav.module === 'rooms' && !ws.nav.tab ? ws.nav : null;
  const navRoom = nav?.id ? state.rooms.find((r) => r.id === nav.id) : undefined;
  const navStay = state.homestays.find((h) => h.id === nav?.preset?.staySlug)?.id ?? '';

  const [search, setSearch] = useState(nav?.q ?? '');
  const [statusFilter, setStatusFilter] = useState<'ALL' | Room['status'] | 'Inactive'>('ALL');
  const [homestayFilter, setHomestayFilter] = useState(navStay || 'ALL');
  const [addOpen, setAddOpen] = useState(Boolean(nav?.create && canWrite && state.homestays.length));

  // Add Room modal state
  const [homestayChoice, setHomestayId] = useState(navStay);
  const [roomCode, setRoomCode] = useState('');
  const [roomType, setRoomType] = useState('');
  const [roomCategory, setRoomCategory] = useState<NonNullable<Room['roomCategory']>>('Double');
  const [maxAdults, setMaxAdults] = useState('2');
  const [maxChildren, setMaxChildren] = useState('0');
  const [bedType, setBedType] = useState('');
  const [bathroomType, setBathroomType] =
    useState<NonNullable<Room['bathroomType']>>('Private Ensuite');
  const [pricePerNight, setPricePerNight] = useState('');
  const [seasonalPrice, setSeasonalPrice] = useState('');
  const [totalUnits, setTotalUnits] = useState('1');
  const [availableInput, setAvailableUnits] = useState<string | null>(null);
  const availableUnits = availableFor(availableInput, totalUnits, 0);
  const [newMaintenanceStatus, setNewMaintenanceStatus] = useState<Room['status']>('Available');
  const [newRoomStatus, setNewRoomStatus] = useState<NonNullable<Room['roomStatus']>>('Active');
  const [newRoomImageUrl, setNewRoomImageUrl] = useState('');

  // Edit Room modal state
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [editHomestayId, setEditHomestayId] = useState('');
  const [editRoomCode, setEditRoomCode] = useState('');
  const [editRoomType, setEditRoomType] = useState('');
  const [editRoomCategory, setEditRoomCategory] =
    useState<NonNullable<Room['roomCategory']>>('Double');
  const [editMaxAdults, setEditMaxAdults] = useState('2');
  const [editMaxChildren, setEditMaxChildren] = useState('0');
  const [editBedType, setEditBedType] = useState('');
  const [editBathroomType, setEditBathroomType] =
    useState<NonNullable<Room['bathroomType']>>('Private Ensuite');
  const [editPricePerNight, setEditPricePerNight] = useState('');
  const [editSeasonalPrice, setEditSeasonalPrice] = useState('');
  const [editTotalUnits, setEditTotalUnits] = useState('1');
  const [editAvailableInput, setEditAvailableUnits] = useState<string | null>(null);
  const [editMaintenanceStatus, setEditMaintenanceStatus] = useState<Room['status']>('Available');
  const [editRoomStatus, setEditRoomStatus] = useState<NonNullable<Room['roomStatus']>>('Active');

  // Manage / Inspect Room modal state
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(navRoom?.id ?? null);
  const [detailTab, setDetailTab] = useState<RoomDetailTab>('media-facilities');

  // Detail modal local editors
  const [roomImageUrlInput, setRoomImageUrlInput] = useState('');
  const [replacingImgIdx, setReplacingImgIdx] = useState<number | null>(null);
  const [replaceImgUrlInput, setReplaceImgUrlInput] = useState('');
  const [customFacility, setCustomFacility] = useState('');
  const [detailBedType, setDetailBedType] = useState(navRoom?.bedType ?? '');
  const [detailBathroomType, setDetailBathroomType] =
    useState<NonNullable<Room['bathroomType']>>(navRoom?.bathroomType ?? 'Private Ensuite');

  const [detailPrice, setDetailPrice] = useState(navRoom ? String(navRoom.pricePerNight) : '');
  const [detailSeasonalPrice, setDetailSeasonalPrice] = useState(priceText(navRoom?.seasonalPrice));
  const [detailWeekendPrice, setDetailWeekendPrice] = useState(priceText(navRoom?.specialPricing?.weekendPrice));
  const [detailHolidayPrice, setDetailHolidayPrice] = useState(priceText(navRoom?.specialPricing?.holidayPrice));
  const [detailPeakPrice, setDetailPeakPrice] = useState(priceText(navRoom?.specialPricing?.peakSeasonPrice));
  const [detailTotalUnits, setDetailTotalUnits] = useState(navRoom ? String(navRoom.totalUnits ?? 1) : '');
  const [detailAvailableInput, setDetailAvailableUnits] = useState<string | null>(null);

  const [blockStartDate, setBlockStartDate] = useState('');
  const [blockEndDate, setBlockEndDate] = useState('');
  const [blockReason, setBlockReason] = useState('');

  const selectedRoom = useMemo(
    () => state.rooms.find((r) => r.id === selectedRoomId) ?? null,
    [state.rooms, selectedRoomId],
  );
  const editingRoom = state.rooms.find((r) => r.id === editingRoomId) ?? null;

  const homestayId = state.homestays.some((h) => h.id === homestayChoice) ? homestayChoice : state.homestays[0]?.id ?? '';

  const roomCategories = useMemo(
    () =>
      mergeOptions(
        ROOM_CATEGORIES,
        state.catalogCategories.filter((c) => c.scope === 'Room' && c.active).map((c) => c.name),
        state.rooms.map((r) => r.roomCategory),
      ),
    [state.catalogCategories, state.rooms],
  );

  const staysWithoutRooms = useMemo(() => {
    const tracked = new Set(state.rooms.map((r) => r.homestayId));
    return state.homestays.filter((h) => !tracked.has(h.id)).length;
  }, [state.homestays, state.rooms]);

  const filterStay = homestayFilter === 'ALL' ? undefined : state.homestays.find((h) => h.id === homestayFilter);

  const bookedNow = (id: string) =>
    m.bookings.filter((b) => b.roomId === id && b.status === 'confirmed' && b.checkIn <= m.now && b.checkOut > m.now).length;
  const blockedToday = (r: Room) =>
    (r.unavailableDates ?? []).some((b) => b.startDate && b.startDate <= m.now && (b.endDate || b.startDate) >= m.now);
  const isBookable = (r: Room) => m.roomById.get(r.id)?.status === 'active' && !blockedToday(r);

  const canAdd = canWrite && state.homestays.length > 0;
  const newAvailEditable = newMaintenanceStatus === 'Available' && newRoomStatus === 'Active';
  const editAvailEditable =
    !!editingRoom && editRoomStatus === 'Active' && editMaintenanceStatus === editingRoom.status && isBookable(editingRoom);
  const detailAvailEditable = !!selectedRoom && isBookable(selectedRoom);
  const editAvailableUnits = editAvailEditable ? availableFor(editAvailableInput, editTotalUnits, heldUnits(editingRoom)) : '';
  const detailAvailableUnits = detailAvailEditable
    ? availableFor(detailAvailableInput, detailTotalUnits, heldUnits(selectedRoom))
    : String(selectedRoom?.availableUnits ?? 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.rooms.filter((r) => {
      if (!matchesRoomFilter(r, statusFilter)) return false;
      if (homestayFilter !== 'ALL' && r.homestayId !== homestayFilter) return false;
      if (!q) return true;
      return (
        r.roomCode.toLowerCase().includes(q) ||
        r.roomType.toLowerCase().includes(q) ||
        (r.roomCategory ?? '').toLowerCase().includes(q) ||
        (r.homestayName ?? '').toLowerCase().includes(q) ||
        (r.bedType ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.rooms, search, statusFilter, homestayFilter]);

  const invalid = (text: string) => notify(text, 'error');

  const openAddModal = () => {
    if (!state.homestays.length) return invalid('Add a homestay before adding rooms');
    if (filterStay) setHomestayId(filterStay.id);
    setAddOpen(true);
  };

  // Keep the detail editors in step with saved data.
  const liveBed = selectedRoom?.bedType ?? '';
  const liveBath = selectedRoom?.bathroomType ?? 'Private Ensuite';
  const livePrice = selectedRoom ? String(selectedRoom.pricePerNight) : '';
  const liveSeasonal = priceText(selectedRoom?.seasonalPrice);
  const liveWeekend = priceText(selectedRoom?.specialPricing?.weekendPrice);
  const liveHoliday = priceText(selectedRoom?.specialPricing?.holidayPrice);
  const livePeak = priceText(selectedRoom?.specialPricing?.peakSeasonPrice);
  const liveTotal = selectedRoom ? String(selectedRoom.totalUnits ?? 1) : '';
  const liveAvail = selectedRoom ? String(selectedRoom.availableUnits ?? 0) : '';
  useEffect(() => {
    setDetailBedType(liveBed);
    setDetailBathroomType(liveBath);
  }, [selectedRoomId, liveBed, liveBath]);
  useEffect(() => {
    setDetailPrice(livePrice);
    setDetailSeasonalPrice(liveSeasonal);
    setDetailWeekendPrice(liveWeekend);
    setDetailHolidayPrice(liveHoliday);
    setDetailPeakPrice(livePeak);
  }, [selectedRoomId, livePrice, liveSeasonal, liveWeekend, liveHoliday, livePeak]);
  useEffect(() => {
    setDetailTotalUnits(liveTotal);
    setDetailAvailableUnits(null);
  }, [selectedRoomId, liveTotal, liveAvail]);

  const openDetailModal = (r: Room, tab: RoomDetailTab = 'media-facilities') => {
    setSelectedRoomId(r.id);
    setDetailTab(tab);
    setRoomImageUrlInput('');
    setReplacingImgIdx(null);
    setReplaceImgUrlInput('');
    setCustomFacility('');
    setDetailBedType(r.bedType ?? '');
    setDetailBathroomType(r.bathroomType ?? 'Private Ensuite');
    setDetailPrice(String(r.pricePerNight));
    setDetailSeasonalPrice(priceText(r.seasonalPrice));
    setDetailWeekendPrice(priceText(r.specialPricing?.weekendPrice));
    setDetailHolidayPrice(priceText(r.specialPricing?.holidayPrice));
    setDetailPeakPrice(priceText(r.specialPricing?.peakSeasonPrice));
    setDetailTotalUnits(String(r.totalUnits ?? 1));
    setDetailAvailableUnits(null);
    setBlockStartDate('');
    setBlockEndDate('');
    setBlockReason('');
  };

  const openEditModal = (r: Room) => {
    setEditingRoomId(r.id);
    setEditHomestayId(r.homestayId);
    setEditRoomCode(r.roomCode);
    setEditRoomType(r.roomType);
    setEditRoomCategory(r.roomCategory || 'Double');
    setEditMaxAdults(String(r.maxAdults ?? r.capacity));
    setEditMaxChildren(String(r.maxChildren ?? 0));
    setEditBedType(r.bedType ?? '');
    setEditBathroomType(r.bathroomType ?? 'Private Ensuite');
    setEditPricePerNight(String(r.pricePerNight));
    setEditSeasonalPrice(priceText(r.seasonalPrice));
    setEditTotalUnits(String(r.totalUnits ?? 1));
    setEditAvailableUnits(null);
    setEditMaintenanceStatus(r.status);
    setEditRoomStatus(r.roomStatus ?? 'Active');
  };

  const readInventory = (totalText: string, availText: string, useAvail: boolean) => {
    const total = parseCount(totalText, 0, MAX_UNITS);
    if (total === null) {
      invalid(`Enter total units between 0 and ${MAX_UNITS}`);
      return null;
    }
    if (!useAvail) return { total, avail: undefined };
    const avail = parseCount(availText, 0, total, total);
    if (avail === null) {
      invalid(`Available units must be between 0 and ${total}`);
      return null;
    }
    return { total, avail };
  };

  const readRoomForm = (f: { name: string; adults: string; children: string; price: string; seasonal: string; total: string; avail: string; useAvail: boolean }) => {
    if (!f.name.trim()) return void invalid('Enter the room name');
    const adults = parseCount(f.adults, 1, MAX_CAPACITY);
    if (adults === null) return void invalid(`Maximum adults must be between 1 and ${MAX_CAPACITY}`);
    const children = parseCount(f.children, 0, MAX_CAPACITY, 0);
    if (children === null) return void invalid(`Maximum children must be between 0 and ${MAX_CAPACITY}`);
    const price = parsePrice(f.price, true);
    if (price === null) return void invalid(PRICE_ERROR);
    const seasonal = parsePrice(f.seasonal, false);
    if (seasonal === null) return void invalid('Enter a valid seasonal rate, or leave it empty');
    const inv = readInventory(f.total, f.avail, f.useAvail);
    if (!inv) return;
    return {
      roomType: f.name.trim(),
      maxAdults: adults,
      maxChildren: children,
      capacity: adults + children,
      pricePerNight: price,
      seasonalPrice: seasonal,
      totalUnits: inv.total,
      ...(inv.avail !== undefined ? { availableUnits: inv.avail } : {}),
    } satisfies Partial<Room>;
  };

  /** A standard type is stored lowercase, so "Other" must not become a custom type. */
  const categoryValue = (c: string) => (c === 'Other' ? 'other' : c);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const old = editingRoom;
    if (!old || saving) return;
    const hms = state.homestays.find((h) => h.id === editHomestayId);
    if (!hms) return invalid('Choose a homestay property');
    const fields = readRoomForm({
      name: editRoomType, adults: editMaxAdults, children: editMaxChildren, price: editPricePerNight,
      seasonal: editSeasonalPrice, total: editTotalUnits, avail: editAvailableUnits, useAvail: editAvailEditable,
    });
    if (!fields) return;
    if (editMaintenanceStatus !== old.status) {
      const blocker = editRoomStatus === 'Inactive'
        ? 'Activate this room before changing its maintenance status'
        : statusBlocker({ ...old, roomStatus: 'Active' }, editMaintenanceStatus);
      if (blocker) return invalid(blocker);
    }
    const code = editRoomCode.trim();
    const ok = await updateRoom(old.id, {
      ...fields,
      homestayId: hms.id,
      ...(code !== old.roomCode ? { roomCode: code.toUpperCase() } : {}),
      ...(editRoomCategory !== old.roomCategory ? { roomCategory: categoryValue(editRoomCategory) } : {}),
      bedType: editBedType.trim(),
      ...(editBathroomType !== old.bathroomType ? { bathroomType: editBathroomType } : {}),
      status: editMaintenanceStatus,
      roomStatus: editRoomStatus,
    });
    if (ok) setEditingRoomId(null);
  };

  const handleExport = () => {
    exportToCsv(
      'an-viet-rooms.csv',
      [
        { key: 'id', label: 'Room ID', accessor: (r) => r.id },
        { key: 'roomCode', label: 'Room Code', accessor: (r) => r.roomCode },
        { key: 'homestayName', label: 'Homestay', accessor: (r) => r.homestayName },
        { key: 'roomType', label: 'Room Name', accessor: (r) => r.roomType },
        { key: 'roomCategory', label: 'Room Type', accessor: (r) => r.roomCategory ?? '' },
        { key: 'maxAdults', label: 'Max Adults', accessor: (r) => r.maxAdults ?? r.capacity },
        { key: 'maxChildren', label: 'Max Children', accessor: (r) => r.maxChildren ?? 0 },
        { key: 'bedType', label: 'Bed Type', accessor: (r) => r.bedType ?? '' },
        { key: 'bathroomType', label: 'Bathroom', accessor: (r) => r.bathroomType ?? '' },
        { key: 'totalUnits', label: 'Total Inventory', accessor: (r) => r.totalUnits ?? 1 },
        { key: 'availableUnits', label: 'Available Units', accessor: (r) => r.availableUnits ?? 0 },
        { key: 'pricePerNight', label: 'Standard Rate (USD)', accessor: (r) => r.pricePerNight },
        {
          key: 'seasonalPrice',
          label: 'Seasonal Rate (USD)',
          accessor: (r) => r.seasonalPrice ?? '',
        },
        { key: 'status', label: 'Maintenance Status', accessor: (r) => (isInactive(r) ? '' : r.status) },
        { key: 'roomStatus', label: 'Room Status', accessor: (r) => r.roomStatus ?? 'Active' },
      ],
      filtered,
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const hms = state.homestays.find((h) => h.id === homestayId);
    if (!hms) return invalid('Choose a homestay property');
    const fields = readRoomForm({
      name: roomType, adults: maxAdults, children: maxChildren, price: pricePerNight,
      seasonal: seasonalPrice, total: totalUnits, avail: availableUnits, useAvail: newAvailEditable,
    });
    if (!fields) return;
    const image = newRoomImageUrl.trim();
    if (image && !checkRoomImage(image)) return;

    const ok = await addRoom({
      ...fields,
      homestayId: hms.id,
      roomCode: roomCode.trim().toUpperCase(),
      roomCategory: categoryValue(roomCategory),
      bedType: bedType.trim(),
      bathroomType,
      unavailableDates: [],
      amenities: [],
      images: image ? [image] : [],
      // On create the store applies available units only when no status is sent.
      ...(newMaintenanceStatus !== 'Available' ? { status: newMaintenanceStatus } : {}),
      roomStatus: newRoomStatus,
    });
    if (!ok) return;
    setRoomCode('');
    setRoomType('');
    setBedType('');
    setPricePerNight('');
    setSeasonalPrice('');
    setTotalUnits('1');
    setAvailableUnits(null);
    setNewMaintenanceStatus('Available');
    setNewRoomStatus('Active');
    setNewRoomImageUrl('');
    setAddOpen(false);
  };

  const handleUploadNewRoomImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isImageFile(file)) return invalid('Upload a JPG, PNG, or WebP image');
    const url = await upload(file);
    if (url) setNewRoomImageUrl(url);
  };

  const checkRoomImage = (url: string) => {
    if (!isMediaUrl(url)) invalid(URL_ERROR);
    else if (url.length > 500) invalid('The photo URL can be up to 500 characters');
    else return true;
    return false;
  };

  // Room image handlers inside Detail modal
  const handleUploadRoomImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedRoom) return;
    if (!isImageFile(file)) return invalid('Upload a JPG, PNG, or WebP image');
    const url = await upload(file);
    if (!url) return;
    await updateRoom(selectedRoom.id, { images: [...(selectedRoom.images ?? []), url] });
  };

  const handleAddRoomImageUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = roomImageUrlInput.trim();
    if (!selectedRoom || !url || !checkRoomImage(url)) return;
    const current = selectedRoom.images ?? [];
    if (current.includes(url)) return invalid('This photo is already in the gallery');
    if (await updateRoom(selectedRoom.id, { images: [...current, url] })) setRoomImageUrlInput('');
  };

  const handleSetRoomCoverImage = (idx: number) => {
    if (!selectedRoom) return;
    const current = [...(selectedRoom.images ?? [])];
    if (idx <= 0 || idx >= current.length) return;
    const [chosen] = current.splice(idx, 1);
    void updateRoom(selectedRoom.id, { images: [chosen, ...current] });
  };

  const handleSaveReplaceRoomImage = async (idx: number) => {
    const url = replaceImgUrlInput.trim();
    if (!selectedRoom || !url || !checkRoomImage(url)) return;
    const nextImages = (selectedRoom.images ?? []).map((img, i) => (i === idx ? url : img));
    if (!(await updateRoom(selectedRoom.id, { images: nextImages }))) return;
    setReplacingImgIdx(null);
    setReplaceImgUrlInput('');
  };

  const handleDeleteRoomImage = (idx: number) => {
    if (!selectedRoom) return;
    const nextImages = (selectedRoom.images ?? []).filter((_, i) => i !== idx);
    void updateRoom(selectedRoom.id, { images: nextImages });
  };

  // Facility handlers
  const toggleRoomFacility = (fac: string) => {
    if (!selectedRoom) return;
    const current = selectedRoom.amenities ?? [];
    if (!current.includes(fac) && current.length >= MAX_ROOM_FACILITIES) {
      return invalid(`A room can have up to ${MAX_ROOM_FACILITIES} facilities`);
    }
    const next = current.includes(fac) ? current.filter((item) => item !== fac) : [...current, fac];
    void updateRoom(selectedRoom.id, { amenities: next });
  };

  const handleAddCustomFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom || !customFacility.trim()) return;
    const val = customFacility.trim();
    const current = selectedRoom.amenities ?? [];
    if (!current.some((f) => sameText(f, val))) {
      if (current.length >= MAX_ROOM_FACILITIES) return invalid(`A room can have up to ${MAX_ROOM_FACILITIES} facilities`);
      if (!(await updateRoom(selectedRoom.id, { amenities: [...current, val] }))) return;
    }
    setCustomFacility('');
  };

  const handleSaveBedAndBath = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom || saving) return;
    void updateRoom(selectedRoom.id, {
      bedType: detailBedType.trim(),
      bathroomType: detailBathroomType,
    });
  };

  // Pricing & inventory save handler
  const handleSavePricingInventory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom || saving) return;
    const std = parsePrice(detailPrice, true);
    if (std === null) return invalid(PRICE_ERROR);
    const seas = parsePrice(detailSeasonalPrice, false);
    const weekend = parsePrice(detailWeekendPrice, false);
    const holiday = parsePrice(detailHolidayPrice, false);
    const peak = parsePrice(detailPeakPrice, false);
    if (seas === null || weekend === null || holiday === null || peak === null) {
      return invalid('Enter valid rates, or leave optional rates empty');
    }
    const inv = readInventory(detailTotalUnits, detailAvailableUnits, detailAvailEditable);
    if (!inv) return;

    void updateRoom(selectedRoom.id, {
      pricePerNight: std,
      seasonalPrice: seas,
      specialPricing: {
        weekendPrice: weekend,
        holidayPrice: holiday,
        peakSeasonPrice: peak,
      },
      totalUnits: inv.total,
      ...(inv.avail !== undefined ? { availableUnits: inv.avail } : {}),
    });
  };

  const statusBlocker = (r: Room, st: Room['status']) => {
    if (isInactive(r)) return 'Activate this room before changing its maintenance status';
    if (st !== 'Maintenance' && blockedToday(r)) return 'Remove the date block covering today first';
    const total = r.totalUnits ?? 0;
    if (st === 'Available' && total > 0 && bookedNow(r.id) >= total) return 'All units are taken by confirmed bookings tonight';
    return '';
  };

  const changeRoomStatus = (r: Room, st: Room['status']) => {
    const blocker = statusBlocker(r, st);
    if (blocker) return invalid(blocker);
    void updateRoom(r.id, { status: st });
  };

  // Date block handler
  const handleAddUnavailableBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom || saving) return;
    if (!blockStartDate || !blockEndDate) return invalid('Choose the start and end dates');
    if (blockEndDate < blockStartDate) return invalid('The end date must be on or after the start date');
    const newBlock = {
      id: `blk-${Date.now()}`,
      startDate: blockStartDate,
      endDate: blockEndDate,
      reason: blockReason.trim(),
    };
    const ok = await updateRoom(selectedRoom.id, {
      unavailableDates: [...(selectedRoom.unavailableDates ?? []), newBlock],
    });
    if (!ok) return;
    setBlockStartDate('');
    setBlockEndDate('');
    setBlockReason('');
  };

  const handleRemoveUnavailableBlock = (blockId: string) => {
    if (!selectedRoom) return;
    void updateRoom(selectedRoom.id, {
      unavailableDates: (selectedRoom.unavailableDates ?? []).filter((b) => b.id !== blockId),
    });
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Room Management"
        description="Manage room types, guest capacities, facilities, photos, seasonal & special pricing, inventory, and availability."
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search room code, category, bed type, or property..."
        onExportCsv={handleExport}
        primaryActionLabel="Add Room"
        primaryActionDisabled={!canAdd}
        onPrimaryAction={openAddModal}
        extraFilters={
          <div className="flex flex-wrap items-center gap-2">
            <FilterTabs
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'ALL', label: 'All', count: state.rooms.length },
                {
                  value: 'Available',
                  label: 'Available',
                  count: state.rooms.filter((r) => matchesRoomFilter(r, 'Available')).length,
                },
                {
                  value: 'Occupied',
                  label: 'Occupied',
                  count: state.rooms.filter((r) => matchesRoomFilter(r, 'Occupied')).length,
                },
                {
                  value: 'Maintenance',
                  label: 'Maintenance',
                  count: state.rooms.filter((r) => matchesRoomFilter(r, 'Maintenance')).length,
                },
                {
                  value: 'Unavailable',
                  label: 'Unavailable',
                  count: state.rooms.filter((r) => matchesRoomFilter(r, 'Unavailable')).length,
                },
                {
                  value: 'Inactive',
                  label: 'Inactive',
                  count: state.rooms.filter((r) => (r.roomStatus ?? 'Active') === 'Inactive').length,
                },
              ]}
            />
            <Dropdown
              aria-label="Filter by homestay"
              value={homestayFilter}
              onChange={(e) => setHomestayFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">All Properties</option>
              {state.homestays.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Dropdown>
          </div>
        }
      />

      {state.rooms.length > 0 && staysWithoutRooms > 0 && homestayFilter === 'ALL' && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {staysWithoutRooms} of {plural(state.homestays.length, 'property', 'properties')}{' '}
          {staysWithoutRooms === 1 ? 'has' : 'have'} no room records and {staysWithoutRooms === 1 ? 'is' : 'are'} booked as a whole.
        </p>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title={
            !state.homestays.length
              ? 'No homestays yet'
              : filterStay && !state.rooms.some((r) => r.homestayId === filterStay.id)
                ? `No rooms recorded for ${filterStay.name}`
                : !state.rooms.length
                  ? 'No rooms recorded yet'
                  : 'No rooms match your filter'
          }
          description={
            !state.homestays.length
              ? 'Add a homestay first, then record its rooms here.'
              : !state.rooms.length || (filterStay && !state.rooms.some((r) => r.homestayId === filterStay.id))
                ? 'Properties without room records are booked as a whole. Add rooms to track inventory, pricing, and availability.'
                : 'Adjust the property or availability filter, or register a new room.'
          }
          actionLabel="Add Room"
          onAction={canAdd ? openAddModal : undefined}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Room</th>
                  <th className="py-3 px-4 whitespace-nowrap">Property</th>
                  <th className="py-3 px-4 whitespace-nowrap">Type & Capacity</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Inventory</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Standard / Seasonal</th>
                  <th className="py-3 px-4 whitespace-nowrap">Maintenance</th>
                  <th className="py-3 px-4 whitespace-nowrap">Room Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((r) => {
                  const thumb = r.images?.[0] ?? r.imageUrl ?? m.stayById.get(r.homestayId)?.image;
                  const adults = r.maxAdults ?? r.capacity;
                  const children = r.maxChildren ?? 0;
                  const total = r.totalUnits ?? 1;
                  const avail = r.availableUnits ?? 0;
                  const seasonal = r.seasonalPrice ?? r.specialPricing?.peakSeasonPrice;
                  const activeStatus = r.roomStatus ?? 'Active';

                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <MediaThumb src={thumb} alt={r.roomType} />
                          <div>
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {r.roomCode}
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-300">
                              {r.roomType}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <div>{r.homestayName}</div>
                        <div className="text-xs text-slate-500">
                          {joinDot(r.bedType, r.bathroomType) || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {r.roomCategory || '—'}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {plural(adults, 'adult')}{children > 0 ? ` · ${plural(children, 'child', 'children')}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {avail}/{total} free
                        </div>
                        <div className="text-xs text-slate-500">
                          {(r.unavailableDates ?? []).length} date block
                          {(r.unavailableDates ?? []).length === 1 ? '' : 's'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {formatCurrency(r.pricePerNight, currency)}
                        </div>
                        <div className="text-xs text-slate-500">
                          Peak/Seas: {seasonal ? formatCurrency(seasonal, currency) : '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        {isInactive(r) ? <span className="text-slate-400">—</span> : <StatusText status={r.status} />}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <StatusText status={activeStatus} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetailModal(r, 'media-facilities')}
                            title="Manage photos, facilities, pricing & availability"
                            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => openEditModal(r)}
                              title="Edit room details"
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => deleteRoom(r.id)}
                              title="Delete room"
                              className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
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

      <datalist id="room-bed-types">
        {BED_TYPES.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>

      {/* Add Room Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Room"
        subtitle="Create a new room record under a registered homestay"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Homestay Property</label>
              <Dropdown
                required
                value={homestayId}
                onChange={(e) => setHomestayId(e.target.value)}
                className={inputClass}
              >
                {state.homestays.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.location ? `${h.name} (${h.location})` : h.name}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Room Code (optional)</label>
              <input
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value)}
                placeholder="Generated if left empty"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Room Name</label>
              <input
                required
                maxLength={120}
                value={roomType}
                onChange={(e) => setRoomType(e.target.value)}
                placeholder="e.g., Mountain Deluxe"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Room Type</label>
              <Dropdown
                value={roomCategory}
                onChange={(e) =>
                  setRoomCategory(e.target.value as NonNullable<Room['roomCategory']>)
                }
                className={inputClass}
              >
                {withCurrent(roomCategories, roomCategory).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Bed Type</label>
              <ComboInput
                list="room-bed-types"
                value={bedType}
                onChange={(e) => setBedType(e.target.value)}
                placeholder="e.g., 1 King Bed"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Maximum Adults</label>
              <input
                type="number"
                min={1}
                required
                max={MAX_CAPACITY}
                step={1}
                value={maxAdults}
                onChange={(e) => setMaxAdults(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Maximum Children</label>
              <input
                type="number"
                min={0}
                max={MAX_CAPACITY}
                step={1}
                value={maxChildren}
                onChange={(e) => setMaxChildren(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Bathroom Type</label>
              <Dropdown
                value={bathroomType}
                onChange={(e) =>
                  setBathroomType(e.target.value as NonNullable<Room['bathroomType']>)
                }
                className={inputClass}
              >
                {BATHROOM_TYPES.map((bt) => (
                  <option key={bt} value={bt}>
                    {bt}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Primary Photo (optional)</label>
              <div className="flex gap-2">
                <input
                  value={newRoomImageUrl}
                  onChange={(e) => setNewRoomImageUrl(e.target.value)}
                  placeholder="https://..."
                  className={inputClass}
                />
                <label className={smallBtnClass} title="Upload a photo">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload</span>
                  <input
                    type="file"
                    accept={IMAGE_ACCEPT}
                    disabled={saving}
                    onChange={handleUploadNewRoomImage}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>
            <div>
              <label className={labelClass}>Standard Nightly Rate (USD)</label>
              <input
                type="number"
                required
                min={0}
                max={MAX_PRICE}
                step="any"
                value={pricePerNight}
                onChange={(e) => setPricePerNight(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Seasonal Rate (USD)</label>
              <input
                type="number"
                min={0}
                max={MAX_PRICE}
                step="any"
                placeholder="Optional"
                value={seasonalPrice}
                onChange={(e) => setSeasonalPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Total Room Units</label>
              <input
                type="number"
                required
                min={0}
                max={MAX_UNITS}
                step={1}
                value={totalUnits}
                onChange={(e) => setTotalUnits(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Available Units</label>
              <input
                type="number"
                min={0}
                max={numOr(totalUnits)}
                step={1}
                disabled={!newAvailEditable}
                value={availableUnits}
                onChange={(e) => setAvailableUnits(e.target.value)}
                className={`${inputClass} disabled:opacity-60`}
              />
            </div>
            <div>
              <label className={labelClass}>Maintenance Status</label>
              <Dropdown
                value={newMaintenanceStatus}
                onChange={(e) => setNewMaintenanceStatus(e.target.value as Room['status'])}
                className={inputClass}
              >
                <option value="Available">Available</option>
                <option value="Maintenance">Maintenance</option>
                <option value="Unavailable">Unavailable</option>
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Room Status</label>
              <Dropdown
                value={newRoomStatus}
                onChange={(e) =>
                  setNewRoomStatus(e.target.value as NonNullable<Room['roomStatus']>)
                }
                className={inputClass}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </Dropdown>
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
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Save Room
            </button>
          </div>
        </form>
      </Modal>

      {/* Room Inspect & Full Management Modal */}
      <Modal
        open={Boolean(selectedRoom)}
        onClose={() => setSelectedRoomId(null)}
        title={selectedRoom ? `${selectedRoom.roomCode} · ${selectedRoom.roomType}` : 'Room Details'}
        subtitle={
          selectedRoom
            ? joinDot(
                selectedRoom.homestayName,
                selectedRoom.roomCategory,
                `Max ${plural(selectedRoom.maxAdults ?? selectedRoom.capacity, 'adult')}, ${plural(selectedRoom.maxChildren ?? 0, 'child', 'children')}`,
              )
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {selectedRoom && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FilterTabs
                value={detailTab}
                onChange={setDetailTab}
                options={[
                  { value: 'media-facilities', label: 'Images & Facilities' },
                  { value: 'pricing-inventory', label: 'Pricing & Inventory' },
                  { value: 'availability-status', label: 'Availability & Status' },
                ]}
              />
              {canWrite && (
                <button
                  type="button"
                  onClick={() => openEditModal(selectedRoom)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Room</span>
                </button>
              )}
            </div>

            {/* Tab 1: Room Images & Room Facilities (bed types, bathroom, AC, etc.) */}
            {detailTab === 'media-facilities' && (
              <div className="space-y-6">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Room Images ({(selectedRoom.images ?? []).length})
                    </h3>
                    {canWrite && (
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{saving ? 'Saving…' : 'Upload Room Photo'}</span>
                        <input
                          type="file"
                          accept={IMAGE_ACCEPT}
                          disabled={saving}
                          onChange={handleUploadRoomImageFile}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>

                  <form onSubmit={handleAddRoomImageUrl} className="flex gap-2 mb-4">
                    <input
                      value={roomImageUrlInput}
                      disabled={!canWrite}
                      onChange={(e) => setRoomImageUrlInput(e.target.value)}
                      placeholder="Paste an image URL (https://...)"
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={saving || !canWrite || !roomImageUrlInput.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Add URL</span>
                    </button>
                  </form>

                  {(selectedRoom.images ?? []).length === 0 ? (
                    <div className="py-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-500">
                      <BedDouble className="w-6 h-6 mx-auto mb-2 text-slate-400" />
                      No room photos added yet. Upload a photo file or paste an image URL above.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(selectedRoom.images ?? []).map((img, idx) => (
                        <div
                          key={`${img}-${idx}`}
                          className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                        >
                          <img
                            src={safeSrc(img)}
                            alt={`${selectedRoom.roomType} photo ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-36 object-cover rounded-md bg-slate-100 dark:bg-slate-800"
                          />
                          {replacingImgIdx === idx ? (
                            <div className="flex gap-1.5">
                              <input
                                value={replaceImgUrlInput}
                                onChange={(e) => setReplaceImgUrlInput(e.target.value)}
                                placeholder="New image URL..."
                                className="flex-1 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveReplaceRoomImage(idx)}
                                className="px-2 py-1 text-xs font-medium rounded bg-teal-700 text-white cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setReplacingImgIdx(null)}
                                className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-600 dark:text-slate-300">
                                {idx === 0 ? 'Primary Cover' : `Room Photo #${idx + 1}`}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {idx !== 0 && canWrite && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetRoomCoverImage(idx)}
                                    className="text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                                  >
                                    Set Cover
                                  </button>
                                )}
                                {canWrite && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplacingImgIdx(idx);
                                      setReplaceImgUrlInput(img);
                                    }}
                                    className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                                  >
                                    Update
                                  </button>
                                )}
                                {canWrite && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRoomImage(idx)}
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

                {/* Bed Type & Bathroom Type */}
                <form
                  onSubmit={handleSaveBedAndBath}
                  className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3"
                >
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Bed & Bathroom Configuration
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className={labelClass}>Bed Type</label>
                      <ComboInput
                        disabled={!canWrite}
                        list="room-bed-types"
                        value={detailBedType}
                        onChange={(e) => setDetailBedType(e.target.value)}
                        placeholder="e.g., 1 King Bed"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Bathroom</label>
                      <Dropdown
                        disabled={!canWrite}
                        value={detailBathroomType}
                        onChange={(e) =>
                          setDetailBathroomType(
                            e.target.value as NonNullable<Room['bathroomType']>,
                          )
                        }
                        className={inputClass}
                      >
                        {(withCurrent(BATHROOM_TYPES, selectedRoom.bathroomType) as typeof BATHROOM_TYPES).map((bt) => (
                          <option key={bt} value={bt}>
                            {bt}
                          </option>
                        ))}
                      </Dropdown>
                    </div>
                    {canWrite && (
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Save Bed & Bath
                      </button>
                    )}
                  </div>
                </form>

                {/* Room Facilities Checklist */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Room Facilities ({(selectedRoom.amenities ?? []).length} enabled)
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {facilityOptions(STANDARD_ROOM_FACILITIES, selectedRoom.amenities ?? []).map((fac) => {
                      const active = (selectedRoom.amenities ?? []).includes(fac);
                      return (
                        <button
                          key={fac}
                          type="button"
                          disabled={!canWrite || saving}
                          onClick={() => toggleRoomFacility(fac)}
                          className={`flex items-center justify-between px-3 py-2 text-xs rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                            active
                              ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-slate-100 font-medium'
                              : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <span className="truncate">{fac}</span>
                          {active && <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  {canWrite && (
                    <form onSubmit={handleAddCustomFacility} className="flex gap-2 pt-1">
                      <input
                        maxLength={60}
                        value={customFacility}
                        onChange={(e) => setCustomFacility(e.target.value)}
                        placeholder="Add custom room facility (e.g., Smart TV, Espresso Maker)..."
                        className={inputClass}
                      />
                      <button
                        type="submit"
                        disabled={saving || !customFacility.trim()}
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

            {/* Tab 2: Standard & Seasonal Pricing, Special Pricing (Weekend/Holiday/Peak), Inventory */}
            {detailTab === 'pricing-inventory' && (
              <form onSubmit={handleSavePricingInventory} className="space-y-6">
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Standard & Seasonal Room Pricing (USD / Night)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelClass}>Standard Price (USD)</label>
                      <input
                        type="number"
                        disabled={!canWrite}
                        required
                        min={0}
                        max={MAX_PRICE}
                        step="any"
                        value={detailPrice}
                        onChange={(e) => setDetailPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Seasonal Price (USD)</label>
                      <input
                        type="number"
                        disabled={!canWrite}
                        min={0}
                        max={MAX_PRICE}
                        step="any"
                        placeholder="Optional"
                        value={detailSeasonalPrice}
                        onChange={(e) => setDetailSeasonalPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Special Pricing Tiers (USD / Night)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className={labelClass}>Weekend Rate, Fri & Sat (USD)</label>
                      <input
                        type="number"
                        disabled={!canWrite}
                        min={0}
                        max={MAX_PRICE}
                        step="any"
                        placeholder="Optional"
                        value={detailWeekendPrice}
                        onChange={(e) => setDetailWeekendPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Holiday Rate (USD)</label>
                      <input
                        type="number"
                        disabled={!canWrite}
                        min={0}
                        max={MAX_PRICE}
                        step="any"
                        placeholder="Optional"
                        value={detailHolidayPrice}
                        onChange={(e) => setDetailHolidayPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Peak-Season Rate (USD)</label>
                      <input
                        type="number"
                        disabled={!canWrite}
                        min={0}
                        max={MAX_PRICE}
                        step="any"
                        placeholder="Optional"
                        value={detailPeakPrice}
                        onChange={(e) => setDetailPeakPrice(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <p className={hintClass}>
                    Only the weekend rate is applied to bookings automatically. Seasonal, holiday, and peak rates are kept for reference.
                    {list(m.roomById.get(selectedRoom.id)?.pricing).length > 0 &&
                      ` ${plural(list(m.roomById.get(selectedRoom.id)?.pricing).length, 'dated price period')} also ${list(m.roomById.get(selectedRoom.id)?.pricing).length === 1 ? 'applies' : 'apply'} to this room.`}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Room Inventory
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelClass}>Total Physical Units</label>
                      <input
                        type="number"
                        disabled={!canWrite}
                        required
                        min={0}
                        max={MAX_UNITS}
                        step={1}
                        value={detailTotalUnits}
                        onChange={(e) => setDetailTotalUnits(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Available Units for Booking</label>
                      <input
                        type="number"
                        min={0}
                        max={numOr(detailTotalUnits)}
                        step={1}
                        disabled={!canWrite || !detailAvailEditable}
                        value={detailAvailableUnits}
                        onChange={(e) => setDetailAvailableUnits(e.target.value)}
                        className={`${inputClass} disabled:opacity-60`}
                      />
                    </div>
                  </div>
                  {!detailAvailEditable && (
                    <p className={hintClass}>Available units can be changed once this room is active and open tonight.</p>
                  )}
                </div>

                {canWrite && (
                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Save Pricing & Inventory
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* Tab 3: Maintenance Status, Room Status (Active/Inactive), Unavailable Date Blocks */}
            {detailTab === 'availability-status' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Maintenance Status
                      </span>
                      <StatusText status={isInactive(selectedRoom) ? 'Inactive' : selectedRoom.status} />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['Available', 'Occupied', 'Maintenance', 'Unavailable'] as const).map(
                        (st) => {
                          const active = !isInactive(selectedRoom) && selectedRoom.status === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              disabled={!canWrite || active || saving || isInactive(selectedRoom)}
                              onClick={() => changeRoomStatus(selectedRoom, st)}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-50 ${
                                active
                                  ? 'bg-teal-700 border-teal-700 text-white'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              {st}
                            </button>
                          );
                        },
                      )}
                    </div>
                    {(isInactive(selectedRoom) || blockedToday(selectedRoom)) && (
                      <p className={hintClass}>
                        {isInactive(selectedRoom)
                          ? 'Activate this room to change its maintenance status.'
                          : 'A date block covers today.'}
                      </p>
                    )}
                  </div>

                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Room Listing Status
                      </span>
                      <StatusText status={selectedRoom.roomStatus ?? 'Active'} />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['Active', 'Inactive'] as const).map((rs) => {
                        const active = (selectedRoom.roomStatus ?? 'Active') === rs;
                        return (
                          <button
                            key={rs}
                            type="button"
                            disabled={!canWrite || active}
                            onClick={() => updateRoom(selectedRoom.id, { roomStatus: rs })}
                            className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-50 ${
                              active
                                ? 'bg-teal-700 border-teal-700 text-white'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {rs}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Room Availability: Available & Unavailable Date Windows */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Unavailable / Blocked Dates ({(selectedRoom.unavailableDates ?? []).length})
                    </h3>
                    <span className="text-xs text-slate-500">
                      Dates outside these blocks remain open for booking
                    </span>
                  </div>

                  {canWrite && (
                    <form
                      onSubmit={handleAddUnavailableBlock}
                      className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
                    >
                      <div>
                        <label className={labelClass}>From Date</label>
                        <input
                          type="date"
                          required
                          value={blockStartDate}
                          onChange={(e) => {
                              const v = e.target.value;
                              setBlockStartDate(v);
                              if (v && (!blockEndDate || blockEndDate < v)) setBlockEndDate(v);
                            }}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>To Date</label>
                        <input
                          type="date"
                          required
                          min={blockStartDate || undefined}
                          value={blockEndDate}
                          onChange={(e) => setBlockEndDate(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Reason (optional)</label>
                        <input
                          value={blockReason}
                          onChange={(e) => setBlockReason(e.target.value)}
                          placeholder="e.g., Seasonal maintenance"
                          className={inputClass}
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <CalendarOff className="w-3.5 h-3.5" />
                        <span>Block Dates</span>
                      </button>
                    </form>
                  )}

                  {(selectedRoom.unavailableDates ?? []).length === 0 ? (
                    <div className="py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-500">
                      No dates are blocked for this room.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {(selectedRoom.unavailableDates ?? []).map((blk) => (
                        <div
                          key={blk.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatShortDate(blk.startDate)} – {formatShortDate(blk.endDate)}
                            </span>
                            {blk.reason && (
                              <span className="ml-2 text-slate-500 dark:text-slate-400">
                                · {blk.reason}
                              </span>
                            )}
                          </div>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => handleRemoveUnavailableBlock(blk.id)}
                              className="text-rose-600 hover:underline cursor-pointer shrink-0"
                            >
                              Mark Available
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Room Modal */}
      <Modal
        open={Boolean(editingRoomId)}
        onClose={() => setEditingRoomId(null)}
        title="Edit Room Details"
        subtitle="Update room category, guest capacity, pricing, inventory, and status"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Homestay Property</label>
              <Dropdown
                required
                value={editHomestayId}
                onChange={(e) => setEditHomestayId(e.target.value)}
                className={inputClass}
              >
                {!state.homestays.some((h) => h.id === editHomestayId) && (
                  <option value={editHomestayId}>{editingRoom?.homestayName || 'Choose a property'}</option>
                )}
                {state.homestays.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.location ? `${h.name} (${h.location})` : h.name}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Room Code (optional)</label>
              <input
                placeholder="Generated if left empty"
                value={editRoomCode}
                onChange={(e) => setEditRoomCode(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Room Name</label>
              <input
                required
                maxLength={120}
                value={editRoomType}
                onChange={(e) => setEditRoomType(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Room Type</label>
              <Dropdown
                value={editRoomCategory}
                onChange={(e) =>
                  setEditRoomCategory(e.target.value as NonNullable<Room['roomCategory']>)
                }
                className={inputClass}
              >
                {withCurrent(roomCategories, editingRoom?.roomCategory).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Bed Type</label>
              <ComboInput
                list="room-bed-types"
                value={editBedType}
                onChange={(e) => setEditBedType(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Maximum Adults</label>
              <input
                type="number"
                min={1}
                required
                max={MAX_CAPACITY}
                step={1}
                value={editMaxAdults}
                onChange={(e) => setEditMaxAdults(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Maximum Children</label>
              <input
                type="number"
                min={0}
                max={MAX_CAPACITY}
                step={1}
                value={editMaxChildren}
                onChange={(e) => setEditMaxChildren(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Bathroom Type</label>
              <Dropdown
                value={editBathroomType}
                onChange={(e) =>
                  setEditBathroomType(e.target.value as NonNullable<Room['bathroomType']>)
                }
                className={inputClass}
              >
                {(withCurrent(BATHROOM_TYPES, editingRoom?.bathroomType) as typeof BATHROOM_TYPES).map((bt) => (
                  <option key={bt} value={bt}>
                    {bt}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Standard Nightly Rate (USD)</label>
              <input
                type="number"
                required
                min={0}
                max={MAX_PRICE}
                step="any"
                value={editPricePerNight}
                onChange={(e) => setEditPricePerNight(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Seasonal Rate (USD)</label>
              <input
                type="number"
                min={0}
                max={MAX_PRICE}
                step="any"
                placeholder="Optional"
                value={editSeasonalPrice}
                onChange={(e) => setEditSeasonalPrice(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Total Inventory Units</label>
              <input
                type="number"
                required
                min={0}
                max={MAX_UNITS}
                step={1}
                value={editTotalUnits}
                onChange={(e) => setEditTotalUnits(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Available Units</label>
              <input
                type="number"
                min={0}
                max={numOr(editTotalUnits)}
                step={1}
                disabled={!editAvailEditable}
                placeholder="Set by status"
                value={editAvailableUnits}
                onChange={(e) => setEditAvailableUnits(e.target.value)}
                className={`${inputClass} disabled:opacity-60`}
              />
            </div>
            <div>
              <label className={labelClass}>Maintenance Status</label>
              <Dropdown
                value={editMaintenanceStatus}
                onChange={(e) => setEditMaintenanceStatus(e.target.value as Room['status'])}
                className={inputClass}
              >
                <option value="Available">Available</option>
                <option value="Occupied">Occupied</option>
                <option value="Maintenance">Maintenance</option>
                <option value="Unavailable">Unavailable</option>
              </Dropdown>
            </div>
            <div>
              <label className={labelClass}>Room Status</label>
              <Dropdown
                value={editRoomStatus}
                onChange={(e) =>
                  setEditRoomStatus(e.target.value as NonNullable<Room['roomStatus']>)
                }
                className={inputClass}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </Dropdown>
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingRoomId(null)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
