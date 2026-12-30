import type { BookingStatus, Tour } from "@/lib/api";
import { DEFAULT_METHOD, MANUAL_PAYMENTS } from "@/lib/payment-methods";
import { addDays, avg, day, diffDays, en, label, list, num, round2, sum, today, type Doc, type L, type Rec, type Snapshot } from "./core";

export const BOOKING_STATUS: Record<string, string> = {
  new: "pending",
  replied: "pending",
  confirmed: "confirmed",
  closed: "completed",
  canceled: "cancelled",
};
export const RAW_STATUS: Record<string, BookingStatus> = {
  pending: "new",
  confirmed: "confirmed",
  completed: "closed",
  cancelled: "canceled",
};

export type TourDay = { day: number; title: L; blocks: { part: string; title: L; detail: L }[] };
export const tourDays = (t: Tour) => (t.itinerary ?? []) as TourDay[];

export const HOUSE_IN = "An Việt (in-house)";

function guessCategory(title: string) {
  const t = title.toLowerCase();
  if (/food|market/.test(t)) return "Food";
  if (/heritage|sanctuary|temple/.test(t)) return "Cultural";
  if (/nature|island|delta/.test(t)) return "Nature";
  if (/pass|loop/.test(t)) return "Adventure";
  return "Sightseeing";
}

export const isLive = (b: Rec) => b.status === "confirmed" || b.status === "completed";

/** Group rate for a trip party, or 0 when it does not apply. */
export function groupEstimate(svc: Doc, guests: number) {
  const g = num(svc.groupPrice);
  return g > 0 && guests >= (num(svc.groupSize) || 2) ? Math.round(g * guests) : 0;
}
/** Catalog estimate for a booking, matching the backend. */
export function estimateFor(svc: Doc | undefined, checkIn: string, checkOut: string, guests: number) {
  if (!svc) return 0;
  if (svc.type === "homestay") return svc.price * Math.max(1, diffDays(checkIn, checkOut));
  return groupEstimate(svc, guests) || svc.price * guests;
}

