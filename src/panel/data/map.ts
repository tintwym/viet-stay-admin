import { notices } from '@/components/ws/dashboard';
import { DEFAULTS } from '@/components/ws/settings-form';
import { DEFAULT_METHOD, MANUAL_PAYMENTS } from '@/lib/payment-methods';
import { day, fmtMoney, label, list, num, rates, round2, sum, type Doc, type Rec } from '@/lib/ws/core';
import type { Model } from '@/lib/ws/model';
import type * as T from '../types/admin';
import type { AdminStoreState } from './seedData';

export const MODULE_OF: Record<T.NavSectionId, string> = {
  dashboard: 'dashboard', customers: 'customers', homestays: 'homestays', rooms: 'rooms', 'trip-packages': 'packages',
  'trip-schedules': 'schedules', 'tour-guides': 'guides', transportation: 'transport', bookings: 'bookings',
  payments: 'finance', reviews: 'reviews', promotions: 'promotions', support: 'support', reports: 'reports',
  settings: 'settings', plans: 'plans', documents: 'documents',
};
export const sectionOf = (mod: string): T.NavSectionId =>
  ((Object.keys(MODULE_OF) as T.NavSectionId[]).find((k) => MODULE_OF[k] === mod) ?? 'dashboard');

type Pairs<V extends string> = [string, V][];
export function dict<V extends string>(pairs: Pairs<V>, fallback: V, fallbackKey = pairs[0][0]) {
  const fwd = new Map(pairs);
  const back = new Map(pairs.map(([k, v]) => [v as string, k]));
  return { to: (k: unknown) => fwd.get(String(k ?? '')) ?? fallback, from: (v: unknown) => back.get(String(v ?? '')) ?? fallbackKey };
}

export const ROLE = dict<T.AdminRole>([['owner', 'Super Admin'], ['ops', 'Operations Manager'], ['finance', 'Finance Officer'], ['support', 'Support Lead'], ['viewer', 'Viewer']], 'Viewer');
export const TIER = dict<T.Customer['tier']>([['standard', 'Standard'], ['vip', 'VIP'], ['corporate', 'Corporate'], ['partner', 'Partner']], 'Standard');
export const CUST_STATUS = dict<T.Customer['status']>([['active', 'Active'], ['suspended', 'Suspended'], ['inactive', 'Deactivated']], 'Active');
export const APPROVAL = dict<T.Homestay['approvalStatus']>([['approved', 'Approved'], ['pending', 'Pending Approval'], ['changes_requested', 'Changes Requested'], ['rejected', 'Rejected']], 'Approved');
export const PROP_STATUS = dict<NonNullable<T.Homestay['propertyStatus']>>([['active', 'Active'], ['inactive', 'Inactive'], ['pending', 'Pending'], ['suspended', 'Suspended']], 'Active');
export const PKG_STATUS = dict<NonNullable<T.TripPackage['packageStatus']>>([['published', 'Published'], ['draft', 'Draft'], ['inactive', 'Inactive'], ['suspended', 'Suspended']], 'Published');
export const SCHED = dict<T.TripSchedule['status']>([['scheduled', 'Scheduled'], ['full', 'Full'], ['ongoing', 'Ongoing'], ['completed', 'Completed'], ['cancelled', 'Cancelled']], 'Scheduled');
export const GUIDE = dict<T.TourGuide['status']>([['active', 'Active'], ['inactive', 'Inactive'], ['suspended', 'Suspended']], 'Active');
export const VERIFY = dict<T.GuideVerification['status']>([['pending', 'Pending'], ['verified', 'Verified'], ['rejected', 'Rejected']], 'Pending');
export const VEHICLE = dict<T.Transportation['status']>([['available', 'Available'], ['assigned', 'Assigned'], ['maintenance', 'Under Maintenance'], ['inactive', 'Inactive']], 'Available');
export const TRANSFER = dict<T.VehicleTransferRecord['status']>([['scheduled', 'Scheduled'], ['in_progress', 'In Progress'], ['completed', 'Completed'], ['cancelled', 'Cancelled']], 'Scheduled');
export const BOOKING = dict<T.Booking['status']>([['pending', 'Pending'], ['confirmed', 'Confirmed'], ['completed', 'Completed'], ['cancelled', 'Cancelled']], 'Pending');
export const PAY = dict<T.Booking['paymentStatus']>([['unpaid', 'Pending'], ['paid', 'Paid'], ['partial', 'Partial'], ['refunded', 'Refunded']], 'Pending');
export const METHOD = dict<T.PaymentTransaction['method']>([['bank', 'Bank Transfer'], ['card', MANUAL_PAYMENTS ? 'Credit Card' : 'Stripe'], ['debit', 'Debit Card'], ['mmqr', 'MMQR'], ['ewallet', 'E-wallet'], ['cash', 'Cash'], ['other', 'Other']], 'Other', DEFAULT_METHOD);
/** Payouts and expenses carry no method while Stripe is the only option. */
const outMethod = (k: unknown) => (MANUAL_PAYMENTS ? METHOD.to(k || DEFAULT_METHOD) : ('—' as T.PaymentTransaction['method']));
export const REFUND = dict<T.BookingRefundRequest['status']>([['pending', 'Pending'], ['approved', 'Approved'], ['completed', 'Processed'], ['rejected', 'Rejected']], 'Pending');
export const PAYEE = dict<T.PartnerPayout['category']>([['host', 'Host'], ['operator', 'Tour Operator'], ['driver', 'Driver']], 'Host');
export const EXPENSE = dict<T.OperationalExpense['category']>([['ops', 'Office & Admin'], ['marketing', 'Marketing'], ['transport', 'Vehicle Fuel & Tolls'], ['property', 'Property Maintenance'], ['guide', 'Guide Fees'], ['other', 'Other']], 'Other', 'other');
export const REVIEW = dict<T.Review['status']>([['pending', 'Pending'], ['published', 'Published'], ['hidden', 'Hidden'], ['reported', 'Reported']], 'Pending');
export const REVIEW_TYPE = dict<T.Review['targetType']>([['homestay', 'Homestay'], ['trip', 'Trip Package'], ['guide', 'Tour Guide'], ['transport', 'Transportation']], 'Trip Package');
export const PROMO = dict<T.PromotionStatus>([['active', 'Active'], ['draft', 'Draft'], ['expired', 'Expired'], ['suspended', 'Suspended']], 'Active');
export const SCOPE = dict<T.PromotionServiceScope>([['all', 'All Services'], ['homestays', 'Homestays'], ['trips', 'Trip Packages'], ['selected', 'Selected Services']], 'All Services');
export const T_CAT = dict<T.SupportTicketCategory>([['general', 'Customer Inquiry'], ['booking', 'Booking Issues'], ['payment', 'Payment Issues'], ['homestay', 'Homestay Complaints'], ['trip', 'Trip Complaints'], ['cancellation', 'Cancellation Assistance']], 'Customer Inquiry');
export const T_PRI = dict<T.SupportTicketPriority>([['normal', 'Medium'], ['low', 'Low'], ['high', 'High'], ['urgent', 'Urgent']], 'Medium');
export const T_STATUS = dict<T.SupportTicketStatus>([['open', 'Open'], ['in_progress', 'In Progress'], ['pending', 'Pending'], ['resolved', 'Resolved'], ['closed', 'Resolved']], 'Open');
export const CAT_SCOPE = dict<T.CatalogCategoryItem['scope']>([['homestay', 'Homestay'], ['room', 'Room'], ['trip', 'Trip Package']], 'Trip Package');
export const REGION = dict<T.Homestay['region']>([['Central', 'Central Heritage'], ['North', 'Northern Highlands'], ['South', 'Southern Coast'], ['Mekong', 'Mekong Delta']], 'Central Heritage');

