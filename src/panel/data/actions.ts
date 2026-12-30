import { bookingsRes, quote } from '@/components/ws/bookings';
import { cityCenter, homestaysRes, roomsRes, tripsRes } from '@/components/ws/catalog';
import type { Ws } from '@/components/ws/context';
import { moderate, promosRes, reviewsRes, ticketBody } from '@/components/ws/engage';
import { expensesRes } from '@/components/ws/finance-res';
import { guidesRes, saveSchedule, setSchedule, vehiclesRes } from '@/components/ws/ops';
import { paidByStripe, STRIPE_REFUND_NOTE } from '@/components/ws/shared';
import { createAdminSupportTicket, createAdminUser, updateAdminCreditStatus, updateAdminSupportTicket, updateBookingStatus } from '@/lib/api';
import { addDays, api, call, errText, label, list, num, round2, type Doc, type FileRef, type Rec } from '@/lib/ws/core';
import { DEFAULT_METHOD, MANUAL_PAYMENTS } from '@/lib/payment-methods';
import { download } from '@/lib/ws/files';
import { RAW_STATUS } from '@/lib/ws/model';
import type * as T from '../types/admin';
import * as M from './map';
import type { AdminStoreState } from './seedData';

/** Files uploaded during this session, so records keep their name, type, and size. */
export const uploaded = new Map<string, FileRef>();

const now = () => new Date().toISOString();
const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const has = (o: object, ...keys: string[]) => keys.some((k) => k in o);
const need = <V,>(v: V | undefined | null, what = 'Record'): V => {
  if (v === undefined || v === null) throw new Error(`${what} not found`);
  return v;
};
const fail = (msg: string): never => { throw new Error(msg); };
const toSlots = (rows?: { id: string; startDate: string; endDate: string; note?: string; reason?: string }[]) =>
  (rows ?? []).map((r) => ({ id: r.id, from: r.startDate, to: r.endDate, reason: r.note ?? r.reason ?? '' }));
const money = (v: unknown) => (num(v) > 0 ? round2(num(v)) : '');
const int = (v: unknown) => Math.round(num(v));
const setBooking = (id: string, s: string) => updateBookingStatus(id, RAW_STATUS[s]);

function media(urls: string[] | undefined, fallback?: string) {
  const out = (urls ?? (fallback ? [fallback] : [])).map((u) => u.trim()).filter(Boolean);
  for (const u of out) if (!/^(https?:\/\/|\/)/.test(u)) fail('Enter a full link starting with https://');
  return Array.from(new Set(out));
}

function toDocs(rows: (Partial<T.GuideCredentialDoc> & Partial<T.VehicleDocumentRecord> & { id: string })[], prev: Doc[]): Doc[] {
  return rows.map(({ id, fileUrl, ...rest }) => {
    const fid = M.privateId(fileUrl);
    const old = prev.find((d) => d.id === id);
    const file = fid ? uploaded.get(fid) ?? (old?.id === fid ? old : { id: fid }) : { id, noFile: true, uploadedAt: old?.uploadedAt ?? now() };
    return { ...old, ...file, ...rest, name: rest.title || (file as Doc).name || 'Document' };
  });
}