export function buildModel(s: Snapshot) {
  const now = today();
  const recs = (c: string): Rec[] => s.records[c] ?? [];
  const idx: Record<string, Map<string, Rec>> = {};
  for (const [c, rows] of Object.entries(s.records)) idx[c] = new Map(rows.map((r) => [r.id, r]));
  const ext = (c: string, id: string): Doc => idx[c]?.get(id) ?? {};
  const settings: Doc = ext("settings", "global");
  const seeded = new Set(s.seeded);

  const providers: Rec[] = recs("providers").map((p) => ({
    status: "active",
    approval: "approved",
    verification: "pending",
    type: "host",
    ...p,
  }));
  const providerById = new Map(providers.map((p) => [p.id, p]));
  const providerName = (id?: string) => (id && providerById.get(id)?.name) || HOUSE_IN;

  // ------------------------------------------------------------ catalog
  const homestays: Rec[] = s.homestays.map((h) => {
    const x = ext("homestays", h.slug);
    const images = Array.from(new Set([h.image, ...(h.photos ?? [])].filter(Boolean)));
    return {
      ...x,
      id: h.slug,
      key: `homestay:${h.slug}`,
      core: h,
      name: en(h.title),
      description: en(h.summary),
      city: en(h.city),
      district: en(h.neighborhood),
      destination: en(h.city),
      propertyType: x.propertyType || h.propertyType || "house",
      stayType: h.stayType || "homestay",
      price: h.priceFromUsd,
      maxGuests: h.maxGuests,
      bedrooms: h.bedrooms,
      beds: h.beds,
      bathrooms: h.bathrooms,
      lat: h.lat,
      lng: h.lng,
      images,
      image: images[0] ?? "",
      facilities: (h.amenities ?? []).map(en),
      tags: h.tags ?? [],
      hostNotes: en(h.hostNotes),
      gettingHere: en(h.gettingHere),
      status: x.status || (h.opsStatus === "inactive" ? "inactive" : "active"),
      approval: x.approval || "approved",
      verification: x.verification || "pending",
      featured: x.featured ?? !!h.featured,
      provider: providerName(x.providerId),
      seeded: seeded.has(`homestay:${h.slug}`),
    };
  });
  const stayById = new Map(homestays.map((h) => [h.id, h]));

  const tripBase = (key: string, core: any, kind: string): Rec => {
    const x = ext("trips", key);
    const images = Array.from(new Set<string>([core.image, ...list<string>(x.images)].filter(Boolean)));
    return {
      ...x,
      id: key,
      key,
      slug: core.slug,
      kind,
      core,
      name: en(core.title),
      description: en(core.summary),
      destination: en(core.region),
      price: core.priceFromUsd,
      images,
      image: images[0] ?? "",
      category: x.category || guessCategory(en(core.title)),
      status: x.status || "published",
      approval: x.approval || "approved",
      featured: !!x.featured,
      provider: providerName(x.providerId),
      seeded: seeded.has(key),
    };
  };
  const trips: Rec[] = [
    ...s.tours.map((t) => ({
      ...tripBase(`tour:${t.slug}`, t, "tour"),
      days: t.days,
      nights: ext("trips", `tour:${t.slug}`).nights ?? Math.max(0, t.days - 1),
      inclusions: (t.inclusions ?? []).map(en),
      itinerary: tourDays(t).map((d) => ({
        title: en(d.title),
        detail: (d.blocks ?? []).map((b) => [en(b.title), en(b.detail)].filter(Boolean).join(": ")).join("\n"),
      })),
    })),
    ...s.packages.map((p) => ({
      ...tripBase(`package:${p.slug}`, p, "package"),
      days: p.daysHint,
      nights: p.nightsHint,
      highlights: (p.highlights ?? []).map(en),
      items: (p.items ?? []).map((i) => `${i.kind}:${i.slug}`),
      bookable: p.inquiryOpen !== false,
    })),
  ];
  const services = new Map<string, Rec>();
  for (const h of homestays) services.set(h.key, { ...h, type: "homestay" });
  for (const t of trips) services.set(t.key, { ...t, type: "trip" });
  const serviceName = (key?: string | null) => (key ? services.get(key)?.name ?? key : "");
  const labels: Record<string, string> = {};
  services.forEach((v, k) => (labels[k] = v.name));

  // ------------------------------------------------------------ rooms, guides, vehicles
  const rooms: Rec[] = s.rooms.map((r) => {
    const x = ext("rooms", r.id);
    const images = list<string>(x.images).length ? list<string>(x.images) : r.imageUrl ? [r.imageUrl] : [];
    return {
      ...x,
      ...r,
      core: r,
      price: r.priceUsd,
      images,
      image: images[0] ?? "",
      property: stayById.get(r.staySlug)?.name ?? r.staySlug,
      condition: r.status === "maintenance" || r.status === "unavailable" ? r.status : "available",
      active: r.status === "inactive" ? "inactive" : "active",
      category: x.category || label(r.roomType),
    };
  });
  const roomById = new Map(rooms.map((r) => [r.id, r]));

  // ------------------------------------------------------------ money records
  const manualPayments: Rec[] = recs("payments").map((p) => ({ status: "pending", method: DEFAULT_METHOD, ...p, date: p.date || day(p.createdAt), source: "manual" }));
  const adjustments: Rec[] = recs("adjustments").map((a) => ({ status: "pending", ...a, date: a.date || day(a.createdAt) }));
  const manualRefunds: Rec[] = recs("refunds").map((r) => ({ status: "pending", ...r, date: day(r.createdAt), source: "manual" }));
  const creditRefunds: Rec[] = s.credits
    .filter((c) => c.kind === "refund" && c.bookingId)
    .map((c) => ({
      id: c.id,
      bookingId: c.bookingId,
      amount: c.amountUsd,
      reason: c.note ?? "",
      status: c.status === "pending" ? "pending" : c.status === "void" ? "rejected" : "completed",
      date: day(c.createdAt),
      refundedOn: c.status === "pending" || c.status === "void" ? "" : day(c.updatedAt),
      method: c.stripeRefundId ? "card" : "other",
      source: "credit",
    }));
  const group = (rows: Rec[], key: string) => {
    const m = new Map<string, Rec[]>();
    for (const r of rows) if (r[key]) m.set(r[key], [...(m.get(r[key]) ?? []), r]);
    return m;
  };
  const payBy = group(manualPayments, "bookingId");
  const adjBy = group(adjustments, "bookingId");
  const refBy = group([...manualRefunds, ...creditRefunds], "bookingId");
  const custByEmail = new Map(s.customers.map((c) => [c.email.toLowerCase(), c.id]));

  const commissionFor = (svc?: Rec) => {
    if (!svc?.providerId) return 100;
    const p = providerById.get(svc.providerId);
    if (p && p.commission !== undefined && p.commission !== "" && p.commission !== null) return num(p.commission);
    return svc.type === "homestay" ? num(settings.commissionHost, 15) : num(settings.commissionOperator, 15);
  };

  const depositPayments: Rec[] = [];
  const bookings: Rec[] = s.bookings
    .map((b) => {
      const x = ext("bookings", b.id);
      const svc = b.selection ? services.get(b.selection) : undefined;
      const status = BOOKING_STATUS[b.status ?? "new"] ?? "pending";
      const nights = Math.max(1, diffDays(b.checkIn, b.checkOut));
      const type = svc?.type ?? (b.interest === "homestay" ? "homestay" : "trip");
      const estimate = estimateFor(svc, b.checkIn, b.checkOut, b.guests || 1);
      const gross = num(x.total) > 0 ? num(x.total) : estimate;
      const discount = b.discountUsd ?? 0;
      const total = Math.max(0, gross - discount);
      let paid = 0;
      const methods: string[] = [];
      if (b.depositStatus === "paid") {
        const amount = b.depositAmountUsd ?? s.depositDefault;
        const method = b.stripePaymentIntentId || b.stripeCheckoutSessionId ? "card" : MANUAL_PAYMENTS ? "mmqr" : "other";
        paid += amount;
        methods.push(method);
        depositPayments.push({
          id: `dep_${b.id}`,
          bookingId: b.id,
          amount,
          method,
          kind: "deposit",
          status: "paid",
          date: day(x.depositPaidAt || b.updatedAt || b.createdAt),
          reference: b.stripePaymentIntentId || b.confirmationNumber || "",
          source: "deposit",
        });
      }
      for (const p of payBy.get(b.id) ?? []) {
        if (p.status === "paid") {
          paid += num(p.amount);
          methods.push(p.method);
        }
      }
      for (const a of adjBy.get(b.id) ?? []) if (a.status === "approved") paid += num(a.amount);
      const refunded = sum((refBy.get(b.id) ?? []).filter((r) => r.status === "completed"), (r) => num(r.amount));
      const paymentStatus =
        refunded > 0 && refunded >= paid - 0.01 ? "refunded" : paid <= 0 ? "unpaid" : paid + 0.01 >= total ? "paid" : "partial";
      const net = Math.max(0, total - refunded);
      const rate = commissionFor(svc);
      const commission = round2((net * rate) / 100);
      const customerId = b.userId || custByEmail.get((b.email || "").toLowerCase()) || "";
      const cx = customerId ? ext("customers", customerId) : {};
      return {
        ...x,
        id: b.id,
        core: b,
        ref: b.confirmationNumber || b.id,
        name: b.name,
        email: b.email,
        phone: b.phone ?? "",
        selection: b.selection ?? "",
        service: svc?.name ?? b.selection ?? label(b.interest),
        image: svc?.image ?? "",
        destination: svc?.destination ?? "",
        providerId: svc?.providerId ?? "",
        provider: svc?.provider ?? HOUSE_IN,
        type,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        nights,
        guests: b.guests || 1,
        message: b.message ?? "",
        createdAt: b.createdAt,
        date: day(b.createdAt),
        updatedAt: b.updatedAt || b.createdAt,
        status,
        rawStatus: b.status ?? "new",
        customerId,
        nationality: x.nationality || cx.nationality || "",
        roomId: b.roomId ?? "",
        guideId: b.guideId ?? "",
        vehicleId: b.vehicleId ?? "",
        gross,
        discount,
        total,
        customTotal: x.autoTotal ? "" : num(x.total) || "",
        paid: round2(paid),
        refunded,
        balance: status === "cancelled" ? 0 : Math.max(0, round2(total - paid)),
        paymentStatus,
        method: methods[methods.length - 1] ?? "",
        net,
        revenue: status === "confirmed" || status === "completed" ? net : 0,
        commissionRate: rate,
        commission,
        payout: round2(net - commission),
      } as Rec;
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const bookingById = new Map(bookings.map((b) => [b.id, b]));
  const withBooking = (r: Rec): Rec => {
    const b = bookingById.get(r.bookingId);
    return {
      ...r,
      amount: num(r.amount),
      customer: b?.name ?? r.customer ?? "",
      customerId: b?.customerId ?? "",
      service: b?.service ?? "",
      bookingRef: b?.ref ?? r.bookingId ?? "",
      type: b?.type ?? "",
      destination: b?.destination ?? "",
      providerId: b?.providerId ?? "",
    };
  };
  const byDate = (a: Rec, b: Rec) => String(b.date).localeCompare(String(a.date));
  const payments = [...depositPayments, ...manualPayments].map(withBooking).sort(byDate);
  const refunds = [...manualRefunds, ...creditRefunds].map(withBooking).sort(byDate);
  const received = payments.filter((p) => p.status === "paid");

  const expenses: Rec[] = s.expenses.map((e) => withBooking({ ...ext("expenses", e.id), ...e, core: e, amount: e.amountUsd, date: e.incurredOn }));
  const expenseBy = group(expenses.filter((e) => e.status !== "void"), "bookingId");
  for (const b of bookings) {
    b.expenses = sum(expenseBy.get(b.id) ?? [], (e) => e.amount);
    b.profit = round2(b.commission - b.expenses);
  }

  // ------------------------------------------------------------ schedules
  const tourOf = (key: string) => {
    if (key.startsWith("tour:")) return key;
    const svc = services.get(key);
    return list<string>(svc?.items).find((i) => i.startsWith("tour:")) ?? "";
  };
  const guideName = new Map(s.guides.map((g) => [g.id, g.name]));
  const vehicleName = new Map(s.vehicles.map((v) => [v.id, v.label]));
  const depIds = new Set(s.departures.map((d) => d.id));
  const rawSchedules: Rec[] = [
    ...s.departures.map((d) => ({
      ...ext("schedules", d.id),
      id: d.id,
      core: d,
      service: `tour:${d.tourSlug}`,
      departureDate: d.departureDate,
      capacity: d.capacity,
      notes: d.notes ?? "",
      guideId: d.guideId ?? "",
      vehicleId: d.vehicleId ?? "",
      createdAt: d.createdAt,
    })),
    ...recs("schedules").filter((r) => !depIds.has(r.id) && String(r.service ?? "").startsWith("package:")),
  ];
  const schedules: Rec[] = rawSchedules
    .map((r) => {
      const svc = services.get(r.service);
      const end = r.returnDate || addDays(r.departureDate, Math.max(0, num(svc?.days, 1) - 1));
      const linked = bookings.filter(
        (b) =>
          b.scheduleId === r.id ||
          (!b.scheduleId && b.checkIn === r.departureDate && (b.selection === r.service || (r.core && tourOf(b.selection) === r.service))),
      );
      // The backend seat count leaves out completed bookings.
      const booked = r.core ? r.core.seatsBooked + (r.core.seatsBookedOverride != null ? 0 : sum(linked.filter((b) => b.status === "completed"), (b) => b.guests)) : sum(linked.filter((b) => b.status !== "cancelled"), (b) => b.guests);
      const capacity = num(r.capacity);
      const left = Math.max(0, capacity - booked);
      const manual = r.status && r.status !== "auto" ? r.status : "";
      const status = manual || (end < now ? "completed" : r.departureDate <= now ? "ongoing" : left === 0 ? "full" : "scheduled");
      return {
        ...r,
        capacity,
        returnDate: end,
        name: svc?.name ?? r.service,
        image: svc?.image ?? "",
        destination: svc?.destination ?? "",
        booked,
        seatsLeft: left,
        status,
        statusMode: manual || "auto",
        guide: guideName.get(r.guideId) ?? "",
        vehicle: vehicleName.get(r.vehicleId) ?? "",
        bookingIds: linked.map((b) => b.id),
        conflicts: [] as string[],
      } as Rec;
    })
    .sort((a, b) => a.departureDate.localeCompare(b.departureDate));
  for (const a of schedules) a.conflicts = scheduleConflicts(a, schedules, (c, id) => ext(c, id), recs("transfers"));

  // ------------------------------------------------------------ reviews
  const reviewBase = (r: Rec): Rec => {
    const svc = services.get(r.service);
    return {
      ...r,
      rating: num(r.rating),
      serviceName: svc?.name ?? r.service ?? "",
      provider: svc?.provider ?? "",
      providerId: svc?.providerId ?? "",
      destination: svc?.destination ?? "",
      serviceType: svc?.type ?? "",
      target: r.type === "guide" ? guideName.get(r.guideId) ?? "" : r.type === "transport" ? vehicleName.get(r.vehicleId) ?? "" : svc?.name ?? "",
    };
  };
  const coreReviewIds = new Set(s.reviews.map((r) => r.id));
  const reviews: Rec[] = [
    ...s.reviews.map((r) => {
      const x = ext("reviews", r.id);
      const status = !r.mutable ? "sample" : r.published ? "published" : x.status && x.status !== "published" ? x.status : r.bookingId ? "pending" : "hidden";
      return reviewBase({
        ...x,
        id: r.id,
        core: r,
        type: "homestay",
        service: `homestay:${r.slug}`,
        customerName: r.name,
        country: r.country,
        date: x.date || r.date,
        rating: r.rating,
        comment: en(r.text),
        bookingId: r.bookingId || x.bookingId || "",
        status,
        sample: !r.mutable,
      });
    }),
    ...recs("reviews")
      .filter((r) => !coreReviewIds.has(r.id) && !r.core)
      .map((r) => reviewBase({ status: "pending", type: "trip", ...r, date: r.date || day(r.createdAt) })),
  ].sort((a, b) => Number(!!a.sample) - Number(!!b.sample) || byDate(a, b));
  for (const r of reviews) r.verified = bookingById.get(r.bookingId)?.status === "completed";
  const realReviews = reviews.filter((r) => !r.sample);
  const ratingOf = (rows: Rec[]) => {
    const pub = rows.filter((r) => r.status === "published");
    return pub.length ? Math.round(avg(pub.map((r) => r.rating)) * 10) / 10 : 0;
  };
  for (const svc of [...homestays, ...trips]) {
    const rows = realReviews.filter((r) => r.service === svc.key && (r.type === "homestay" || r.type === "trip"));
    svc.rating = ratingOf(rows);
    svc.reviewCount = rows.filter((r) => r.status === "published").length;
    svc.bookings = bookings.filter((b) => b.selection === svc.key).length;
  }

  // ------------------------------------------------------------ payouts
  const payouts: Rec[] = recs("payouts")
    .map((p) => ({
      status: "pending",
      ...p,
      amount: num(p.amount),
      date: p.date || day(p.createdAt),
      payee:
        p.payeeType === "guide" ? guideName.get(p.payeeId) ?? p.payee ?? ""
        : p.payeeType === "driver" ? idx.drivers?.get(p.payeeId)?.name ?? p.payee ?? ""
        : providerById.get(p.payeeId)?.name ?? p.payee ?? "",
    }))
    .sort(byDate);

  const tripOf = new Map<string, string>();
  for (const sc of schedules) for (const id of sc.bookingIds) tripOf.set(id, sc.id);
  const guides: Rec[] = s.guides.map((g) => {
    const x = ext("guides", g.id);
    const trips_ = schedules.filter((sc) => sc.guideId === g.id);
    // Bookings on the same schedule count once, as that schedule.
    const doneTrips = new Set(trips_.filter((sc) => sc.status === "completed").map((sc) => sc.id));
    for (const b of bookings) if (b.guideId === g.id && b.status === "completed") doneTrips.add(tripOf.get(b.id) ?? b.id);
    const done = doneTrips.size;
    const revs = realReviews.filter((r) => r.guideId === g.id);
    const scores = revs.filter((r) => r.status === "published").map((r) => num(r.guideRating) || r.rating);
    const pays = payouts.filter((p) => p.payeeType === "guide" && p.payeeId === g.id);
    return {
      ...x,
      ...g,
      core: g,
      fee: g.dailyFeeUsd ?? "",
      specializations: list(x.specializations).length ? x.specializations : g.specialization ? g.specialization.split(/,\s*/) : [],
      verification: x.verification || "pending",
      assigned: trips_.length,
      completed: done,
      rating: scores.length ? Math.round(avg(scores) * 10) / 10 : 0,
      paidOut: sum(pays.filter((p) => p.status === "paid"), (p) => p.amount),
      owed: sum(pays.filter((p) => p.status === "pending"), (p) => p.amount),
    };
  });

  const drivers: Rec[] = recs("drivers").map((d) => ({ status: "active", ...d }));
  const vehicles: Rec[] = s.vehicles.map((v) => {
    const x = ext("vehicles", v.id);
    return {
      ...x,
      ...v,
      core: v,
      name: v.label,
      price: v.transferPriceUsd ?? "",
      image: list(x.images)[0] ?? "",
      assigned: schedules.filter((sc) => sc.vehicleId === v.id).length,
      expiring: !!x.insuranceExpiry && x.insuranceExpiry <= addDays(now, 30),
    };
  });
  const transfers: Rec[] = recs("transfers")
    .map((t) => ({ status: "scheduled", ...t, vehicle: vehicleName.get(t.vehicleId) ?? "", driver: idx.drivers?.get(t.driverId)?.name ?? "" }))
    .sort(byDate);

  for (const p of providers) {
    const mine = [...homestays, ...trips].filter((x) => x.providerId === p.id);
    const bs = bookings.filter((b) => b.providerId === p.id);
    const paid = sum(payouts.filter((x) => x.payeeId === p.id && x.status === "paid"), (x) => x.amount);
    const earned = sum(bs.filter((b) => b.status === "completed"), (b) => b.payout);
    Object.assign(p, {
      services: mine.length,
      bookings: bs.length,
      sales: sum(bs, (b) => b.revenue),
      earned,
      paidOut: paid,
      owed: Math.max(0, round2(earned - paid)),
      rating: ratingOf(realReviews.filter((r) => r.providerId === p.id)),
    });
  }

  // ------------------------------------------------------------ occupancy
  const tonight = bookings.filter((b) => b.status === "confirmed" && b.checkIn <= now && b.checkOut > now);
  for (const h of homestays) {
    const rs = rooms.filter((r) => r.staySlug === h.id);
    if (!rs.length) {
      const usable = h.status === "active" ? 1 : 0;
      const occupied = tonight.some((b) => b.selection === h.key) ? 1 : 0;
      Object.assign(h, { totalRooms: 1, occupied, available: Math.max(0, usable - occupied), usable });
      continue;
    }
    // Same rules as the Rooms page: held units, manual occupancy, and today's blocks.
    let occupied = 0;
    let available = 0;
    for (const r of rs) {
      if (r.status !== "active" || roomBlocked(r, now, addDays(now, 1))) continue;
      const units = num(r.inventoryCount);
      const used = tonight.filter((b) => b.roomId === r.id).length;
      const free = Math.max(0, units - used - num(r.heldUnits));
      available += free;
      occupied += free === 0 && (used > 0 || r.occupied) ? units : Math.min(units, used);
    }
    Object.assign(h, { totalRooms: sum(rs, (r) => r.inventoryCount), occupied, available, usable: occupied + available });
  }

  // ------------------------------------------------------------ customers
  const custBookings = group(bookings, "customerId");
  const customers: Rec[] = s.customers
    .map((c) => {
      const x = ext("customers", c.id);
      const bs = custBookings.get(c.id) ?? [];
      return {
        ...x,
        ...c,
        core: c,
        phone: c.phone ?? "",
        status: x.status || "active",
        group: x.group || "standard",
        identity: x.identity || "unverified",
        gender: x.gender || "not_specified",
        bookings: bs.length,
        spent: sum(bs, (b) => b.paid - b.refunded),
        lastBooking: bs[0]?.date ?? "",
      } as Rec;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // ------------------------------------------------------------ promos, tickets
  const promos: Rec[] = s.promos.map((p) => {
    const x = ext("promos", p.id);
    // Expiry is stored as the end of the chosen day in UTC, so keep the UTC date.
    const endDate = String(p.expiresAt ?? "").slice(0, 10);
    const base = x.status || (p.active ? "active" : "suspended");
    const expired = (p.expiresAt && Date.parse(p.expiresAt) < Date.parse(now)) || p.usedCount >= p.maxRedemptions;
    return {
      ...x,
      id: p.id,
      core: p,
      code: p.code,
      name: x.name || p.code,
      description: x.description ?? p.note ?? "",
      type: x.type || "fixed",
      amount: p.discountUsd,
      maxRedemptions: p.maxRedemptions,
      used: p.usedCount,
      endDate,
      scope: x.scope || "all",
      eligibility: x.eligibility || "all",
      baseStatus: base,
      status: base === "active" && expired ? "expired" : base,
      createdAt: p.createdAt,
    };
  });
  const tickets: Rec[] = s.tickets
    .map((t) => ({ ...ext("tickets", t.id), ...t, core: t, date: day(t.createdAt) }))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

  const cancellations: Rec[] = recs("cancellations").map((c) => withBooking({ status: "pending", ...c, date: day(c.createdAt) })).sort(byDate);
  const invoices: Rec[] = recs("invoices").map((c) => withBooking({ status: "issued", ...c, date: c.date || day(c.createdAt) })).sort(byDate);
  const messages = [...recs("messages")].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const approvals: Rec[] = [
    ...homestays.filter((h) => h.approval === "pending").map((h) => ({ id: h.id, kind: "Homestay", module: "homestays", collection: "homestays", name: h.name, image: h.image, sub: h.provider, date: h.updatedAt })),
    ...trips.filter((t) => t.approval === "pending").map((t) => ({ id: t.id, kind: "Trip package", module: "packages", collection: "trips", name: t.name, image: t.image, sub: t.provider, date: t.updatedAt })),
    ...providers.filter((p) => p.approval === "pending").map((p) => ({ id: p.id, kind: "Provider", module: "homestays", tab: "providers", collection: "providers", name: p.name, image: p.image ?? "", sub: label(p.type), date: p.updatedAt })),
  ];

  const categories = (kind: string, fallback: string[]) => {
    const custom = recs("categories").filter((c) => c.kind === kind && c.status !== "inactive").map((c) => String(c.name));
    return Array.from(new Set([...custom, ...fallback]));
  };
  const destinations = Array.from(
    new Set([...recs("destinations").filter((d) => d.status !== "inactive").map((d) => String(d.name)), ...[...services.values()].map((v) => v.destination as string)]),
  ).filter(Boolean);

  return {
    s, now, recs, ext, settings, providers, providerById, providerName, homestays, stayById, trips, services, serviceName, labels,
    rooms, roomById, bookings, bookingById, payments, received, refunds, adjustments: adjustments.map(withBooking).sort(byDate),
    expenses, schedules, reviews, realReviews, ratingOf, payouts, guides, drivers, vehicles, transfers, customers, promos, tickets,
    cancellations, invoices, messages, approvals, categories, destinations,
  };
}

export type Model = ReturnType<typeof buildModel>;

export function scheduleConflicts(a: Doc, all: Rec[], ext: (c: string, id: string) => Doc, transfers: Rec[]): string[] {
  if (a.status === "cancelled" || !a.departureDate) return [];
  const end = a.returnDate || a.departureDate;
  const hit = (from: string, to: string) => !!from && from <= end && (to || from) >= a.departureDate;
  const out: string[] = [];
  for (const b of all) {
    if (b.id === a.id || b.status === "cancelled" || !hit(b.departureDate, b.returnDate)) continue;
    if (a.guideId && a.guideId === b.guideId) out.push(`Guide is also on ${b.name} (${b.departureDate})`);
    if (a.vehicleId && a.vehicleId === b.vehicleId) out.push(`Vehicle is also on ${b.name} (${b.departureDate})`);
  }
  for (const [kind, id, c] of [["Guide", a.guideId, "guides"], ["Vehicle", a.vehicleId, "vehicles"]] as const) {
    if (!id) continue;
    const x = ext(c, id);
    if (list<Doc>(x.unavailable).some((u) => hit(u.from, u.to))) out.push(`${kind} is unavailable on these dates`);
    const windows = list<Doc>(x.available).filter((w) => w.from);
    if (windows.length && !windows.some((w) => w.from <= a.departureDate && (w.to || w.from) >= end)) out.push(`${kind} is outside their available dates`);
  }
  if (a.vehicleId) {
    for (const t of transfers) if (t.vehicleId === a.vehicleId && t.status !== "cancelled" && hit(t.date, t.date)) out.push(`Vehicle has a transfer on ${t.date}`);
  }
  return out;
}

/** Nightly room price for a date, applying seasonal, holiday, and weekend rules. */
export function roomPrice(room: Doc, date: string) {
  const rule = list<Doc>(room.pricing).find((p) => p.from && p.from <= date && (p.to || p.from) >= date && num(p.price) > 0);
  if (rule) return num(rule.price);
  const dow = new Date(date + "T00:00:00Z").getUTCDay();
  if ((dow === 5 || dow === 6) && num(room.weekendPrice) > 0) return num(room.weekendPrice);
  return num(room.price);
}

export function roomQuote(room: Doc, from: string, to: string) {
  const n = Math.min(365, Math.max(1, diffDays(from, to)));
  let total = 0;
  for (let i = 0; i < n; i++) total += roomPrice(room, addDays(from, i));
  return total;
}

export function roomBlocked(room: Doc, from: string, to: string) {
  return list<Doc>(room.unavailable).some((u) => u.from && u.from < to && (u.to || u.from) >= from);
}
