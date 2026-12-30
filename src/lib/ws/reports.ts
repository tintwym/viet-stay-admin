import { addDays, day, diffDays, label, monthName, num, round2, sum, type Rec } from "./core";
import { isLive, type Model } from "./model";

export type Grain = "day" | "month" | "year";
const keyOf = (d: string, g: string) => d.slice(0, g === "day" ? 10 : g === "month" ? 7 : 4);

function shiftKey(k: string, g: string, n: number) {
  if (g === "day") return addDays(k, n);
  if (g === "year") return String(Number(k) + n);
  const d = new Date(k + "-01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}
const keyLabel = (k: string, g: string) => (g === "day" ? `${Number(k.slice(8))}/${Number(k.slice(5, 7))}` : g === "month" ? monthName(k).replace(/ 20/, " '") : k);

export function buckets<T>(rows: T[], date: (r: T) => string, val: (r: T) => number, g: string, now: string) {
  const n = g === "day" ? 14 : g === "month" ? 12 : 5;
  const end = keyOf(now, g);
  const totals = new Map<string, number>();
  for (const r of rows) { const k = keyOf(date(r) || "", g); totals.set(k, (totals.get(k) ?? 0) + val(r)); }
  return Array.from({ length: n }, (_, i) => { const k = shiftKey(end, g, i - n + 1); return { label: keyLabel(k, g), value: totals.get(k) ?? 0 }; });
}

export type Range = { from: string; to: string; location: string; provider: string; type: string; grain: Grain };
export type RCol = { h: string; t?: "money" | "pct" | "status" };
export type RRow = { cells: (string | number)[]; link?: { module: string; id: string; tab?: string } };
export type Report = { id: string; title: string; about: string; cols: RCol[]; rows: RRow[]; kpis: { label: string; value: number; money?: boolean }[]; chart: { title: string; money?: boolean; data: { label: string; value: number }[] } };

export const REPORTS: [string, string][] = [
  ["summary", "Business Performance Summary"],
  ["bookings", "Overall Booking Report"],
  ["homestays", "Homestay Performance"],
  ["trips", "Trip Package Performance"],
  ["customers", "Customer & Guest Report"],
  ["finance", "Revenue & Financial Report"],
  ["providers", "Host & Operator Performance"],
  ["payments", "Payment & Refund Report"],
  ["reviews", "Reviews & Satisfaction"],
  ["destinations", "Destination & Market Report"],
];

const cols = (spec: string): RCol[] => spec.split("|").map((s) => {
  const t = s.endsWith("$") ? "money" : s.endsWith("%") ? "pct" : s.endsWith("*") ? "status" : undefined;
  return { h: t ? s.slice(0, -1) : s, t };
});

const inRange = (d: string, r: Range) => { const x = d.length === 7 ? d + "-15" : day(d); return (!r.from || x >= r.from) && (!r.to || x <= r.to); };
const match = (r: Range, loc: string, prov: string, type: string) => (!r.location || loc === r.location) && (!r.provider || (prov || "house") === r.provider) && (!r.type || type === r.type);
const typeName = (t: string) => (t === "homestay" ? "Homestay" : t ? "Trip Package" : "");
const domestic = (n: string) => /viet|việt|^vn$/i.test(n || "");
const growth = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 1000) / 10 : a ? 100 : 0);
const top = (rows: { label: string; value: number }[]) => rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value).slice(0, 8);
const countBy = (rows: Rec[], f: (r: Rec) => string) => { const m = new Map<string, number>(); rows.forEach((r) => m.set(f(r), (m.get(f(r)) ?? 0) + 1)); return top(Array.from(m, ([l, value]) => ({ label: l, value }))); };
const sumBy = (rows: Rec[], f: (r: Rec) => string, v: (r: Rec) => number) => { const m = new Map<string, number>(); rows.forEach((r) => m.set(f(r), (m.get(f(r)) ?? 0) + v(r))); return top(Array.from(m, ([l, value]) => ({ label: l, value }))); };
const cnt = (rows: Rec[], s: string) => rows.filter((r) => r.status === s).length;
const money = (n: number) => round2(n);