function coords(text?: string) {
  const m = /(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/.exec(text ?? '');
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
}

const SETTINGS_KEYS: Partial<Record<keyof T.SystemSettings, string>> = {
  companyName: 'siteName', logoUrl: 'logo', siteDescription: 'siteDescription', hqAddress: 'contactAddress', supportEmail: 'contactEmail', hotline: 'contactPhone',
  currency: 'currency', homestayCommissionPct: 'commissionHost', tripCommissionPct: 'commissionOperator', taxName: 'taxName', taxRatePct: 'taxRate',
  taxIdNumber: 'taxId', invoiceFooter: 'invoiceFooter', paymentMethods: 'paymentMethods', cancelCutoffDays: 'cancelCutoffDays', minLeadDays: 'minLeadDays', maxNights: 'maxNights',
  requireApproval: 'requireApproval', requireVerifiedReviews: 'requireVerifiedReviews', allowPartialPayments: 'allowPartial', depositAmount: 'depositAmount',
  cardPaymentsEnabled: 'cardPaymentsEnabled', bankSettlementAccount: 'bankInstructions', notifyEmailEnabled: 'notifyGuestEmail', notifyWebsiteEnabled: 'notifyWebsite',
  notifyOnNewBooking: 'notifyTeamEmail', notifyTelegram: 'notifyTelegram', autoReminders: 'autoReminders', autoPaymentReminders: 'autoPaymentReminders', reminderDays: 'reminderDays',
  termsContent: 'termsText', privacyContent: 'privacyText', cancellationPolicyContent: 'cancellationText', termsUpdatedAt: 'termsUpdatedAt', privacyUpdatedAt: 'privacyUpdatedAt',
  cancellationUpdatedAt: 'cancellationUpdatedAt', passwordMinLength: 'passwordMinLength', maxLoginAttempts: 'loginAttempts', adminLoginAttempts: 'adminLoginAttempts',
  guestSessionDays: 'guestSessionDays', adminSessionHours: 'adminSessionHours', mapProvider: 'mapProvider', maintenanceMode: 'maintenanceMode', maintenanceMessage: 'maintenanceMessage',
};

export function settingsPatch(p: Partial<T.SystemSettings>): Doc {
  const out: Doc = {};
  for (const [k, v] of Object.entries(p)) {
    const key = SETTINGS_KEYS[k as keyof T.SystemSettings];
    if (key) out[key] = v ?? '';
  }
  if (out.depositAmount !== undefined) out.depositAmount = int(out.depositAmount);
  if (p.bookingConfirmationMode) out.autoConfirm = p.bookingConfirmationMode === 'Instant';
  if (p.supportedCurrencies) {
    out.currencies = p.supportedCurrencies.filter((c) => c.enabled).map((c) => c.code);
    for (const c of p.supportedCurrencies) {
      if (c.code === 'VND' && c.rateToUsd > 0) out.vndPerUsd = c.rateToUsd;
      if (c.code === 'MMK' && c.rateToUsd > 0) out.mmkPerUsd = c.rateToUsd;
    }
  }
  if (p.supportedLanguages) out.languages = p.supportedLanguages.filter((l) => l.enabled).map((l) => l.code);
  return out;
}

export type Run = (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>;

export function buildActions(ws: Ws, state: AdminStoreState, run: Run, ask: (text: string, fn: () => Promise<unknown>, ok: string, action?: string) => Promise<boolean>) {
  const { m } = ws;
  const me = m.s.me.email || 'Admin';
  const go = (ok: string, fn: () => Promise<unknown>) => run(fn, ok);
  const find = <V extends { id: string }>(rows: V[], id: string, what?: string) => need(rows.find((r) => r.id === id), what);
  const send = async (body: Doc) => {
    const r = await api.send(body);
    if (r.delivery === 'not_delivered') ws.toast('Message saved but not delivered. Email is unavailable and this guest has no website inbox.', 'error');
    else ws.toast(`Message sent by ${label(r.delivery).toLowerCase()}`);
    return r;
  };
  const channel = (c: string) => (c === 'In-App Notice' ? 'website' : 'both');
  const settings = (body: Doc) => api.patch('settings', 'global', body);
  const crud = <V,>(c: string, name: string, map: (v: Partial<V>) => Doc) => {
    const clean = (v: Partial<V>) => Object.fromEntries(Object.entries(map(v)).filter(([, x]) => x !== undefined));
    return {
      add: (v: V) => go(`${name} added`, () => api.create(c, clean(v))),
      update: (id: string, v: Partial<V>) => go(`${name} updated`, () => api.patch(c, id, clean(v))),
      remove: (id: string) => ask(`Delete this ${name.toLowerCase()}?`, () => api.remove(c, id), `${name} deleted`),
    };
  };

  // ------------------------------------------------------------ customers
  const custExt = (c: Partial<T.Customer>): Doc => {
    const o: Doc = {};
    if (c.nationality !== undefined) o.nationality = c.nationality;
    if (c.address !== undefined) o.address = c.address;
    if (c.tier) o.group = M.TIER.from(c.tier);
    if (c.status) o.status = M.CUST_STATUS.from(c.status);
    return o;
  };

  // ------------------------------------------------------------ homestays
  async function providerFor(h: Partial<T.Homestay>, r?: Rec) {
    const name = (h.hostName ?? '').trim();
    const email = (h.hostEmail ?? '').trim().toLowerCase();
    const cur = r?.providerId ? m.providerById.get(r.providerId) : undefined;
    if (!name) return '';
    if (cur && cur.name === name) return cur.id;
    // An in-house listing stays in-house while its contact name is unchanged.
    if (r && !cur && String(r.contactName ?? '').trim().toLowerCase() === name.toLowerCase()) return r.providerId ?? '';
    const hit = m.providers.find((p) => String(p.name).toLowerCase() === name.toLowerCase()) ?? (email ? m.providers.find((p) => p.id !== cur?.id && String(p.email ?? '').toLowerCase() === email) : undefined);
    if (hit) return hit.id;
    const created = await api.create('providers', { name, email, phone: h.hostPhone ?? '', contact: name, type: h.ownerType === 'Provider' ? 'both' : 'host', location: h.city ?? r?.city ?? '', status: 'active', approval: 'approved', verification: 'pending' });
    return created.id;
  }
  async function saveStay(p: Partial<T.Homestay>, r: Rec | null) {
    const res = homestaysRes(ws);
    const v: Doc = r ? { ...r } : { ...res.defaults };
    const ext: Doc = {};
    if (p.name !== undefined) v.name = p.name;
    if (p.description !== undefined) v.description = p.description || (r ? '' : p.name);
    if (!v.description) fail('Enter a description');
    if (has(p, 'city', 'province')) v.city = p.city || p.province || v.city;
    if (p.district !== undefined) v.district = p.district;
    if (p.address !== undefined) v.address = p.address;
    if (p.province !== undefined) v.province = p.province;
    if (p.mapLocation !== undefined) {
      const c = coords(p.mapLocation);
      if (c) Object.assign(v, c);
      else if (p.mapLocation.trim()) fail('Enter the map location as coordinates, for example 16.0544, 108.2022');
    }
    if (p.basePricePerNight !== undefined) v.price = p.basePricePerNight;
    if (p.featured !== undefined) v.featured = p.featured;
    if (p.facilities) v.facilities = p.facilities;
    if (p.images) v.images = media(p.images);
    if (p.propertyStatus) v.status = M.PROP_STATUS.from(p.propertyStatus);
    if (p.approvalStatus) v.approval = M.APPROVAL.from(p.approvalStatus);
    if (p.totalRooms !== undefined && !m.rooms.some((x) => x.staySlug === r?.id)) {
      v.bedrooms = int(p.totalRooms);
      if (!r) { v.beds = v.bedrooms; v.maxGuests = Math.max(2, v.bedrooms * 2); }
    }
    if (p.verification) {
      const { ownershipDoc, identityVerified, safetyCompliance } = p.verification;
      v.verification = ownershipDoc && identityVerified && safetyCompliance ? 'verified' : 'pending';
      ext.checks = p.verification;
    }
    if (p.houseRules) {
      const h = p.houseRules;
      Object.assign(v, { checkInTime: h.checkInTime, checkOutTime: h.checkOutTime, smokingAllowed: h.smokingAllowed, petsAllowed: h.petsAllowed, houseRules: h.additionalRules ?? '' });
    }
    if (p.region) ext.region = M.REGION.from(p.region);
    if (p.ownerType) ext.ownerType = p.ownerType;
    // Check the location before a provider record is created.
    if (!r && v.lat === undefined && !cityCenter(v.city, v.province)) fail(`Enter map coordinates for "${v.city}"`);
    if (p.hostName !== undefined) {
      v.providerId = await providerFor(p, r ?? undefined);
      Object.assign(v, { contactName: p.hostName, contactEmail: p.hostEmail ?? '', contactPhone: p.hostPhone ?? '' });
    }
    const id = (await res.save!(v, r)) as string;
    if (Object.keys(ext).length) await api.patch('homestays', id, ext);
  }

  // ------------------------------------------------------------ rooms
  async function saveRoom(p: Partial<T.Room>, r: Rec | null) {
    const res = roomsRes(ws);
    const old = r ? find(state.rooms, r.id) : null;
    const v: Doc = r ? { ...r } : { ...res.defaults, bedType: '' };
    const ext: Doc = {};
    if (p.homestayId) v.staySlug = p.homestayId;
    if (p.roomType !== undefined) v.name = p.roomType;
    if (p.roomCategory) v.roomType = M.ROOM_TYPES.includes(p.roomCategory.toLowerCase()) ? p.roomCategory.toLowerCase() : p.roomCategory;
    if (p.maxAdults !== undefined) v.capacityAdults = p.maxAdults;
    if (p.maxChildren !== undefined) v.capacityChildren = p.maxChildren;
    if (p.bedType !== undefined) v.bedType = p.bedType;
    if (p.bathroomType) { v.bathroom = p.bathroomType === 'Shared Bathroom' ? 'shared' : 'private'; ext.bathroomType = p.bathroomType; }
    if (p.pricePerNight !== undefined) v.price = p.pricePerNight;
    if (has(p, 'seasonalPrice')) ext.seasonalPrice = money(p.seasonalPrice);
    if (p.specialPricing) {
      v.weekendPrice = money(p.specialPricing.weekendPrice);
      ext.holidayPrice = money(p.specialPricing.holidayPrice);
      ext.peakPrice = money(p.specialPricing.peakSeasonPrice);
    }
    if (p.totalUnits !== undefined) v.inventoryCount = p.totalUnits;
    if (p.amenities) v.facilities = p.amenities;
    if (p.images) v.images = media(p.images);
    if (p.unavailableDates) v.unavailable = toSlots(p.unavailableDates);
    if (p.roomCode !== undefined) ext.roomCode = p.roomCode;
    if (p.roomStatus) v.active = p.roomStatus === 'Inactive' ? 'inactive' : 'active';
    if (p.status && p.status !== old?.status) {
      v.condition = p.status === 'Maintenance' ? 'maintenance' : p.status === 'Unavailable' ? 'unavailable' : 'available';
      ext.occupied = p.status === 'Occupied';
      if (p.status === 'Occupied') ext.heldUnits = int(v.inventoryCount);
      else ext.heldUnits = 0;
    } else if (p.availableUnits !== undefined && v.condition === 'available' && v.active !== 'inactive' && p.availableUnits !== old?.availableUnits) {
      const used = r ? m.bookings.filter((b) => b.roomId === r.id && b.status === 'confirmed' && b.checkIn <= m.now && b.checkOut > m.now).length : 0;
      ext.heldUnits = Math.max(0, int(v.inventoryCount) - used - p.availableUnits);
      ext.occupied = false;
    }
    const id = (await res.save!(v, r)) as string;
    if (Object.keys(ext).length) await api.patch('rooms', id, ext);
  }

  // ------------------------------------------------------------ trips
  async function saveTrip(p: Partial<T.TripPackage>, r: Rec | null) {
    const res = tripsRes(ws);
    const v: Doc = r ? { ...r, hub: r.core.baseCity ?? '' } : { ...res.defaults };
    const ext: Doc = {};
    if (p.title !== undefined) v.name = p.title;
    if (p.description !== undefined) v.description = p.description || (r ? '' : p.title);
    if (!v.description) fail('Enter a description');
    if (p.highlights) v.highlights = p.highlights;
    if (p.destination !== undefined) v.destination = p.destination;
    if ((p as Doc).hub !== undefined) v.hub = (p as Doc).hub;
    if (p.locations) v.locations = p.locations;
    if (p.durationDays !== undefined) v.days = p.durationDays;
    if (p.durationNights !== undefined) v.nights = p.durationNights;
    if (p.pricePerGuest !== undefined) v.price = p.pricePerGuest;
    if (p.pricing) Object.assign(v, { price: p.pricing.adultPrice, childPrice: money(p.pricing.childPrice), groupPrice: money(p.pricing.groupPrice), groupSize: num(p.pricing.minGroupForDiscount) || '' });
    if (p.minParticipants !== undefined) v.minParticipants = p.minParticipants;
    if (p.maxGroupSize !== undefined) v.maxParticipants = p.maxGroupSize || '';
    if (p.category) v.category = p.category === 'Food & Culinary' ? 'Food' : p.category;
    if (p.inclusions) v.inclusions = p.inclusions;
    if (p.exclusions) v.exclusions = p.exclusions;
    if (p.itinerary) {
      v.itinerary = p.itinerary.map((d) => ({ title: d.title, detail: d.activities }));
      ext.itineraryExtra = p.itinerary.map((d) => ({ meals: d.meals ?? '', accommodation: d.accommodation ?? '' }));
    }
    if (p.meetingPoint !== undefined) v.meetingPoint = p.meetingPoint;
    if (p.departureLocation !== undefined) ext.departureLocation = p.departureLocation;
    if (p.cancellationPolicy !== undefined) v.cancellationPolicy = p.cancellationPolicy;
    if (p.packageStatus) v.status = M.PKG_STATUS.from(p.packageStatus);
    if (!r && p.approvalStatus === 'Pending Approval') v.approval = 'pending';
    if (p.featured !== undefined) v.featured = p.featured;
    if (p.images) v.images = media(p.images);
    if (p.videos) v.videos = media(p.videos);
    const id = (await res.save!(v, r)) as string;
    if (Object.keys(ext).length) await api.patch('trips', id, ext);
  }

  // ------------------------------------------------------------ schedules
  function schedBody(p: Partial<T.TripSchedule>, r?: Rec): Doc {
    const o: Doc = {};
    if (p.packageId && !r) o.service = p.packageId;
    if (p.departureDate) o.departureDate = p.departureDate;
    if (p.returnDate) o.returnDate = p.returnDate;
    if (p.departureTime !== undefined) o.departureTime = p.departureTime;
    if (p.returnTime !== undefined) o.returnTime = p.returnTime;
    if (p.guideId !== undefined) o.guideId = p.guideId;
    if (p.transportId !== undefined) o.vehicleId = p.transportId;
    if (p.totalSeats !== undefined) o.capacity = p.totalSeats;
    if (p.notes !== undefined) o.notes = p.notes;
    if (p.bookedSeats !== undefined && p.bookedSeats !== (r?.booked ?? 0)) o.override = p.bookedSeats;
    if (p.status && M.SCHED.from(p.status) !== (r?.status ?? 'scheduled')) o.statusMode = M.SCHED.from(p.status);
    return o;
  }

  // ------------------------------------------------------------ guides
  async function saveGuide(p: Partial<T.TourGuide>, r: Rec | null) {
    const v: Doc = r ? { ...r } : { status: 'active', verification: 'pending' };
    const ext: Doc = {};
    if (p.fullName !== undefined) v.name = p.fullName;
    if (p.email !== undefined) v.email = p.email;
    if (p.phone !== undefined) v.phone = p.phone;
    if (p.address !== undefined) v.address = p.address;
    if (has(p, 'profilePhoto')) v.photo = media(p.profilePhoto ? [p.profilePhoto] : [])[0] ?? '';
    if (p.languages) v.languages = p.languages;
    if (p.specializations) v.specializations = p.specializations;
    if (p.regionSpecialty !== undefined) ext.regionSpecialty = p.regionSpecialty;
    if (p.yearsExperience !== undefined) v.experienceYears = p.yearsExperience;
    if (p.licenseNumber !== undefined) v.licenseNumber = p.licenseNumber;
    if (p.licenseType) ext.licenseType = p.licenseType;
    if (p.licenseExpiry !== undefined) v.licenseExpiry = p.licenseExpiry;
    if (p.feePerTrip !== undefined) v.fee = p.feePerTrip;
    if (p.status) v.status = M.GUIDE.from(p.status);
    if (p.availableDates) v.available = toSlots(p.availableDates);
    if (p.credentials) v.documents = toDocs(p.credentials, list(r?.documents));
    if (p.verification) {
      const { status, idDocumentNumber, ...checks } = p.verification;
      v.verification = M.VERIFY.from(status);
      v.idNumber = idDocumentNumber ?? '';
      ext.checks = status === 'Verified' && r?.verification !== 'verified' ? { ...checks, verifiedBy: me, verifiedAt: now() } : checks;
    }
    const id = (await guidesRes(ws).save!(v, r)) as string;
    if (Object.keys(ext).length) await api.patch('guides', id, ext);
  }

  // ------------------------------------------------------------ vehicles
  async function syncTransfers(vehicleId: string, rows: T.VehicleTransferRecord[], driverId: string) {
    const prev = m.transfers.filter((t) => t.vehicleId === vehicleId);
    const shown = state.transportation.find((v) => v.id === vehicleId)?.transfers ?? [];
    for (const t of rows) {
      const body = { kind: t.transferType.toLowerCase(), customer: t.guestName, from: t.pickupLocation, to: t.dropoffLocation, date: t.transferDate, time: t.transferTime, passengers: t.passengers, price: t.price, status: M.TRANSFER.from(t.status), vehicleId };
      const old = shown.find((x) => x.id === t.id);
      if (!old) await api.create('transfers', { ...body, driverId });
      else if (JSON.stringify(old) !== JSON.stringify(t)) await api.patch('transfers', t.id, body);
    }
    for (const t of prev) if (!rows.some((x) => x.id === t.id)) await api.remove('transfers', t.id);
  }
  async function saveVehicle(p: Partial<T.Transportation>, r: Rec | null) {
    if (r && p.transfers && Object.keys(p).length === 1) return syncTransfers(r.id, p.transfers, r.driverId ?? '');
    const v: Doc = r ? { ...r } : { status: 'available' };
    const ext: Doc = {};
    if (p.vehicleName !== undefined) v.name = p.vehicleName;
    if (p.model !== undefined) v.model = p.model;
    if (has(p, 'year')) ext.year = p.year || '';
    if (p.plateNumber !== undefined) v.plateNumber = p.plateNumber;
    if (p.type) v.vehicleType = p.type;
    if (p.capacity !== undefined) v.capacity = p.capacity;
    if (p.images) v.images = media(p.images);
    if (p.baseRegion !== undefined) ext.baseRegion = p.baseRegion;
    if (p.driverName !== undefined) {
      v.driverName = p.driverName;
      v.driverPhone = p.driverPhone ?? '';
      ext.driverLicenseNumber = p.driverLicenseNumber ?? '';
      const name = p.driverName.trim();
      const hit = m.drivers.find((d) => d.id === r?.driverId && d.name === name) ?? m.drivers.find((d) => String(d.name).toLowerCase() === name.toLowerCase());
      if (!name) v.driverId = '';
      else if (hit) v.driverId = hit.id;
      else v.driverId = (await api.create('drivers', { name, phone: v.driverPhone, licenseNumber: ext.driverLicenseNumber, status: 'active' })).id;
    }
    if (p.availableDates) ext.available = toSlots(p.availableDates);
    if (p.pricing) {
      v.price = p.pricing.airportTransferPrice;
      v.rentalPrice = money(p.pricing.dailyRentalPrice);
      Object.assign(ext, { hotelPrice: money(p.pricing.hotelTransferPrice), stationPrice: money(p.pricing.stationTransferPrice), perKmRate: money(p.pricing.perKmRate) });
    }
    if (p.maintenanceRecords) v.maintenance = p.maintenanceRecords.map((x) => ({ id: x.id, date: x.serviceDate, work: x.serviceType, workshop: x.workshop, cost: x.cost, next: x.nextServiceDate ?? '', notes: x.notes ?? '', status: x.status }));
    if (p.insuranceProvider !== undefined) v.insurer = p.insuranceProvider;
    if (p.insurancePolicyNumber !== undefined) ext.insurancePolicy = p.insurancePolicyNumber;
    if (p.insuranceExpiry !== undefined) v.insuranceExpiry = p.insuranceExpiry;
    if (p.documents) v.documents = toDocs(p.documents, list(r?.documents));
    if (p.status) v.status = M.VEHICLE.from(p.status);
    const id = (await vehiclesRes(ws).save!(v, r)) as string;
    if (Object.keys(ext).length) await api.patch('vehicles', id, ext);
    if (p.transfers?.length) await syncTransfers(id, p.transfers, v.driverId ?? '');
  }

  // ------------------------------------------------------------ bookings
  const history = (id: string, action: string, details: string) =>
    api.patch('bookings', id, { history: [{ id: uid('h'), action, details, actor: me, timestamp: now() }, ...list(m.ext('bookings', id).history)].slice(0, 100) });
  const people = (rows: T.BookingParticipant[], prev: Doc[] = []) =>
    rows.map((p) => ({ ...prev.find((x, i) => (x.id || `p${i}`) === p.id), id: p.id, name: p.fullName, type: p.ageGroup === 'Child' ? 'child' : 'adult', idNumber: p.idNumber ?? '', note: p.specialRequest ?? '' }));
  function bookingBody(p: Partial<T.Booking>, r: Rec | null, reprice = false): Doc {
    const v: Doc = r ? { ...r } : { status: 'pending' };
    const g = p.guestInfo;
    if (g) Object.assign(v, { name: g.leadGuestName, email: g.leadGuestEmail, phone: g.leadGuestPhone, nationality: g.nationality ?? '', participants: people(g.participants, list(r?.participants)) });
    if (p.itemId) v.selection = M.keyOf(p.itemId);
    if (p.startDate) v.checkIn = p.startDate;
    if (p.endDate) v.checkOut = p.endDate;
    if (p.guests !== undefined) v.guests = p.guests;
    if (has(p, 'notes')) v.message = p.notes ?? '';
    const a = p.assignments;
    if (a) Object.assign(v, { roomId: a.roomId ?? '', scheduleId: a.scheduleId ?? '', guideId: a.guideId ?? '', vehicleId: a.transportId ?? '' });
    if (v.checkIn && (!v.checkOut || v.checkOut <= v.checkIn) && !String(v.selection).startsWith('homestay:')) v.checkOut = addDays(v.checkIn, 1);
    if (!r) { v.discount = p.discountAmount ?? 0; v.coupon = p.couponCode ?? ''; v.appliedCoupon = v.coupon; }
    // Edits keep the current price unless a new total is given or repricing is requested.
    if (r) v.keepPrice = p.totalAmount === undefined || (!reprice && round2(p.totalAmount) === round2(r.total));
    if (p.totalAmount !== undefined && !v.keepPrice) {
      const gross = round2(p.totalAmount + num(v.discount));
      v.customTotal = gross > 0 && gross !== quote(ws, v) ? gross : '';
    }
    return v;
  }
  async function refund(id: string, amount: number, reason: string, method: string) {
    const r = await call<Rec>(`/bookings/${id}/refund-request`, 'POST', { amount, reason });
    if (ws.can('finance')) await api.patch('refunds', r.id, { method: M.METHOD.from(method) });
    else await api.patch('bookings', id, { refundMethods: { ...m.ext('bookings', id).refundMethods, [r.id]: M.METHOD.from(method) } });
  }
  async function pay(id: string, amount: number, method: string, reference = '', status = 'paid') {
    const b = need(m.bookingById.get(id), 'Booking');
    if (!(amount > 0)) fail('Enter an amount greater than zero');
    const kind = b.paid > 0 ? 'balance' : amount + 0.01 >= b.total ? 'full' : 'deposit';
    await api.create('payments', { bookingId: id, amount, date: m.now, method, kind, reference, status });
  }
  const pendingPays = (id: string) => m.payments.filter((p) => (p.bookingId === id || p.id === id) && p.status === 'pending' && p.source === 'manual');

  // ------------------------------------------------------------ reviews
  const review = (id: string) => {
    const r = find(m.reviews, id, 'Review');
    if (r.sample) fail('Sample reviews cannot be changed. They are replaced automatically when a real review is published.');
    return r;
  };

  // ------------------------------------------------------------ promotions
  function promoBody(p: Partial<T.Promotion>, r: Rec | null): Doc {
    const res = promosRes(ws);
    const v: Doc = r ? { ...r } : { ...res.defaults };
    if (p.code !== undefined && !r) v.code = p.code;
    if (p.title !== undefined) v.name = p.title;
    if (has(p, 'description')) v.description = p.description ?? '';
    if (p.discountType) v.type = p.discountType === 'Percentage' ? 'percent' : 'fixed';
    if (p.discountValue !== undefined) v[v.type === 'percent' ? 'percent' : 'amount'] = p.discountValue;
    if (p.minBookingAmount !== undefined) v.minBooking = money(p.minBookingAmount);
    if (has(p, 'maxDiscountAmount')) v.maxDiscount = money(p.maxDiscountAmount);
    if (p.maxUses !== undefined) v.maxRedemptions = p.maxUses;
    if (p.serviceScope) v.scope = p.serviceScope === 'Rooms' ? 'homestays' : M.SCOPE.from(p.serviceScope);
    if (p.selectedServiceIds) v.services = p.selectedServiceIds.map(M.keyOf);
    if (v.scope === 'selected' && !list(v.services).length) fail('Choose at least one service');
    if (p.customerEligibility) {
      const tiers = p.eligibleTiers ?? [];
      if (p.customerEligibility === 'All Customers') v.eligibility = 'all';
      else if (!tiers.length) fail('Choose a customer group');
      else if (tiers.length > 1) fail('A coupon can target one customer group at a time');
      else v.eligibility = M.TIER.from(tiers[0]);
    }
    if (p.firstBookingOnly !== undefined) v.firstBookingOnly = p.firstBookingOnly;
    if (has(p, 'isSeasonal', 'seasonLabel')) v.season = p.isSeasonal === false ? '' : p.seasonLabel || 'Seasonal';
    if (p.startDate !== undefined) v.startDate = p.startDate;
    if (p.expiryDate !== undefined) v.endDate = p.expiryDate;
    if (p.featured !== undefined) v.featured = p.featured;
    if (p.status) v.status = M.PROMO.from(p.status);
    return v;
  }

  // ------------------------------------------------------------ support
  const ticket = (id: string) => find(m.tickets, id, 'Ticket');
  const tplBody = (t: Partial<T.SupportResponseTemplate>) => ({ name: t.title, category: t.category, subject: t.subject, body: t.body?.replaceAll('{customerName}', '{{name}}') });
  const templates = crud<Partial<T.SupportResponseTemplate>>('templates', 'Template', tplBody);
  const faqs = crud<Partial<T.SupportFaqItem>>('faqs', 'FAQ', (f) => ({ question: f.question, answer: f.answer, category: f.category, status: f.status?.toLowerCase() }));
  const banners = crud<Partial<T.WebsiteBanner>>('content', 'Banner', (b) => ({
    title: b.title, body: b.subtitle, linkLabel: b.ctaLabel, link: b.targetUrl, image: b.imageUrl === undefined ? undefined : media(b.imageUrl ? [b.imageUrl] : [])[0] ?? '',
    kind: b.placement ? (b.placement === 'Announcement Bar' ? 'announcement' : 'banner') : undefined, status: b.active === undefined ? undefined : b.active ? 'published' : 'draft',
  }));
  const pages = crud<Partial<T.WebsitePageContent>>('content', 'Page', (p) => ({ kind: 'page', title: p.title, summary: p.summary, body: p.body, image: p.imageUrl === undefined ? undefined : media(p.imageUrl ? [p.imageUrl] : [])[0] ?? '', status: p.published === undefined ? undefined : p.published ? 'published' : 'draft' }));
  const dests = crud<Partial<T.DestinationItem>>('destinations', 'Destination', (d) => ({ name: d.name, province: d.province, region: d.region && M.REGION.from(d.region), description: d.highlights, featured: d.featured, status: d.status && (d.status === 'Hidden' ? 'inactive' : 'active') }));
  const cats = crud<Partial<T.CatalogCategoryItem>>('categories', 'Category', (c) => ({ name: c.name, kind: c.scope && M.CAT_SCOPE.from(c.scope), description: c.description, status: c.active === undefined ? undefined : c.active ? 'active' : 'inactive' }));
  const profile = (id: string, u: Partial<T.AdminUserAccount>) =>
    settings({ adminProfiles: { ...m.settings.adminProfiles, [id]: { ...m.settings.adminProfiles?.[id], ...(u.fullName !== undefined ? { fullName: u.fullName } : {}), ...(u.department !== undefined ? { department: u.department } : {}) } } });

  return {
    addCustomer: (c: Partial<T.Customer>) => go('Customer added', async () => {
      const { id } = await call('/customers', 'POST', { name: c.fullName, email: c.email, phone: c.phone ?? '', invite: !!m.s.integrations.email });
      await api.patch('customers', id, custExt(c));
    }),
    updateCustomer: (id: string, c: Partial<T.Customer>) => go('Customer updated', async () => {
      const r = find(m.customers, id, 'Customer');
      if (has(c, 'fullName', 'email', 'phone') && (c.fullName !== r.name || c.email !== r.email || (c.phone ?? '') !== r.phone)) await call(`/customers/${id}`, 'PATCH', { name: c.fullName, email: c.email, phone: c.phone ?? '' });
      await api.patch('customers', id, custExt(c));
    }),
    addCustomerNote: (id: string, text: string) => go('Note added', () => api.patch('customers', id, { internalNotes: [{ id: uid('n'), text: text.trim(), by: me, at: now() }, ...list(m.ext('customers', id).internalNotes)] })),
    sendCustomerMessage: (id: string, p: { subject: string; body: string; channel: T.CustomerMessage['channel'] }) =>
      run(() => send({ customerId: id, subject: p.subject, body: p.body, channel: channel(p.channel) })),
    updateCustomerVerification: (id: string, p: Partial<T.CustomerVerification>) => go('Verification updated', async () => {
      if (p.email !== undefined) await call(`/customers/${id}`, 'PATCH', { emailVerified: p.email });
      const o: Doc = {};
      if (p.phone !== undefined) o.phoneVerified = p.phone;
      if (p.identity !== undefined) o.identity = p.identity ? 'verified' : 'unverified';
      if (Object.keys(o).length) await api.patch('customers', id, o);
    }),
    updateCustomerSecurity: (id: string, action: 'toggle_lock' | 'flag_suspicious' | 'clear_suspicious' | 'force_reset', note?: string) => go(action === 'force_reset' ? 'Password reset link sent' : 'Security settings updated', async () => {
      if (action === 'force_reset') { await call(`/customers/${id}/reset-password`, 'POST'); await api.patch('customers', id, { lastPasswordResetAt: now() }); return; }
      await api.patch('customers', id, action === 'toggle_lock' ? { accessLocked: !m.ext('customers', id).accessLocked } : action === 'flag_suspicious' ? { suspicious: true, suspiciousNote: note ?? '' } : { suspicious: false, suspiciousNote: '' });
    }),

    addHomestay: (h: Partial<T.Homestay>) => go('Homestay added', () => saveStay(h, null)),
    updateHomestay: (id: string, p: Partial<T.Homestay>) => go('Homestay updated', () => saveStay(p, find(m.homestays, id))),
    approveHomestay: (id: string, d: boolean | 'Approved' | 'Rejected' | 'Changes Requested', note?: string) => {
      const approval = M.APPROVAL.from(typeof d === 'boolean' ? (d ? 'Approved' : 'Rejected') : d);
      return go(approval === 'approved' ? 'Homestay approved' : 'Decision saved', () => api.patch('homestays', id, { approval, approvalNote: note ?? '', ...(approval === 'approved' ? { status: 'active', approvedBy: me } : {}) }));
    },

    addRoom: (r: Partial<T.Room>) => go('Room added', () => saveRoom(r, null)),
    updateRoom: (id: string, p: Partial<T.Room>) => go('Room updated', () => saveRoom(p, find(roomsRes(ws).rows, id))),
    deleteRoom: (id: string) => ask('Delete this room?', () => roomsRes(ws).remove!(find(m.rooms, id)), 'Room deleted'),

    addTripPackage: (p: Partial<T.TripPackage>) => go('Trip package added', () => saveTrip(p, null)),
    updateTripPackage: (id: string, p: Partial<T.TripPackage>) => go('Trip package updated', () => saveTrip(p, find(m.trips, id))),
    approveTripPackage: (id: string, d: boolean | 'Active' | 'Rejected', note?: string) => {
      const ok = d === true || d === 'Active';
      return go(ok ? 'Trip package approved' : 'Trip package rejected', () => api.patch('trips', id, ok ? { approval: 'approved', status: 'published', approvalNote: note ?? '', approvedBy: me } : { approval: 'rejected', approvalNote: note ?? '' }));
    },

    addTripSchedule: (s: Partial<T.TripSchedule>) => go('Schedule added', () => saveSchedule(ws, { statusMode: 'auto', ...schedBody(s) }, null)),
    updateTripSchedule: (id: string, p: Partial<T.TripSchedule>) => go('Schedule updated', () => { const r = find(m.schedules, id); return setSchedule(ws, r, schedBody(p, r)); }),
    notifyScheduleCustomers: (id: string, p: { subject: string; message: string }) => run(async () => {
      const sent = await call<Rec[]>(`/schedules/${id}/notify`, 'POST', { note: [p.subject, p.message].filter(Boolean).join('\n') });
      if (!sent.length) fail('No active bookings are linked to this schedule');
      const delivered = sent.filter((x) => x.delivery !== 'not_delivered').length;
      await api.patch('schedules', id, { notificationsLog: [{ id: uid('n'), subject: p.subject, message: p.message, recipientsCount: delivered, sentAt: now(), sentBy: me }, ...list(m.ext('schedules', id).notificationsLog)] });
      if (delivered < sent.length) ws.toast(`${delivered} of ${sent.length} notifications delivered. Email may be unavailable.`, 'error');
      else ws.toast(`${delivered} customer(s) notified`);
    }),

    addTourGuide: (g: Partial<T.TourGuide>) => go('Tour guide added', () => saveGuide(g, null)),
    updateTourGuide: (id: string, p: Partial<T.TourGuide>) => go('Tour guide updated', () => saveGuide(p, find(m.guides, id))),
    approveTourGuide: (id: string, ok: boolean) => go(ok ? 'Guide verified' : 'Guide rejected', () => saveGuide({
      ...(ok ? { status: 'Active' as const } : {}),
      verification: { ...find(state.tourGuides, id).verification, status: ok ? 'Verified' : 'Rejected', identityVerified: ok, credentialVerified: ok, backgroundChecked: ok },
    }, find(m.guides, id))),
    recordGuidePayout: (guideId: string, p: Omit<T.GuidePayoutRecord, 'id'>) => go('Guide payment recorded', () => api.create('payouts', { payeeType: 'guide', payeeId: guideId, scheduleId: p.scheduleId ?? '', description: p.tripTitle, amount: p.amount, date: p.payoutDate || m.now, method: MANUAL_PAYMENTS ? M.METHOD.from(p.method) : '', status: p.status === 'Paid' ? 'paid' : 'pending', notes: p.notes ?? '' })),
    updateGuidePayoutStatus: (_g: string, id: string, s: T.GuidePayoutRecord['status']) => go('Payment updated', () => api.patch('payouts', id, { status: s === 'Paid' ? 'paid' : 'pending' })),
    assignGuideToSchedule: (guideId: string, id: string) => go('Guide assigned', () => setSchedule(ws, find(m.schedules, id, 'Schedule'), { guideId })),

    addTransportation: (v: Partial<T.Transportation>) => go('Vehicle added', () => saveVehicle(v, null)),
    updateTransportation: (id: string, p: Partial<T.Transportation>) => go('Vehicle updated', () => saveVehicle(p, find(m.vehicles, id))),
    assignVehicleToSchedule: (vehicleId: string, id: string) => go('Vehicle assigned', () => setSchedule(ws, find(m.schedules, id, 'Schedule'), { vehicleId })),

    quoteBooking: (p: Partial<T.Booking>) => quote(ws, bookingBody({ ...p, totalAmount: undefined }, null)),
    addBooking: (b: Partial<T.Booking>) => go('Booking created', async () => {
      const v = bookingBody(b, null);
      if (!m.services.has(v.selection)) fail('Choose a homestay or trip package');
      if (!v.name || !v.email) fail('Enter the guest name and email');
      if (b.status) v.status = M.BOOKING.from(b.status);
      const id = (await bookingsRes(ws).save!(v, null)) as string;
      const total = Math.max(0, (num(v.customTotal) || quote(ws, v)) - num(v.discount));
      if (b.paymentStatus === 'Paid' && total > 0) {
        try { await api.create('payments', { bookingId: id, amount: total, date: m.now, method: MANUAL_PAYMENTS ? 'cash' : DEFAULT_METHOD, kind: 'full', reference: '', status: 'paid' }); }
        catch (e) { ws.toast(`Booking saved, but the payment was not recorded: ${errText(e)}`, 'error'); }
      }
    }),
    updateBooking: (id: string, p: Partial<T.Booking>, action = 'Booking Updated', details = '', reprice = false) => go(action, async () => {
      const r = need(m.bookingById.get(id), 'Booking');
      await bookingsRes(ws).save!(bookingBody(p, r, reprice), r);
      await history(id, action, details);
    }),
    updateBookingStatus: (id: string, s: T.Booking['status'], note?: string) => go(`Booking ${s.toLowerCase()}`, async () => {
      await setBooking(id, M.BOOKING.from(s));
      if (s === 'Cancelled') await api.create('cancellations', { bookingId: id, reason: note || 'Cancelled by admin', requestedBy: 'admin', status: 'approved' });
      await history(id, `Booking ${s}`, note || `Status changed to ${s}`);
    }),
    cancelBookingWithDetails: (id: string, p: { requestedBy: 'Customer' | 'Admin'; reason: string; cancellationFee: number; refundAmount: number; refundMethod: T.PaymentTransaction['method'] }) => go('Booking cancelled', async () => {
      if (p.refundAmount > 0) await refund(id, p.refundAmount, p.reason, p.refundMethod);
      await setBooking(id, 'cancelled');
      const body = { bookingId: id, reason: p.reason, requestedBy: p.requestedBy.toLowerCase(), fee: p.cancellationFee, status: 'approved' };
      const open = m.cancellations.find((c) => c.bookingId === id && c.status === 'pending');
      if (open) await api.patch('cancellations', open.id, body); else await api.create('cancellations', body);
      await history(id, 'Booking Cancelled', p.reason);
    }),
    declineCancellation: (id: string) => go('Cancellation request declined', async () => {
      const open = need(m.cancellations.find((c) => c.bookingId === id && c.status === 'pending'), 'Request');
      await api.patch('cancellations', open.id, { status: 'rejected' });
      await history(id, 'Cancellation Declined', String(open.reason ?? ''));
    }),
    submitBookingRefundRequest: (id: string, p: { amount: number; reason: string; method: T.PaymentTransaction['method'] }) => go('Refund requested', () => refund(id, p.amount, p.reason, p.method)),
    updateBookingRefundStatus: (_b: string, id: string, s: T.BookingRefundRequest['status'], adminNote?: string) => go(`Refund ${s.toLowerCase()}`, async () => {
      const r = find(m.refunds, id, 'Refund');
      if (r.source === 'credit') {
        if (s === 'Approved') fail('Mark this refund as processed once it has been issued');
        await updateAdminCreditStatus(id, s === 'Processed' ? 'issued' : 'void');
        return;
      }
      await api.patch('refunds', id, { status: M.REFUND.from(s), ...(adminNote ? { adminNote } : {}) });
    }),
    sendBookingNotification: (id: string, p: { type: T.BookingNotificationEntry['type']; channel: T.BookingNotificationEntry['channel']; subject: string; message: string }) =>
      run(() => send({ bookingId: id, kind: p.type.toLowerCase(), channel: channel(p.channel), subject: p.subject, body: p.message })),

    updatePaymentStatus: (id: string, s: T.PaymentTransaction['status']) => {
      const b = m.bookingById.get(id);
      const rows = m.payments.filter((p) => (p.bookingId === id || p.id === id) && p.source === 'manual');
      if (s === 'Paid') return ask(`Record ${ws.money(b?.balance ?? rows[0]?.amount ?? 0)} as received?`, async () => {
        const pend = pendingPays(id);
        for (const p of pend) await api.patch('payments', p.id, { status: 'paid' });
        const left = round2((b?.balance ?? 0) - pend.reduce((a, p) => a + p.amount, 0));
        if (b && left > 0) await pay(id, left, (MANUAL_PAYMENTS && b.method) || DEFAULT_METHOD);
      }, 'Payment recorded', 'Record payment');
      if (s === 'Refunded') return ask(`Mark the full paid amount as refunded to the customer?${paidByStripe(b) ? ` ${STRIPE_REFUND_NOTE}` : ''}`, async () => {
        const amount = find(state.bookings, id).refundable ?? 0;
        if (amount <= 0) fail('Nothing left to refund, or a refund request is already open');
        const r = await api.create('refunds', { bookingId: id, amount, reason: 'Refunded from finance', method: (MANUAL_PAYMENTS && b?.method) || DEFAULT_METHOD, status: 'approved' });
        await api.patch('refunds', r.id, { status: 'completed' });
      }, 'Refund recorded', 'Mark refunded');
      return ask(`Change this payment to ${s}?`, async () => {
        const target = rows.filter((p) => p.status === 'pending' || p.status === 'paid');
        if (!target.length) fail(b?.paid ? 'Deposits are managed from the booking’s deposit panel' : 'Record a payment first');
        for (const p of target) await api.patch('payments', p.id, { status: s === 'Failed' ? 'failed' : 'pending' });
      }, 'Payment updated', 'Update');
    },
    recordPaymentInstallment: (id: string, p: { amount: number; method: T.PaymentTransaction['method']; bankReference?: string }) => go('Payment recorded', () => pay(id, p.amount, M.METHOD.from(p.method), p.bankReference)),
    verifyBankTransfer: (id: string, ok: boolean, ref?: string) => go(ok ? 'Payment verified' : 'Payment rejected', async () => {
      const pend = pendingPays(id);
      for (const p of pend) await api.patch('payments', p.id, { status: ok ? 'paid' : 'rejected', ...(ref ? { reference: ref } : {}) });
      if (pend.length) return;
      const b = need(m.bookingById.get(id), 'Booking');
      if (b.balance <= 0) fail('This booking has no outstanding balance');
      await pay(id, b.balance, DEFAULT_METHOD, ref, ok ? 'paid' : 'rejected');
    }),
    reconcilePayment: (id: string, actual: number, batch?: string) => go('Reconciliation saved', () => {
      const p = find(state.payments, id, 'Payment');
      return api.put('reconciliations', `rc-${id}`, { paymentKey: id, method: M.METHOD.from(p.method), from: p.transactionDate, to: p.transactionDate, expected: p.paidAmount ?? 0, actual, batch: batch ?? '' });
    }),
    updatePaymentGateway: (_id: string, p: Partial<T.PaymentGatewayConfig>) => go('Payment settings saved', () => settings({ cardPaymentsEnabled: !!p.enabled })),
    addPartnerPayout: (p: Omit<T.PartnerPayout, 'id'>) => go('Payout created', () => {
      const type = M.PAYEE.from(p.category);
      const svc = m.services.get(M.keyOf(p.recipientId));
      const payeeId = type === 'driver' ? m.vehicles.find((v) => v.id === p.recipientId)?.driverId || p.recipientId : svc ? svc.providerId || '' : p.recipientId;
      return api.create('payouts', { payeeType: type, payeeId, payee: p.recipientName, description: p.referenceItem, gross: p.grossAmount, commissionPct: p.commissionPct, amount: p.payoutAmount, method: MANUAL_PAYMENTS ? M.METHOD.from(p.method) : '', date: p.payoutDate || m.now, status: p.status === 'Paid' ? 'paid' : 'pending', processing: p.status === 'Processing', notes: p.notes ?? '' });
    }),
    updatePartnerPayoutStatus: (id: string, s: T.PartnerPayout['status']) => go('Payout updated', () => api.patch('payouts', id, { status: s === 'Paid' ? 'paid' : 'pending', processing: s === 'Processing' })),
    addOperationalExpense: (e: Omit<T.OperationalExpense, 'id'>) => go('Expense added', async () => {
      const id = (await expensesRes(ws).save!({ description: e.title, category: M.EXPENSE.from(e.category), amount: e.amount, date: e.expenseDate || m.now, status: e.status === 'Paid' ? 'paid' : 'pending', notes: e.notes }, null)) as string;
      await api.patch('expenses', id, { categoryLabel: e.category, vendor: e.vendor, method: MANUAL_PAYMENTS ? M.METHOD.from(e.paymentMethod) : '', reference: e.reference ?? '', approved: e.status === 'Approved' });
    }),
    updateExpenseStatus: (id: string, s: T.OperationalExpense['status']) => go('Expense updated', async () => {
      const r = find(m.expenses, id);
      await expensesRes(ws).save!({ ...r, status: s === 'Paid' ? 'paid' : 'pending' }, r);
      await api.patch('expenses', id, { approved: s !== 'Recorded' });
    }),
    addFinancialAdjustment: (a: Omit<T.FinancialAdjustment, 'id' | 'createdAt' | 'approvedBy'>) => go(ws.owner ? 'Adjustment applied' : 'Adjustment sent for owner approval', async () => {
      const key = a.bookingId || a.transactionId || '';
      const b = m.bookingById.get(key) ?? m.bookings.find((x) => x.ref === key);
      if (!b) return fail('Choose the booking this adjustment applies to');
      const sign = a.type === 'Debit' || a.type === 'Write-off' ? -1 : 1;
      await api.create('adjustments', { bookingId: b.id, type: a.type, amount: sign * Math.abs(a.amount), reason: a.reason, date: m.now, status: ws.owner ? 'approved' : 'pending' });
    }),
    decideAdjustment: (id: string, ok: boolean) => go(ok ? 'Adjustment approved' : 'Adjustment rejected', () => api.patch('adjustments', id, { status: ok ? 'approved' : 'rejected' })),

    addReview: (r: Partial<T.Review>) => go('Review added', async () => {
      const type = M.REVIEW_TYPE.from(r.targetType);
      const b = r.bookingId ? m.bookingById.get(r.bookingId) : undefined;
      if (m.settings.requireVerifiedReviews && b?.status !== 'completed') fail('Reviews require a completed booking');
      const svc = type === 'homestay' || type === 'trip';
      await reviewsRes(ws).save!({ type, service: svc ? M.keyOf(r.targetId ?? '') : b?.selection ?? '', guideId: type === 'guide' ? r.targetId : b?.guideId ?? '', vehicleId: type === 'transport' ? r.targetId : b?.vehicleId ?? '', customerName: r.customerName, country: b?.nationality ?? '', rating: r.rating, comment: r.comment, date: m.now, bookingId: b?.id ?? '', status: M.REVIEW.from(r.status) }, null);
    }),
    updateReview: (id: string, p: Partial<T.Review>) => go('Review updated', () => {
      const r = review(id);
      return moderate(r, p.status ? M.REVIEW.from(p.status) : r.status, has(p, 'adminReply') ? { adminReply: p.adminReply ?? '' } : {});
    }),
    deleteReview: (id: string) => ask('Delete this review?', () => reviewsRes(ws).remove!(review(id)), 'Review deleted'),
    replyAsProvider: (id: string, response: string, providerName?: string) => go('Reply saved', () => { const r = review(id); return moderate(r, r.status, { response, respondedAt: now(), providerName: providerName ?? '' }); }),
    reportReview: (id: string, reportedBy: 'Customer' | 'Provider', reportReason: string) => go('Review reported', () => moderate(review(id), 'reported', { reportedBy, reportReason, reportedAt: now() })),
    verifyReviewBooking: (id: string, bookingId?: string) => go('Booking linked', () => {
      const r = review(id);
      const b = bookingId ? m.bookingById.get(bookingId) : m.bookings.find((x) => x.status === 'completed' && x.name.toLowerCase() === String(r.customerName).toLowerCase() && (!r.service || x.selection === r.service));
      if (!b || b.status !== 'completed') return fail('No completed booking matches this review');
      return moderate(r, r.status, { bookingId: b.id });
    }),

    addPromotion: (p: Partial<T.Promotion>) => go('Promotion created', () => promosRes(ws).save!(promoBody(p, null), null)),
    updatePromotion: (id: string, p: Partial<T.Promotion>) => go('Promotion updated', () => { const r = find(promosRes(ws).rows, id); return promosRes(ws).save!(promoBody(p, r), r); }),
    deletePromotion: (id: string) => ask('Delete this promotion?', () => promosRes(ws).remove!(find(m.promos, id)), 'Promotion deleted'),
    checkCoupon: async (i: T.CouponValidationInput & { email?: string; endDate?: string; guests?: number }): Promise<T.CouponValidationResult> => {
      const email = i.email || state.customers.find((c) => c.id === i.customerId)?.email || '';
      const selection = M.keyOf(i.serviceId || i.tripPackageId || i.homestayId || '');
      const checkIn = i.checkoutDate || m.now;
      const checkOut = i.endDate && i.endDate > checkIn ? i.endDate : addDays(checkIn, 1);
      try {
        const r = await call('/coupon-check', 'POST', { code: i.code.trim(), email, selection, checkIn, checkOut, guests: i.guests || 1, ...(i.bookingAmount > 0 ? { amount: i.bookingAmount } : {}) });
        const base = i.bookingAmount || r.amount;
        return { valid: true, discountAmount: r.discount, finalAmount: Math.max(0, round2(base - r.discount)), promotion: state.promotions.find((p) => p.code === r.code) };
      } catch (e) {
        return { valid: false, reason: errText(e), discountAmount: 0, finalAmount: i.bookingAmount };
      }
    },

    addSupportTicket: (t: Partial<T.SupportTicket>) => go('Ticket created', async () => {
      const saved = await createAdminSupportTicket(ticketBody({ subject: t.subject, guestName: t.customerName, guestEmail: t.customerEmail, bookingId: t.bookingId, category: M.T_CAT.from(t.category), priority: M.T_PRI.from(t.priority), status: M.T_STATUS.from(t.status), body: t.messages?.[0]?.body || t.lastMessage }));
      if (t.assignedAgent) await api.patch('tickets', saved.id, { assignee: t.assignedAgent });
    }),
    updateSupportTicket: (id: string, p: Partial<T.SupportTicket>) => go('Ticket updated', async () => {
      const r = ticket(id);
      const v: Doc = { ...r };
      if (p.status) v.status = M.T_STATUS.from(p.status);
      if (p.priority) v.priority = M.T_PRI.from(p.priority);
      if (p.category) v.category = M.T_CAT.from(p.category);
      if (has(p, 'status', 'priority', 'category')) await updateAdminSupportTicket(id, ticketBody(v));
      if (p.assignedAgent !== undefined) await api.patch('tickets', id, { assignee: p.assignedAgent });
    }),
    replySupportTicket: (id: string, body: string, tpl?: string, next?: T.SupportTicketStatus) => run(async () => {
      const r = ticket(id);
      if (!r.guestEmail) fail('This ticket has no customer email');
      const msg = await send({ ticketId: id, bookingId: m.bookingById.has(r.bookingId) ? r.bookingId : undefined, email: r.guestEmail, subject: `Re: ${r.subject}`.slice(0, 200), body, kind: 'support' });
      if (tpl) await api.patch('tickets', id, { templatesUsed: { ...r.templatesUsed, [msg.id]: tpl } });
      if (next) await updateAdminSupportTicket(id, ticketBody({ ...r, status: M.T_STATUS.from(next) }));
    }),
    addTicketInternalNote: (id: string, text: string) => go('Note added', () => api.patch('tickets', id, { internalNotes: [{ id: uid('n'), text, by: me, role: M.ROLE.to(m.s.me.role), at: now() }, ...list(m.ext('tickets', id).internalNotes)] })),
    addTicketAttachment: (id: string, a: Omit<T.SupportAttachment, 'id' | 'uploadedBy' | 'uploadedAt'>) => go('Attachment added', () => {
      const fid = M.privateId(a.url);
      const file = fid ? uploaded.get(fid) ?? { id: fid } : { id: uid('l'), link: media([a.url])[0], noFile: true };
      return api.patch('tickets', id, { documents: [...list(m.ext('tickets', id).documents), { ...file, name: a.name, fileType: a.fileType, by: me, uploadedAt: now() }] });
    }),
    removeTicketAttachment: (id: string, aid: string) => go('Attachment removed', () => api.patch('tickets', id, { documents: list<Doc>(m.ext('tickets', id).documents).filter((d) => d.id !== aid) })),
    escalateSupportTicket: (id: string, to: string, reason: string) => go('Ticket escalated', async () => {
      await api.patch('tickets', id, { escalated: true, escalatedTo: to, escalationReason: reason, escalatedAt: now(), assignee: to });
      await updateAdminSupportTicket(id, ticketBody({ ...ticket(id), priority: 'urgent' }));
    }),
    resolveTicketEscalation: (id: string) => go('Escalation cleared', () => api.patch('tickets', id, { escalated: false })),
    addResponseTemplate: templates.add, updateResponseTemplate: templates.update, deleteResponseTemplate: templates.remove,
    addSupportFaq: faqs.add, updateSupportFaq: faqs.update, deleteSupportFaq: faqs.remove,

    addAdminUser: (u: Partial<T.AdminUserAccount>) => go('Admin added', async () => {
      const a = await createAdminUser({ email: u.email ?? '', password: u.password ?? '', role: M.ROLE.from(u.role) });
      await profile(a.id, u);
    }),
    updateAdminUser: (id: string, u: Partial<T.AdminUserAccount>) => go('Admin updated', async () => {
      const a = need(m.s.admins.find((x) => x.id === id), 'Admin');
      const role = u.role ? M.ROLE.from(u.role) : a.role;
      if (role !== a.role || u.password) await call(`/admins/${id}`, 'PATCH', { role, password: u.password || '' });
      if (has(u, 'fullName', 'department')) await profile(id, u);
    }),
    deleteAdminUser: (id: string) => ask('Remove this admin account?', () => call(`/admins/${id}`, 'DELETE'), 'Admin removed', 'Remove'),
    addWebsiteBanner: banners.add, updateWebsiteBanner: banners.update, deleteWebsiteBanner: banners.remove,
    addWebsitePage: pages.add, updateWebsitePage: pages.update, deleteWebsitePage: pages.remove,
    addDestination: (d: Partial<T.DestinationItem>) => dests.add(d), updateDestination: dests.update, deleteDestination: dests.remove,
    addCatalogCategory: cats.add, updateCatalogCategory: cats.update, deleteCatalogCategory: cats.remove,
    updateEmailTemplate: (id: string, p: Partial<T.SystemEmailTemplate>) => go('Email template saved', () => {
      const t = find(state.emailTemplates, id);
      return settings({ emailTemplates: { ...m.settings.emailTemplates, [id]: { subject: p.subject ?? t.subject, body: p.body ?? t.body, updatedAt: now() } } });
    }),
    deleteEmailTemplate: (id: string) => go('Template reset to default', () => settings({ emailTemplates: Object.fromEntries(Object.entries(m.settings.emailTemplates ?? {}).filter(([k]) => k !== id)) })),
    createBackupSnapshot: () => go('Backup downloaded', async () => download(`anviet-backup-${m.now}.json`, new Blob([JSON.stringify(await call('/backup'))], { type: 'application/json' }))),
    restoreBackupState: (data: unknown) => ask('Replace all workspace records and settings with this backup?', () => call('/restore', 'POST', data), 'Backup restored', 'Restore'),
    runAutomation: () => run(async () => { const r = await call('/automation/run', 'POST'); ws.toast(`${r.reminders} reminders and ${r.reports} reports sent`); }),
  };
}