export const ROOM_TYPES = ['single', 'double', 'twin', 'family', 'dormitory', 'suite', 'deluxe'];
export const EMAIL_TEMPLATES: [string, string][] = [['confirmation', 'Booking confirmation'], ['reminder', 'Upcoming trip reminder'], ['cancellation', 'Cancellation'], ['payment', 'Payment reminder'], ['schedule', 'Schedule change']];
export const PERM_MODULES: Record<T.AdminPermissionKey, string[]> = {
  write: ['customers', 'rooms', 'schedules', 'transport', 'bookings', 'promotions', 'support'],
  approve: ['homestays', 'packages', 'guides', 'reviews'],
  finance: ['finance'],
  settings: ['settings'],
};

export const itemIdOf = (key: string) => (key.startsWith('homestay:') ? key.slice(9) : key);
export const keyOf = (id: string) => (!id ? '' : /^(tour|package|homestay):/.test(id) ? id : `homestay:${id}`);
export const PRIVATE = 'private:';
export const privateUrl = (id?: string) => (id ? PRIVATE + id : undefined);
export const privateId = (url?: string) => (url?.startsWith(PRIVATE) ? url.slice(PRIVATE.length) : '');

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const opt = (v: unknown) => s(v) || undefined;
const pos = (v: unknown) => (num(v) > 0 ? num(v) : undefined);
const sizeLabel = (n: number) => (!n ? 'Linked file' : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function guessRegion(text: string, lat?: number): T.Homestay['region'] {
  const t = text.toLowerCase();
  if (/mekong|can tho|cần thơ|ben tre/.test(t)) return 'Mekong Delta';
  if (lat) return lat > 19.5 ? 'Northern Highlands' : lat < 12 ? 'Southern Coast' : 'Central Heritage';
  if (/north|hanoi|ha noi|sapa|sa pa|ha long/.test(t)) return 'Northern Highlands';
  if (/south|saigon|ho chi minh|phu quoc/.test(t)) return 'Southern Coast';
  return 'Central Heritage';
}

export const slots = (v: unknown): T.GuideAvailabilitySlot[] =>
  list<Doc>(v).map((u, i) => ({ id: u.id || `slot-${i}`, startDate: s(u.from), endDate: s(u.to || u.from), note: opt(u.reason) }));

export function roomCode(r: Rec) {
  return s(r.roomCode) || `RM-${r.id.slice(-4).toUpperCase()}`;
}

export function adminName(settings: Doc, id: string, email: string) {
  return s(settings.adminProfiles?.[id]?.fullName) || (email ? email.split('@')[0] : 'Admin');
}

export function mapSettings(m: Model, darkMode: boolean): T.SystemSettings {
  const x: Doc = { depositAmount: m.s.depositDefault, ...DEFAULTS, ...m.settings };
  const r = rates(x);
  const cur = list<string>(x.currencies);
  const langs = list<string>(x.languages);
  return {
    companyName: s(x.siteName), logoUrl: opt(x.logo), siteDescription: s(x.siteDescription), hqAddress: s(x.contactAddress),
    supportEmail: s(x.contactEmail), hotline: s(x.contactPhone),
    currency: r[x.currency] ? x.currency : 'USD',
    supportedCurrencies: ([['USD', 'US Dollar', '$'], ['VND', 'Vietnamese Dong', '₫'], ['MMK', 'Myanmar Kyat', 'K']] as const).map(([code, name, symbol]) => ({ code, name, symbol, rateToUsd: r[code], enabled: cur.includes(code) })),
    defaultLanguage: 'en',
    supportedLanguages: ([['en', 'English', 'English'], ['vi', 'Vietnamese', 'Tiếng Việt'], ['my', 'Burmese', 'မြန်မာ']] as const).map(([code, name, nativeName]) => ({ code, name, nativeName, enabled: langs.includes(code), isDefault: code === 'en' })),
    platformCommissionPct: num(x.commissionHost, 15), homestayCommissionPct: num(x.commissionHost, 15), tripCommissionPct: num(x.commissionOperator, 15),
    taxName: s(x.taxName), taxRatePct: num(x.taxRate), taxInclusivePricing: true, taxIdNumber: s(x.taxId), invoiceFooter: s(x.invoiceFooter),
    paymentMethods: MANUAL_PAYMENTS && list<string>(x.paymentMethods).length ? list<string>(x.paymentMethods) : list<string>(DEFAULTS.paymentMethods),
    bookingConfirmationMode: x.autoConfirm ? 'Instant' : 'Manual Admin Approval',
    cancelCutoffDays: num(x.cancelCutoffDays), minLeadDays: num(x.minLeadDays), maxNights: num(x.maxNights),
    requireApproval: !!x.requireApproval, requireVerifiedReviews: !!x.requireVerifiedReviews,
    allowPartialPayments: x.allowPartial !== false, depositAmount: num(x.depositAmount), cardPaymentsEnabled: x.cardPaymentsEnabled !== false,
    bankSettlementAccount: s(x.bankInstructions),
    notifyEmailEnabled: x.notifyGuestEmail !== false, notifyWebsiteEnabled: x.notifyWebsite !== false, notifyOnNewBooking: x.notifyTeamEmail !== false,
    notifyTelegram: x.notifyTelegram !== false, autoReminders: !!x.autoReminders, autoPaymentReminders: !!x.autoPaymentReminders, reminderDays: num(x.reminderDays, 2),
    termsContent: s(x.termsText), privacyContent: s(x.privacyText), cancellationPolicyContent: s(x.cancellationText),
    termsUpdatedAt: opt(x.termsUpdatedAt), privacyUpdatedAt: opt(x.privacyUpdatedAt), cancellationUpdatedAt: opt(x.cancellationUpdatedAt),
    passwordMinLength: num(x.passwordMinLength, 8), maxLoginAttempts: num(x.loginAttempts, 10), adminLoginAttempts: num(x.adminLoginAttempts, 5),
    guestSessionDays: num(x.guestSessionDays, 30), adminSessionHours: num(x.adminSessionHours, 336), mapProvider: s(x.mapProvider) || 'osm',
    sessionPin: '', requirePinOnSensitiveActions: false, auditLoggingEnabled: true,
    maintenanceMode: !!x.maintenanceMode, maintenanceMessage: s(x.maintenanceMessage), darkMode,
  };
}

export function mapState(m: Model, darkMode: boolean, seen: Set<string>): AdminStoreState {
  const settings = mapSettings(m, darkMode);
  const msgs = [...m.messages].reverse();
  const group = (rows: Rec[], key: string) => {
    const out = new Map<string, Rec[]>();
    for (const r of rows) if (r[key]) out.set(r[key], [...(out.get(r[key]) ?? []), r]);
    return out;
  };
  const msgByCust = group(m.messages, 'customerId');
  const msgByBooking = group(m.messages, 'bookingId');
  const msgByTicket = group(msgs, 'ticketId');
  const refundsBy = group(m.refunds, 'bookingId');
  const cancelBy = group(m.cancellations, 'bookingId');
  const payBy = group(m.payments, 'bookingId');
  const auditBy = group(m.s.audit as unknown as Rec[], 'entityId');
  const delivery = (d: string) => (d === 'not_delivered' ? ' (not delivered)' : '');

  const customers: T.Customer[] = m.customers.map((c) => ({
    id: c.id, fullName: s(c.name), email: s(c.email), phone: s(c.phone), nationality: s(c.nationality), address: s(c.address),
    tier: TIER.to(c.group), status: CUST_STATUS.to(c.status), registeredAt: day(c.createdAt),
    totalBookings: c.bookings, totalSpend: round2(c.spent), lastActiveAt: c.lastBooking || day(c.createdAt),
    verification: { email: !!c.emailVerified, phone: !!c.phoneVerified, identity: c.identity === 'verified' },
    notes: list<Doc>(c.internalNotes).map((n, i) => ({ id: n.id || `n${i}`, author: s(n.by), content: s(n.text), createdAt: s(n.at) })),
    messages: (msgByCust.get(c.id) ?? []).map((x) => ({ id: x.id, subject: s(x.subject) + delivery(x.delivery), body: s(x.body), channel: x.delivery === 'website' ? 'In-App Notice' : 'Email', sentAt: s(x.createdAt), sentBy: s(x.sentBy) })),
    security: { accessLocked: !!c.accessLocked, suspiciousFlag: !!c.suspicious, suspiciousNote: opt(c.suspiciousNote), lastPasswordResetAt: opt(c.lastPasswordResetAt) },
  }));
  const custByEmail = new Map(customers.map((c) => [c.email.toLowerCase(), c]));

  const homestays: T.Homestay[] = m.homestays.map((h) => {
    const p = h.providerId ? m.providerById.get(h.providerId) : undefined;
    const hasRooms = m.rooms.some((r) => r.staySlug === h.id);
    const v = h.checks ?? {};
    const verified = h.verification === 'verified';
    return {
      id: h.id, name: h.name, description: h.description, address: s(h.address),
      location: [h.district !== h.city ? h.district : '', h.city].filter(Boolean).join(', '),
      province: s(h.province), city: h.city, district: h.district,
      mapLocation: h.lat || h.lng ? `${h.lat}, ${h.lng}` : '',
      region: h.region ? REGION.to(h.region) : guessRegion(`${h.city} ${h.province ?? ''}`, h.lat),
      ownerType: h.ownerType || (p && p.type !== 'host' ? 'Provider' : 'Homeowner'),
      hostName: s(p?.name || h.contactName), hostEmail: s(h.contactEmail || p?.email), hostPhone: s(h.contactPhone || p?.phone),
      totalRooms: hasRooms ? h.totalRooms : num(h.bedrooms, 1),
      basePricePerNight: h.price, rating: h.rating || num(h.core.rating),
      approvalStatus: APPROVAL.to(h.approval), propertyStatus: PROP_STATUS.to(h.status), approvalNote: opt(h.approvalNote),
      featured: !!h.featured, facilities: h.facilities, images: h.images, imageUrl: opt(h.image),
      verification: { ownershipDoc: v.ownershipDoc ?? verified, identityVerified: v.identityVerified ?? verified, safetyCompliance: v.safetyCompliance ?? verified, notes: s(v.notes) },
      houseRules: { checkInTime: s(h.checkInTime), checkOutTime: s(h.checkOutTime), smokingAllowed: !!h.smokingAllowed, petsAllowed: !!h.petsAllowed, additionalRules: s(h.houseRules) },
      createdAt: day(h.createdAt),
    };
  });

  const rooms: T.Room[] = m.rooms.map((r) => {
    const used = m.bookings.filter((b) => b.roomId === r.id && b.status === 'confirmed' && b.checkIn <= m.now && b.checkOut > m.now).length;
    const blocked = list<Doc>(r.unavailable).some((u) => u.from && u.from <= m.now && (u.to || u.from) >= m.now);
    const held = num(r.heldUnits);
    const usable = r.status === 'active' && !blocked;
    const free = usable ? Math.max(0, r.inventoryCount - used - held) : 0;
    const status: T.Room['status'] = r.status === 'maintenance' ? 'Maintenance' : r.status === 'unavailable' || blocked ? 'Unavailable' : usable && free === 0 && (used > 0 || r.occupied) ? 'Occupied' : 'Available';
    return {
      id: r.id, homestayId: r.staySlug, homestayName: r.property, roomCode: roomCode(r), roomType: r.name, roomCategory: r.category,
      capacity: r.capacityAdults + (r.capacityChildren || 0), maxAdults: r.capacityAdults, maxChildren: r.capacityChildren || 0,
      bedType: s(r.bedType), bathroomType: r.bathroomType || (r.bathroom === 'shared' ? 'Shared Bathroom' : 'Private Ensuite'),
      pricePerNight: r.price, seasonalPrice: pos(r.seasonalPrice),
      specialPricing: { weekendPrice: pos(r.weekendPrice), holidayPrice: pos(r.holidayPrice), peakSeasonPrice: pos(r.peakPrice) },
      totalUnits: r.inventoryCount, availableUnits: free,
      unavailableDates: slots(r.unavailable).map((u) => ({ id: u.id, startDate: u.startDate, endDate: u.endDate, reason: u.note })),
      amenities: r.facilities ?? [], images: r.images, imageUrl: opt(r.image), status, roomStatus: r.status === 'inactive' ? 'Inactive' : 'Active',
    };
  });
  const roomById = new Map(rooms.map((r) => [r.id, r]));

  const tripPackages: T.TripPackage[] = m.trips.map((t) => {
    const st = PKG_STATUS.to(t.status);
    const extra = list<Doc>(t.itineraryExtra);
    return {
      id: t.id, title: t.name, description: t.description, highlights: list(t.highlights), destination: t.destination, locations: list(t.locations),
      durationDays: t.days, durationNights: t.nights, pricePerGuest: t.price,
      pricing: { adultPrice: t.price, childPrice: num(t.childPrice), groupPrice: num(t.groupPrice), minGroupForDiscount: pos(t.groupSize) },
      minParticipants: num(t.minParticipants, 1) || 1, maxGroupSize: num(t.maxParticipants),
      category: t.category === 'Food' ? 'Food & Culinary' : t.category,
      inclusions: list(t.inclusions), exclusions: list(t.exclusions),
      itinerary: list<Doc>(t.itinerary).map((d, i) => ({ day: i + 1, title: s(d.title), activities: s(d.detail), meals: opt(extra[i]?.meals), accommodation: opt(extra[i]?.accommodation) })),
      meetingPoint: s(t.meetingPoint), departureLocation: s(t.departureLocation), cancellationPolicy: s(t.cancellationPolicy),
      approvalStatus: t.approval === 'pending' || t.approval === 'changes_requested' ? 'Pending Approval' : t.approval === 'rejected' ? 'Rejected' : st === 'Published' ? 'Active' : st === 'Draft' ? 'Draft' : 'Archived',
      packageStatus: st, approvalNote: opt(t.approvalNote), featured: !!t.featured, rating: t.rating || 0,
      images: t.images, videos: list(t.videos), imageUrl: opt(t.image), createdAt: day(t.createdAt),
    };
  });

  const tripSchedules: T.TripSchedule[] = m.schedules.map((x) => ({
    id: x.id, packageId: x.service, packageTitle: x.name, departureDate: x.departureDate, returnDate: x.returnDate,
    departureTime: s(x.departureTime), returnTime: s(x.returnTime), guideId: s(x.guideId), guideName: x.guide || 'Unassigned',
    transportId: s(x.vehicleId), transportName: x.vehicle || 'Unassigned', totalSeats: x.capacity, bookedSeats: x.booked,
    notes: s(x.notes), notificationsLog: list(x.notificationsLog), status: SCHED.to(x.status), bookingIds: x.bookingIds,
  }));
  const schedById = new Map(m.schedules.map((x) => [x.id, x]));
  const schedOfBooking = new Map<string, Rec>();
  for (const x of m.schedules) for (const b of x.bookingIds) schedOfBooking.set(b, x);

  const livePayouts = m.payouts.filter((p) => p.status !== 'cancelled');
  const tourGuides: T.TourGuide[] = m.guides.map((g) => {
    const v = g.checks ?? {};
    const ok = g.verification === 'verified';
    return {
      id: g.id, fullName: g.name, email: s(g.email), phone: s(g.phone), address: s(g.address), profilePhoto: opt(g.photo),
      languages: g.languages ?? [], specializations: g.specializations, regionSpecialty: s(g.regionSpecialty),
      yearsExperience: num(g.experienceYears), licenseNumber: s(g.licenseNumber), licenseType: g.licenseType || 'International Guide Card', licenseExpiry: s(g.licenseExpiry),
      credentials: list<Doc>(g.documents).map((d) => ({ id: d.id, title: s(d.title || d.name), docNumber: s(d.docNumber), issuer: s(d.issuer), expiryDate: s(d.expiryDate), fileUrl: d.noFile ? undefined : privateUrl(d.id), verified: !!d.verified })),
      verification: { status: VERIFY.to(g.verification), identityVerified: v.identityVerified ?? ok, credentialVerified: v.credentialVerified ?? ok, backgroundChecked: v.backgroundChecked ?? ok, idDocumentNumber: opt(g.idNumber), verifiedBy: opt(v.verifiedBy), verifiedAt: opt(v.verifiedAt), note: opt(v.note) },
      availableDates: slots(g.available), feePerTrip: num(g.fee),
      payouts: livePayouts.filter((p) => p.payeeType === 'guide' && p.payeeId === g.id).map((p) => ({ id: p.id, scheduleId: opt(p.scheduleId), tripTitle: s(p.description) || schedById.get(p.scheduleId)?.name || 'Guide payment', amount: p.amount, payoutDate: p.date, method: outMethod(p.method), status: p.status === 'paid' ? 'Paid' : 'Pending', notes: opt(p.notes) })),
      rating: g.rating, completedTripsCount: g.completed, assignedTripsCount: g.assigned, status: GUIDE.to(g.status), joinedAt: day(g.createdAt),
    };
  });

  const transportation: T.Transportation[] = m.vehicles.map((v) => {
    const d = m.drivers.find((x) => x.id === v.driverId);
    return {
      id: v.id, vehicleName: v.label, model: s(v.model), year: pos(v.year), plateNumber: s(v.plateNumber), type: v.vehicleType, capacity: v.capacity,
      images: list(v.images), imageUrl: opt(v.image), driverName: s(v.driverName), driverPhone: s(v.driverPhone),
      driverLicenseNumber: s(v.driverLicenseNumber || d?.licenseNumber), baseRegion: s(v.baseRegion), availableDates: slots(v.available),
      transfers: m.transfers.filter((t) => t.vehicleId === v.id).map((t) => ({ id: t.id, transferType: (['airport', 'hotel', 'station'].includes(t.kind) ? label(t.kind) : 'Hotel') as any, guestName: s(t.customer), pickupLocation: s(t.from), dropoffLocation: s(t.to), transferDate: s(t.date), transferTime: s(t.time), passengers: num(t.passengers, 1), price: num(t.price), status: TRANSFER.to(t.status) })),
      pricing: { airportTransferPrice: num(v.price), hotelTransferPrice: num(v.hotelPrice), stationTransferPrice: num(v.stationPrice), dailyRentalPrice: num(v.rentalPrice), perKmRate: num(v.perKmRate) },
      maintenanceRecords: list<Doc>(v.maintenance).map((x, i) => ({ id: x.id || `m${i}`, serviceDate: s(x.date), serviceType: s(x.work), workshop: s(x.workshop), cost: num(x.cost), nextServiceDate: opt(x.next), notes: opt(x.notes), status: x.status || 'Completed' })),
      insuranceProvider: s(v.insurer), insurancePolicyNumber: s(v.insurancePolicy), insuranceExpiry: s(v.insuranceExpiry),
      documents: list<Doc>(v.documents).map((x) => ({ id: x.id, title: s(x.title || x.name), docNumber: s(x.docNumber), provider: opt(x.provider), expiryDate: s(x.expiryDate), fileUrl: x.noFile ? undefined : privateUrl(x.id), verified: !!x.verified })),
      status: VEHICLE.to(v.status),
    };
  });
  const guideName = new Map(m.guides.map((g) => [g.id, g.name]));
  const vehName = new Map(m.vehicles.map((v) => [v.id, v.label]));
  const invBy = group(m.invoices.filter((i) => i.status !== 'void'), 'bookingId');

  const bookings: T.Booking[] = m.bookings.map((b) => {
    const svc = m.services.get(b.selection);
    const isStay = b.selection.startsWith('homestay:');
    const isPkg = b.selection.startsWith('package:');
    const stayKey = isStay ? b.selection : isPkg ? list<string>(svc?.items).find((i) => i.startsWith('homestay:')) ?? '' : '';
    const stay = stayKey ? m.services.get(stayKey) : undefined;
    const room = roomById.get(b.roomId);
    const sched = schedOfBooking.get(b.id);
    const c = cancelBy.get(b.id)?.[0];
    const refunds = refundsBy.get(b.id) ?? [];
    const claimed = sum(refunds.filter((r) => r.status !== 'rejected'), (r) => r.amount);
    const history: T.BookingHistoryEntry[] = [
      ...list<T.BookingHistoryEntry>(b.history),
      ...(auditBy.get(b.id) ?? []).filter((a) => !String(a.action).startsWith('bookings.')).map((a) => ({ id: a.id, action: label(String(a.action).replace('.', ' ')), details: s(a.detail), actor: s(a.adminEmail), timestamp: a.createdAt })),
      { id: `c-${b.id}`, action: 'Booking Created', details: `${b.service} · ${b.guests} guest(s)`, actor: b.name, timestamp: b.createdAt },
    ].sort((x, y) => String(y.timestamp).localeCompare(String(x.timestamp)));
    return {
      id: b.id, invoiceNumber: invBy.get(b.id)?.[0]?.number || `INV-${b.ref}`, customerId: b.customerId, customerName: b.name,
      serviceType: isPkg ? 'Combined' : b.type === 'homestay' ? 'Homestay' : 'Trip Package',
      itemId: itemIdOf(b.selection), itemName: b.service, startDate: b.checkIn, endDate: b.checkOut, guests: b.guests,
      totalAmount: b.total, paidAmount: b.paid, refundable: Math.max(0, round2(b.paid - claimed)),
      paymentStatus: PAY.to(b.paymentStatus), status: BOOKING.to(b.status), createdAt: b.date, notes: opt(b.message),
      guestInfo: {
        leadGuestName: b.name, leadGuestEmail: b.email, leadGuestPhone: b.phone, nationality: b.nationality,
        participants: list<Doc>(b.participants).map((p, i) => ({ id: p.id || `p${i}`, fullName: s(p.name), ageGroup: p.type === 'child' ? 'Child' : 'Adult', idNumber: opt(p.idNumber), specialRequest: opt(p.note) })),
      },
      assignments: {
        homestayId: stay?.id, homestayName: stay?.name, roomId: opt(b.roomId), roomCode: room?.roomCode, roomName: room?.roomType,
        tripPackageId: isStay ? undefined : opt(b.selection), tripPackageTitle: isStay ? undefined : svc?.name, scheduleId: sched?.id,
        guideId: opt(b.guideId), guideName: guideName.get(b.guideId), transportId: opt(b.vehicleId), transportName: vehName.get(b.vehicleId),
      },
      cancellation: c ? { requestedBy: c.requestedBy && c.requestedBy !== 'admin' ? 'Customer' : 'Admin', reason: s(c.reason), cancelledAt: s(c.createdAt), cancelledBy: s(c.createdBy), cancellationFee: num(c.fee), status: c.status === 'pending' ? 'Pending Request' : c.status === 'rejected' ? 'Rejected' : 'Cancelled' }
        : b.status === 'cancelled' ? { requestedBy: 'Customer', reason: 'Cancelled', cancelledAt: b.updatedAt, cancelledBy: '', cancellationFee: 0, status: 'Cancelled' } : undefined,
      refundRequests: refunds.map((r) => ({ id: r.id, amount: r.amount, reason: s(r.reason), method: METHOD.to(r.method || b.refundMethods?.[r.id] || b.method || DEFAULT_METHOD), requestedBy: s(r.createdBy) || 'System', requestedAt: s(r.createdAt || r.date), status: REFUND.to(r.status), processedAt: opt(r.refundedOn), processedBy: r.status === 'pending' ? undefined : opt(r.updatedBy), adminNote: opt(r.adminNote) })),
      notificationsLog: (msgByBooking.get(b.id) ?? []).map((x) => ({ id: x.id, type: (['confirmation', 'reminder', 'cancellation'].includes(x.kind) ? label(x.kind) : 'Modification') as any, channel: x.delivery === 'website' ? 'In-App Notice' : 'Email', recipient: s(x.email), subject: s(x.subject) + delivery(x.delivery), message: s(x.body), sentAt: s(x.createdAt), sentBy: s(x.sentBy) })),
      history, couponCode: opt(b.coupon), discountAmount: pos(b.discount),
    };
  });

  const recon = new Map(m.recs('reconciliations').filter((r) => r.paymentKey).map((r) => [r.paymentKey, r]));
  const payments: T.PaymentTransaction[] = [];
  const withRecon = (p: T.PaymentTransaction): T.PaymentTransaction => {
    const r = recon.get(p.id);
    if (!r) return { ...p, reconciliationStatus: 'Pending' };
    return { ...p, gatewayReportedAmount: num(r.actual), reconciliationStatus: Math.abs(num(r.actual) - (p.paidAmount ?? 0)) < 0.5 ? 'Matched' : 'Discrepancy', reconciledAt: s(r.updatedAt), settlementBatchRef: opt(r.batch) };
  };
  for (const b of m.bookings) {
    const rows = payBy.get(b.id) ?? [];
    if (!rows.length && !b.paid && (b.status === 'cancelled' || b.total <= 0)) continue;
    const last = rows[0];
    const pending = rows.find((r) => r.status === 'pending');
    const failed = !pending && !b.paid && rows.length > 0;
    const status: T.PaymentTransaction['status'] = b.paymentStatus === 'refunded' ? 'Refunded' : b.paymentStatus === 'paid' ? 'Paid' : b.paymentStatus === 'partial' ? 'Partial' : failed ? 'Failed' : 'Pending';
    const gross = status === 'Paid' ? b.paid : Math.max(b.total, b.paid);
    const fee = round2((gross * b.commissionRate) / 100);
    const verified = rows.find((r) => r.verifiedBy);
    const shown = pending ?? last;
    payments.push(withRecon({
      id: b.id, bookingId: b.id, customerName: b.name, method: METHOD.to(shown?.method || b.method || DEFAULT_METHOD),
      gatewayName: shown?.source === 'deposit' ? (shown.method === 'card' ? 'Stripe' : MANUAL_PAYMENTS ? 'MMQR' : 'Recorded manually') : pending ? 'Awaiting verification' : last ? 'Recorded manually' : 'No payment yet',
      paymentType: status === 'Partial' ? 'Deposit' : 'Full', grossAmount: gross, paidAmount: b.paid, remainingBalance: b.balance,
      platformFee: fee, netAmount: round2(gross - fee), status, transactionDate: last?.date || b.date,
      bankReference: opt(shown?.reference), verifiedBy: opt(verified?.verifiedBy), verifiedAt: verified ? s(verified.updatedAt) : undefined,
    }));
  }
  for (const p of m.payments.filter((x) => !m.bookingById.has(x.bookingId))) {
    const paid = p.status === 'paid' ? p.amount : 0;
    payments.push(withRecon({ id: p.id, bookingId: s(p.bookingId) || '—', customerName: p.customer || '—', method: METHOD.to(p.method), gatewayName: 'Recorded manually', paymentType: 'Full', grossAmount: p.amount, paidAmount: paid, remainingBalance: p.amount - paid, platformFee: 0, netAmount: p.amount, status: paid ? 'Paid' : p.status === 'pending' ? 'Pending' : 'Failed', transactionDate: p.date, bankReference: opt(p.reference), verifiedBy: opt(p.verifiedBy) }));
  }
  payments.sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

  const partnerPayouts: T.PartnerPayout[] = livePayouts.filter((p) => p.payeeType !== 'guide').map((p) => ({
    id: p.id, category: PAYEE.to(p.payeeType), recipientId: s(p.payeeId), recipientName: s(p.payee), referenceItem: s(p.description || p.reference),
    grossAmount: num(p.gross) || p.amount, commissionPct: num(p.commissionPct), payoutAmount: p.amount, method: outMethod(p.method),
    payoutDate: p.date, status: p.status === 'paid' ? 'Paid' : p.processing ? 'Processing' : 'Scheduled', notes: opt(p.notes),
  }));
  const expenses: T.OperationalExpense[] = m.expenses.filter((e) => e.status !== 'void').map((e) => ({
    id: e.id, title: e.description, category: e.categoryLabel || EXPENSE.to(e.category), vendor: s(e.vendor), amount: e.amount, expenseDate: e.date,
    paymentMethod: outMethod(e.method), reference: opt(e.reference), status: e.status === 'paid' ? 'Paid' : e.approved ? 'Approved' : 'Recorded', notes: opt(e.notes),
  }));
  const financialAdjustments: T.FinancialAdjustment[] = m.adjustments.filter((a) => a.status !== 'rejected').map((a) => ({
    id: a.id, transactionId: opt(a.bookingId), bookingId: opt(a.bookingId), type: a.type || (a.amount < 0 ? 'Debit' : 'Credit'), amount: Math.abs(a.amount), reason: s(a.reason),
    approvedBy: a.status === 'approved' ? s(a.approvedBy) || 'Owner' : 'Awaiting owner approval', createdAt: s(a.createdAt || a.date), status: a.status,
  }));

  const reviews: T.Review[] = m.reviews.map((r) => {
    const b = m.bookingById.get(r.bookingId);
    return {
      id: r.id, customerId: b?.customerId || undefined, customerName: s(r.customerName), targetType: REVIEW_TYPE.to(r.type),
      targetId: r.type === 'guide' ? opt(r.guideId) : r.type === 'transport' ? opt(r.vehicleId) : opt(itemIdOf(s(r.service))),
      targetName: r.target || r.serviceName, bookingId: opt(r.bookingId), verifiedBooking: !!r.verified, rating: r.rating, comment: s(r.comment),
      providerName: opt(r.providerName || r.provider), providerReply: opt(r.response), providerRepliedAt: opt(r.respondedAt), adminReply: opt(r.adminReply),
      reportedBy: r.reportedBy || undefined, reportReason: opt(r.reportReason), reportedAt: opt(r.reportedAt),
      status: r.sample ? 'Published' : REVIEW.to(r.status), createdAt: s(r.date), sample: !!r.sample,
    };
  });

  const promotions: T.Promotion[] = m.promos.map((p) => {
    const tiers = s(p.eligibility).split(',').filter((t) => t && t !== 'all');
    return {
      id: p.id, code: p.code, title: p.name, description: opt(p.description), discountType: p.type === 'percent' ? 'Percentage' : 'Fixed Amount',
      discountValue: p.type === 'percent' ? num(p.percent) : p.amount, minBookingAmount: num(p.minBooking), maxDiscountAmount: pos(p.maxDiscount),
      usedCount: p.used, maxUses: p.maxRedemptions, serviceScope: SCOPE.to(p.scope), selectedServiceIds: list<string>(p.services).map(itemIdOf),
      customerEligibility: tiers.length ? 'Selected Groups' : 'All Customers', eligibleTiers: tiers.map((t) => TIER.to(t)),
      firstBookingOnly: !!p.firstBookingOnly, isSeasonal: !!p.season, seasonLabel: s(p.season), startDate: s(p.startDate), expiryDate: s(p.endDate),
      featured: !!p.featured, status: PROMO.to(p.status),
    };
  });

  const supportTickets: T.SupportTicket[] = m.tickets.map((t) => {
    const messages: T.SupportMessage[] = [
      { id: `o-${t.id}`, sender: 'Customer', senderName: s(t.guestName) || 'Guest', body: s(t.body), sentAt: t.createdAt },
      ...(msgByTicket.get(t.id) ?? []).map((x): T.SupportMessage => ({ id: x.id, sender: 'Support Staff', senderName: s(x.sentBy) + delivery(x.delivery), body: s(x.body), sentAt: x.createdAt, templateUsed: opt(t.templatesUsed?.[x.id]) })),
    ];
    const notes = list<Doc>(t.internalNotes).map((n, i) => ({ id: n.id || `n${i}`, author: s(n.by), role: s(n.role) || 'Admin', note: s(n.text), createdAt: s(n.at) }));
    if (t.adminNotes) notes.push({ id: 'legacy', author: 'Admin', role: 'Admin', note: t.adminNotes, createdAt: t.createdAt });
    return {
      id: t.id, customerId: custByEmail.get(s(t.guestEmail).toLowerCase())?.id, customerName: s(t.guestName) || 'Guest', customerEmail: s(t.guestEmail),
      bookingId: opt(t.bookingId), subject: t.subject, category: T_CAT.to(t.category), priority: T_PRI.to(t.priority), assignedAgent: s(t.assignee),
      status: T_STATUS.to(t.status), createdAt: t.createdAt, lastMessage: messages[messages.length - 1].body, messages, internalNotes: notes,
      attachments: list<Doc>(t.documents).map((d) => ({ id: d.id, name: s(d.name), fileType: d.fileType || (s(d.type).startsWith('image/') ? 'Image' : 'Document'), sizeLabel: sizeLabel(num(d.size)), url: d.link || privateUrl(d.id)!, uploadedBy: s(d.by), uploadedAt: s(d.uploadedAt) })),
      escalated: !!t.escalated, escalatedTo: opt(t.escalatedTo), escalationReason: opt(t.escalationReason), escalatedAt: opt(t.escalatedAt),
    };
  });

  const content = m.recs('content');
  const custom = m.settings.emailTemplates ?? {};
  const integ = m.s.integrations;
  const matrix = {} as T.RolePermissionMatrix;
  for (const [role, mods] of Object.entries(m.s.roles)) {
    const e = (k: T.AdminPermissionKey) => PERM_MODULES[k].some((x) => mods[x] === 'edit');
    matrix[ROLE.to(role)] = { write: e('write'), approve: e('approve'), finance: e('finance'), settings: role === 'owner' };
  }

  const activities: T.ActivityEvent[] = [
    ...m.bookings.slice(0, 10).map((b): T.ActivityEvent => ({ id: `b${b.id}`, type: 'booking', title: `New booking · ${b.name}`, detail: b.service, timestamp: b.createdAt, targetSection: 'bookings' })),
    ...m.bookings.filter((b) => b.status === 'cancelled').slice(0, 5).map((b): T.ActivityEvent => ({ id: `x${b.id}`, type: 'cancellation', title: `Cancelled · ${b.name}`, detail: b.service, timestamp: b.updatedAt, targetSection: 'bookings' })),
    ...m.customers.slice(0, 5).map((c): T.ActivityEvent => ({ id: `c${c.id}`, type: 'registration', title: `New customer · ${c.name}`, detail: c.email, timestamp: c.createdAt, targetSection: 'customers' })),
    ...m.received.slice(0, 5).map((p): T.ActivityEvent => ({ id: `p${p.id}`, type: 'payment', title: `Payment received · ${fmtMoney(p.amount, { code: 'USD', rate: 1 })}`, detail: p.customer, timestamp: p.createdAt || p.date, targetSection: 'payments' })),
    ...m.s.audit.filter((a) => String(a.detail ?? '').includes('approval:')).slice(0, 5).map((a): T.ActivityEvent => ({ id: a.id, type: 'approval', title: 'Approval updated', detail: s(a.detail), timestamp: a.createdAt, targetSection: a.entityType === 'trips' ? 'trip-packages' : 'homestays' })),
  ].sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp))).slice(0, 12);

  const sees = (x: string) => !!m.s.permissions[x] && m.s.permissions[x] !== 'none';
  const notifications: T.AdminNotification[] = notices({ m, money: (v) => fmtMoney(v, { code: 'USD', rate: 1 }), sees }).slice(0, 50).map((n) => {
    const a = n.nav.module === 'approvals' ? m.approvals.find((x) => `a${x.id}` === n.id) : undefined;
    return { id: n.id, title: n.title, message: n.text, severity: n.tone === 'red' ? 'warning' : 'info', timestamp: n.at, read: seen.has(n.id), targetSection: sectionOf(a?.module ?? n.nav.module) };
  });

  return {
    customers, homestays, rooms, tripPackages, tripSchedules, tourGuides, transportation, bookings, payments,
    paymentGateways: [
      { id: 'stripe', name: 'Stripe card payments', provider: integ.stripe ? 'Stripe' : 'Stripe (keys not configured on server)', supportedMethods: ['Credit Card', 'Debit Card'], enabled: !!settings.cardPaymentsEnabled, mode: 'Live', merchantId: '', gatewayFeePct: 0, settlementDays: 0 },
    ],
    partnerPayouts, expenses, financialAdjustments, reviews, promotions, supportTickets,
    supportResponseTemplates: m.recs('templates').map((t) => ({ id: t.id, title: s(t.name), category: t.category || 'General', subject: s(t.subject), body: s(t.body).replaceAll('{{name}}', '{customerName}'), updatedAt: s(t.updatedAt) })),
    supportFaqs: m.recs('faqs').map((f) => ({ id: f.id, question: s(f.question), answer: s(f.answer), category: f.category || 'General', status: f.status === 'draft' ? 'Draft' : 'Published', updatedAt: s(f.updatedAt), updatedBy: s(f.updatedBy) })),
    adminUsers: m.s.admins.map((a) => ({ id: a.id, fullName: adminName(m.settings, a.id, a.email), email: a.email, role: ROLE.to(a.role), department: s(m.settings.adminProfiles?.[a.id]?.department), status: 'Active', twoFactorEnabled: false, lastLoginAt: a.createdAt })),
    rolePermissions: matrix,
    websiteBanners: content.filter((c) => c.kind !== 'page').map((c) => ({ id: c.id, title: s(c.title), subtitle: s(c.body), ctaLabel: s(c.linkLabel), targetUrl: s(c.link), imageUrl: s(c.image), placement: c.kind === 'announcement' ? 'Announcement Bar' : 'Homepage Hero', active: c.status === 'published' })),
    websitePages: content.filter((c) => c.kind === 'page').map((c) => ({ id: c.id, slug: `/pages/${c.id}`, title: s(c.title), summary: s(c.summary), body: s(c.body), imageUrl: s(c.image), published: c.status === 'published', updatedAt: s(c.updatedAt) })),
    destinations: m.recs('destinations').map((d) => ({ id: d.id, name: s(d.name), province: s(d.province), region: d.region ? REGION.to(d.region) : guessRegion(s(d.name)), highlights: s(d.description), featured: !!d.featured, status: d.status === 'inactive' ? 'Hidden' : 'Active' })),
    catalogCategories: m.recs('categories').map((c) => ({ id: c.id, scope: CAT_SCOPE.to(c.kind), name: s(c.name), description: s(c.description), active: c.status !== 'inactive' })),
    emailTemplates: EMAIL_TEMPLATES.map(([k, name]) => ({ id: k, eventKey: k, name, subject: s(custom[k]?.subject ?? m.s.emailTemplates[k]?.subject), body: s(custom[k]?.body ?? m.s.emailTemplates[k]?.body), enabled: !!custom[k], updatedAt: s(custom[k]?.updatedAt) })),
    integrations: ([
      ['database', 'Storage & Analytics', 'Database', 'PostgreSQL', 'DATABASE_URL'],
      ['email', 'Messaging & Email', 'Email delivery', 'Resend', 'RESEND_API_KEY'],
      ['telegram', 'Messaging & Email', 'Team alerts', 'Telegram', 'TELEGRAM_BOT_TOKEN'],
      ['stripe', 'Payment Gateway', 'Card payments', 'Stripe', 'STRIPE_SECRET_KEY'],
      ['gemini', 'Storage & Analytics', 'AI assistant', 'Gemini', 'GEMINI_API_KEY'],
    ] as const).map(([id, category, name, provider, env]) => ({ id, category, name, provider, endpointOrKeyMask: env, enabled: !!integ[id], lastSyncedAt: '' })),
    backups: m.s.audit.filter((a) => a.action.startsWith('backup.')).slice(0, 8).map((a) => ({ id: a.id, label: a.action === 'backup.restore' ? 'Backup restored' : 'Backup downloaded', createdAt: a.createdAt, createdBy: a.adminEmail, sizeLabel: s(a.detail) || '—', recordCount: 0, type: 'Manual' })),
    activities, notifications,
    auditLogs: m.s.audit.map((a) => ({ id: a.id, actorName: s(a.adminEmail) || 'System', actorRole: ROLE.to(a.adminRole), action: `${label(String(a.action).replace('.', ' '))}${a.detail ? ` — ${a.detail}` : a.entityId ? ` — ${a.entityId}` : ''}`, module: label(a.entityType || 'system'), timestamp: a.createdAt })),
    settings,
  };
}