export function previousRange(r: Range): Range {
  const len = diffDays(r.from, r.to) + 1;
  return { ...r, from: addDays(r.from, -len), to: addDays(r.from, -1) };
}

export function buildReport(m: Model, id: string, r: Range): Report {
  const title = REPORTS.find((x) => x[0] === id)![1];
  const scoped = m.bookings.filter((b) => match(r, b.destination, b.providerId, b.type));
  const bs = scoped.filter((b) => inRange(b.date, r));
  const rev = (rows: Rec[]) => sum(rows, (b) => b.revenue);
  const out = (about: string, c: string, rows: RRow[], kpis: Report["kpis"], chart: Report["chart"]): Report => ({ id, title, about, cols: cols(c), rows, kpis, chart });
  const link = (b: Rec) => ({ module: "bookings", id: b.id });
  const reviewsFor = (f: (x: Rec) => boolean) => m.ratingOf(m.realReviews.filter((x) => f(x) && inRange(x.date, r)));

  switch (id) {
    case "bookings":
      return out("All homestay reservations and trip bookings in one report.",
        "Booking ID|Booking Date|Booking Type|Customer Name|Contact Number|Service Name|Destination|Check-in / Trip Start Date|Check-out / Trip End Date|Guest / Participant|Total Amount$|Payment Status*|Booking Status*|Payment Method",
        bs.map((b) => ({ link: link(b), cells: [b.ref, b.date, typeName(b.type), b.name, b.phone, b.service, b.destination, b.checkIn, b.checkOut, b.guests, money(b.total), b.paymentStatus, b.status, label(b.method)] })),
        [{ label: "Bookings", value: bs.length }, { label: "Guests", value: sum(bs, (b) => b.guests) }, { label: "Total amount", value: sum(bs, (b) => b.total), money: true }, { label: "Cancelled", value: cnt(bs, "cancelled") }],
        { title: "Bookings by service", data: countBy(bs, (b) => b.service) });

    case "homestays": {
      const span = Math.max(1, diffDays(r.from, r.to) + 1);
      const end = addDays(r.to, 1);
      const list = m.homestays.filter((h) => match(r, h.destination, h.providerId, "homestay"));
      const rows = list.map((h) => {
        const mine = bs.filter((b) => b.selection === h.key);
        const nights = sum(scoped.filter((b) => b.selection === h.key && isLive(b)), (b) => Math.max(0, diffDays(b.checkIn > r.from ? b.checkIn : r.from, b.checkOut < end ? b.checkOut : end)));
        const occ = Math.min(100, Math.round((nights / (span * Math.max(1, h.totalRooms))) * 1000) / 10);
        const p = m.providerById.get(h.providerId);
        return { h, mine, occ, row: { link: { module: "homestays", id: h.id }, cells: [h.id, h.name, h.provider, h.contactPhone || p?.phone || "", label(h.propertyType), h.city, h.totalRooms, h.available, h.occupied, mine.length, cnt(mine, "completed"), cnt(mine, "cancelled"), occ, money(rev(mine)), reviewsFor((x) => x.service === h.key && x.type === "homestay") || "", h.status] } };
      });
      return out("Identify which properties perform well and which need improvement.",
        "Property ID|Homestay Name|Property Owner|Contact Number|Property Type|Province / City|Total Rooms|Available Rooms|Occupied Rooms|Total Bookings|Completed Bookings|Cancellation Count|Occupancy Rate%|Total Revenue$|Average Rating|Property Status*",
        rows.map((x) => x.row),
        [{ label: "Properties", value: rows.length }, { label: "Bookings", value: sum(rows, (x) => x.mine.length) }, { label: "Avg occupancy %", value: rows.length ? Math.round((sum(rows, (x) => x.occ) / rows.length) * 10) / 10 : 0 }, { label: "Revenue", value: sum(rows, (x) => rev(x.mine)), money: true }],
        { title: "Revenue by property", money: true, data: top(rows.map((x) => ({ label: x.h.name, value: rev(x.mine) }))) });
    }

    case "trips": {
      const list = m.trips.filter((t) => match(r, t.destination, t.providerId, "trip"));
      const rows = list.map((t) => {
        const mine = bs.filter((b) => b.selection === t.key);
        const sch = m.schedules.filter((s) => s.service === t.key && s.status !== "cancelled" && inRange(s.departureDate, r));
        const cap = sch.length ? sum(sch, (s) => s.capacity) : num(t.maxParticipants);
        const people = sum(mine.filter((b) => b.status !== "cancelled"), (b) => b.guests);
        const left = sch.length ? sum(sch, (s) => s.seatsLeft) : cap ? Math.max(0, cap - people) : "";
        const status = t.status !== "published" ? t.status : sch.length && left === 0 ? "full" : "active";
        return { t, mine, people, row: { link: { module: "packages", id: t.id }, cells: [t.slug, t.name, t.provider, t.category, t.destination, `${t.days}D${t.nights}N`, sch[0]?.departureDate ?? "", sch[sch.length - 1]?.returnDate ?? "", cap || "", people, left, t.price, mine.length, cnt(mine, "completed"), cnt(mine, "cancelled"), money(rev(mine)), reviewsFor((x) => x.service === t.key && x.type === "trip") || "", status] } };
      });
      return out("Find the most popular and profitable trip packages.",
        "Package ID|Package Name|Tour Operator|Package Category|Destination|Duration|Start Date|End Date|Maximum Participants|Total Participants|Available Seats|Package Price$|Total Bookings|Completed Trips|Cancelled Trips|Total Revenue$|Average Rating|Package Status*",
        rows.map((x) => x.row),
        [{ label: "Packages", value: rows.length }, { label: "Bookings", value: sum(rows, (x) => x.mine.length) }, { label: "Participants", value: sum(rows, (x) => x.people) }, { label: "Revenue", value: sum(rows, (x) => rev(x.mine)), money: true }],
        { title: "Revenue by package", money: true, data: top(rows.map((x) => ({ label: x.t.name, value: rev(x.mine) }))) });
    }

    case "customers": {
      const filtered = !!(r.location || r.provider || r.type);
      const rows = m.customers.map((c) => ({ c, mine: bs.filter((b) => b.customerId === c.id) })).filter((x) => x.mine.length || (!filtered && inRange(x.c.createdAt, r)));
      const spent = (x: Rec[]) => sum(x, (b) => b.paid - b.refunded);
      return out("Understand customer profiles, loyalty, and spending.",
        "Customer ID|Customer Name|Gender|Nationality|Email Address|Contact Number|Registration Date|Province / Country|Total Homestay Bookings|Total Trip Bookings|Total Bookings|Total Spending$|Last Booking Date|Customer Status*",
        rows.map(({ c, mine }) => ({ link: { module: "customers", id: c.id }, cells: [c.id, c.name, label(c.gender), c.nationality ? (domestic(c.nationality) ? "Vietnamese" : `International (${c.nationality})`) : "", c.email, c.phone, day(c.createdAt), c.location ?? "", mine.filter((b) => b.type === "homestay").length, mine.filter((b) => b.type === "trip").length, mine.length, money(spent(mine)), mine[0]?.date ?? "", c.status] })),
        [{ label: "Customers", value: rows.length }, { label: "New registrations", value: rows.filter((x) => inRange(x.c.createdAt, r)).length }, { label: "Repeat customers", value: rows.filter((x) => x.mine.length > 1).length }, { label: "Total spending", value: sum(rows, (x) => spent(x.mine)), money: true }],
        { title: "Top customers by spending", money: true, data: top(rows.map((x) => ({ label: x.c.name, value: spent(x.mine) }))) });
    }

    case "finance": {
      const live = bs.filter((b) => isLive(b) || b.paid > 0);
      const val = (b: Rec) => { const ok = isLive(b); const net = ok ? b.net : Math.max(0, b.paid - b.refunded); const com = ok ? b.commission : (net * b.commissionRate) / 100; return { net, com, pay: net - com, profit: com - b.expenses }; };
      const loose = r.location || r.provider || r.type ? 0 : sum(m.expenses.filter((e) => e.status !== "void" && !e.bookingId && inRange(e.date, r)), (e) => e.amount);
      return out("Gross booking value, platform revenue, and net profit are separate measures." + (loose ? " Net profit also deducts general expenses not tied to a booking." : ""),
        "Transaction ID|Transaction Date|Booking ID|Customer Name|Service Type|Service Name|Gross Booking Amount$|Discount Amount$|Refund Amount$|Net Booking Amount$|Platform Commission$|Provider Payout$|Operating Expenses$|Net Profit$|Payment Method|Payment Status*",
        live.map((b) => { const v = val(b); const p = m.payments.find((x) => x.bookingId === b.id); return { link: link(b), cells: [p?.id ?? `tx_${b.id}`, p?.date ?? b.date, b.ref, b.name, typeName(b.type), b.service, money(b.gross), money(b.discount), money(b.refunded), money(v.net), money(v.com), money(v.pay), money(b.expenses), money(v.profit), label(b.method), b.paymentStatus] }; }),
        [{ label: "Gross booking value", value: sum(live, (b) => b.gross), money: true }, { label: "Platform revenue", value: sum(live, (b) => val(b).com), money: true }, { label: "Provider payouts", value: sum(live, (b) => val(b).pay), money: true }, { label: "Net profit", value: sum(live, (b) => val(b).profit) - loose, money: true }],
        { title: "Platform revenue by service", money: true, data: sumBy(live, (b) => b.service, (b) => val(b).com) });
    }

    case "providers": {
      const rows = m.providers.filter((p) => !r.provider || p.id === r.provider).map((p) => {
        const mine = bs.filter((b) => b.providerId === p.id);
        const paid = sum(m.payouts.filter((x) => x.payeeId === p.id && x.status === "paid" && inRange(x.date, r)), (x) => x.amount);
        return { p, mine, paid };
      });
      return out("Compare hosts and tour operators.",
        "Provider ID|Provider Name|Provider Type|Contact Person|Contact Number|Email Address|Province / City|Registration Date|Total Services|Total Bookings|Completed Bookings|Cancelled Bookings|Total Sales$|Commission Amount$|Total Payout$|Average Rating|Verification Status*|Account Status*",
        rows.map(({ p, mine, paid }) => ({ link: { module: "homestays", tab: "providers", id: p.id }, cells: [p.id, p.name, label(p.type), p.contact ?? "", p.phone ?? "", p.email ?? "", p.location ?? "", day(p.createdAt), p.services, mine.length, cnt(mine, "completed"), cnt(mine, "cancelled"), money(rev(mine)), money(sum(mine.filter(isLive), (b) => b.commission)), money(paid), reviewsFor((x) => x.providerId === p.id) || "", p.verification, p.status] })),
        [{ label: "Providers", value: rows.length }, { label: "Bookings", value: sum(rows, (x) => x.mine.length) }, { label: "Sales", value: sum(rows, (x) => rev(x.mine)), money: true }, { label: "Paid out", value: sum(rows, (x) => x.paid), money: true }],
        { title: "Sales by provider", money: true, data: top(rows.map((x) => ({ label: x.p.name, value: rev(x.mine) }))) });
    }

    case "payments": {
      const ok = (x: Rec) => inRange(x.date, r) && match(r, x.destination, x.providerId, x.type);
      const pays = m.payments.filter(ok);
      const refs = m.refunds.filter(ok);
      const used = new Set<string>();
      const row = (p: Rec | null, f?: Rec): RRow => {
        const x = (p ?? f)!;
        const b = m.bookingById.get(x.bookingId);
        if (f) used.add(f.id);
        return { link: b ? link(b) : undefined, cells: [x.id, x.bookingRef, x.customer, typeName(x.type), x.service, money(b?.total ?? 0), money(p?.status === "paid" ? p.amount : 0), money(b?.balance ?? 0), label(p?.method), p?.date ?? "", p ? (p.status === "paid" ? "successful" : p.status === "rejected" ? "failed" : p.status) : "", f ? money(f.amount) : "", f?.refundedOn ?? "", f?.reason ?? "", f?.status ?? ""] };
      };
      const rows = pays.map((p) => row(p, refs.find((f) => f.bookingId === p.bookingId && !used.has(f.id))));
      refs.filter((f) => !used.has(f.id)).forEach((f) => rows.push(row(null, f)));
      const paid = pays.filter((p) => p.status === "paid");
      return out("Track all money received and refunded.",
        "Transaction ID|Booking ID|Customer Name|Booking Type|Service Name|Booking Amount$|Amount Paid$|Outstanding Amount$|Payment Method|Payment Date|Payment Status*|Refund Amount$|Refund Date|Refund Reason|Refund Status*",
        rows,
        [{ label: "Transactions", value: pays.length }, { label: "Amount paid", value: sum(paid, (p) => p.amount), money: true }, { label: "Pending", value: sum(pays.filter((p) => p.status === "pending"), (p) => p.amount), money: true }, { label: "Refunded", value: sum(refs.filter((f) => f.status === "completed"), (f) => f.amount), money: true }],
        { title: "Received by method", money: true, data: sumBy(paid, (p) => label(p.method), (p) => p.amount) });
    }

    case "reviews": {
      const rows = m.realReviews.filter((x) => inRange(x.date, r) && match(r, x.destination, x.providerId, x.serviceType));
      const avgR = rows.length ? Math.round((sum(rows, (x) => x.rating) / rows.length) * 10) / 10 : 0;
      const names: Record<string, string> = { homestay: "Homestay", trip: "Trip Package", guide: "Tour Guide", transport: "Transportation" };
      return out("Measure customer satisfaction and spot service issues.",
        "Review ID|Review Date|Customer Name|Booking ID|Review Type|Service Name|Provider Name|Destination|Overall Rating|Service Quality Rating|Cleanliness Rating|Guide Rating|Review Comments|Response from Provider|Review Status*",
        rows.map((x) => ({ link: { module: "reviews", id: x.id }, cells: [x.id, x.date, x.customerName, m.bookingById.get(x.bookingId)?.ref ?? x.bookingId ?? "", names[x.type] ?? x.type, x.serviceName || x.target, x.provider, x.destination, x.rating, x.qualityRating || "", x.cleanRating || "", x.guideRating || (x.type === "guide" ? x.rating : ""), x.comment ?? "", x.response ?? "", x.status] })),
        [{ label: "Reviews", value: rows.length }, { label: "Average rating", value: avgR }, { label: "Published", value: cnt(rows, "published") }, { label: "Reported", value: cnt(rows, "reported") }],
        { title: "Rating distribution", data: [5, 4, 3, 2, 1].map((n) => ({ label: `${n} star`, value: rows.filter((x) => x.rating === n).length })) });
    }

    case "destinations": {
      const svcs = Array.from(m.services.values()).filter((s) => match(r, s.destination, s.providerId, s.type));
      const names = Array.from(new Set(svcs.map((s) => s.destination as string)));
      const rows = names.map((d) => {
        const mine = bs.filter((b) => b.destination === d);
        const live = mine.filter((b) => b.status !== "cancelled");
        return { d, mine, live, svcs: svcs.filter((s) => s.destination === d), meta: m.recs("destinations").find((x) => x.name === d) };
      }).sort((a, b) => b.mine.length - a.mine.length || rev(b.mine) - rev(a.mine));
      const g = (x: Rec[]) => sum(x, (b) => b.guests);
      return out("See where demand is strongest and where to expand.",
        "Destination ID|Destination Name|Destination Type|Total Homestays|Total Trip Packages|Total Bookings|Total Guests|Domestic Guests|International Guests|Homestay Revenue$|Trip Revenue$|Total Revenue$|Average Booking Value$|Average Rating|Popularity Rank",
        rows.map((x, i) => {
          const paidN = x.mine.filter(isLive).length;
          return { cells: [x.meta?.id ?? `DST-${String(i + 1).padStart(3, "0")}`, x.d, label(x.meta?.type || (x.svcs.some((s) => s.type === "homestay") ? "city" : "tourist_area")), x.svcs.filter((s) => s.type === "homestay").length, x.svcs.filter((s) => s.type === "trip").length, x.mine.length, g(x.live), g(x.live.filter((b) => domestic(b.nationality))), g(x.live.filter((b) => b.nationality && !domestic(b.nationality))), money(rev(x.mine.filter((b) => b.type === "homestay"))), money(rev(x.mine.filter((b) => b.type === "trip"))), money(rev(x.mine)), money(paidN ? rev(x.mine) / paidN : 0), reviewsFor((y) => y.destination === x.d) || "", i + 1] };
        }),
        [{ label: "Destinations", value: rows.length }, { label: "Bookings", value: bs.length }, { label: "Guests", value: sum(rows, (x) => g(x.live)) }, { label: "Revenue", value: rev(bs), money: true }],
        { title: "Bookings by destination", data: top(rows.map((x) => ({ label: x.d, value: x.mine.length }))) });
    }

    default: {
      const keys: string[] = [];
      for (let k = keyOf(r.from, r.grain); k <= keyOf(r.to, r.grain) && keys.length < 400; k = shiftKey(k, r.grain, 1)) keys.push(k);
      const general = !(r.location || r.provider || r.type);
      // The comparison period before the first bucket lies outside the range, so it is not clipped.
      const calc = (k: string, clip = true) => {
        const inBucket = (d: string) => keyOf(day(d), r.grain) === k && (!clip || inRange(d, r));
        const mine = scoped.filter((b) => inBucket(b.date));
        const live = mine.filter(isLive);
        const exp = general ? sum(m.expenses.filter((e) => e.status !== "void" && inBucket(e.date)), (e) => e.amount) : sum(mine, (b) => b.expenses);
        const com = sum(live, (b) => b.commission);
        const refunds = sum(m.refunds.filter((f) => f.status === "completed" && inBucket(f.refundedOn || f.date) && match(r, f.destination, f.providerId, f.type)), (f) => f.amount);
        return { mine, live, exp, com, refunds, gross: sum(live, (b) => b.gross), revenue: rev(mine), profit: com - exp };
      };
      const svcs = Array.from(m.services.values()).filter((s) => match(r, s.destination, s.providerId, s.type));
      const data = keys.map((k) => ({ k, c: calc(k) }));
      const rows = data.map(({ k, c }, i) => {
        const prev = i ? data[i - 1].c : calc(shiftKey(k, r.grain, -1), false);
        const joined = m.customers.map((x) => day(x.createdAt));
        return { cells: [r.grain === "month" ? monthName(k) : k, joined.filter((d) => keyOf(d, r.grain) <= k && (!r.to || d <= r.to)).length, joined.filter((d) => keyOf(d, r.grain) === k && inRange(d, r)).length, svcs.filter((s) => s.type === "homestay").length, svcs.filter((s) => s.type === "trip").length, c.mine.length, c.mine.filter((b) => b.type === "homestay").length, c.mine.filter((b) => b.type === "trip").length, cnt(c.mine, "completed"), cnt(c.mine, "cancelled"), sum(c.mine.filter((b) => b.status !== "cancelled"), (b) => b.guests), money(c.gross), money(rev(c.mine.filter((b) => b.type === "homestay"))), money(rev(c.mine.filter((b) => b.type === "trip"))), money(c.com), money(c.refunds), money(c.exp), money(c.profit), growth(c.mine.length, prev.mine.length), growth(c.revenue, prev.revenue)] };
      }).reverse();
      return out("An executive overview of the whole business.",
        "Reporting Period|Total Customers|New Customers|Total Homestays|Total Trip Packages|Total Bookings|Homestay Bookings|Trip Bookings|Completed Bookings|Cancelled Bookings|Total Guests|Gross Booking Value$|Homestay Revenue$|Trip Package Revenue$|Platform Commission$|Total Refunds$|Operating Expenses$|Net Profit$|Booking Growth (%)%|Revenue Growth (%)%",
        rows,
        [{ label: "Bookings", value: sum(data, (d) => d.c.mine.length) }, { label: "Gross booking value", value: sum(data, (d) => d.c.gross), money: true }, { label: "Platform commission", value: sum(data, (d) => d.c.com), money: true }, { label: "Net profit", value: sum(data, (d) => d.c.profit), money: true }],
        { title: "Revenue over time", money: true, data: data.slice(-31).map((d) => ({ label: keyLabel(d.k, r.grain), value: d.c.revenue })) });
    }
  }
}
