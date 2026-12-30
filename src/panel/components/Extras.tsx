import { useEffect, useState, type ReactNode } from 'react';
import { fetchMmqrPayments } from '@/lib/api';
import { MANUAL_PAYMENTS } from '@/lib/payment-methods';
import { AlertsPanel } from '@/components/alerts-panel';
import { CreditsPanel } from '@/components/credits-panel';
import { GuestsPanel } from '@/components/guests-panel';
import { MmqrBooking } from '@/components/mmqr-booking';
import { MmqrPanel } from '@/components/mmqr-panel';
import { NotifyChannelsPanel } from '@/components/notify-channels-panel';
import { OpsPanel } from '@/components/ops-panel';
import { bookingsRes, cancellationsRes } from '@/components/ws/bookings';
import { homestaysRes, PackagesPage, providersRes, tripsRes } from '@/components/ws/catalog';
import type { Ws } from '@/components/ws/context';
import { customersRes } from '@/components/ws/customers';
import { PriceAlerts, PromotionsPage, reviewsRes, SupportPage } from '@/components/ws/engage';
import { Commissions, FinancePage, invoicesRes } from '@/components/ws/finance';
import { paymentsRes, reconcileRes } from '@/components/ws/finance-res';
import { driversRes, GuidesPage, SchedulesPage, transfersRes, TransportPage } from '@/components/ws/ops';
import { Insights, Reports, schedulesRes } from '@/components/ws/reports';
import { ResourceView } from '@/components/ws/resource';
import { Modal } from '@/components/ws/ui';
import type { NavSectionId } from '../types/admin';

export type Extra = { id: string; label: string; render: (ws: Ws) => ReactNode };

export const EXTRAS: Partial<Record<NavSectionId, Extra[]>> = {
  customers: [
    { id: 'loyalty', label: 'Loyalty & Redemptions', render: (ws) => (
      <GuestsPanel guests={ws.m.s.customers} bookings={ws.m.s.bookings} redemptions={ws.m.s.redemptions} readOnly={!ws.can('customers')} onChanged={() => void ws.reload()}
        onOpenInquiriesForEmail={(q) => ws.go({ module: 'bookings', q })} onOpenInquiry={(id) => ws.go({ module: 'bookings', id })} />
    ) },
    { id: 'records', label: 'Import & Full Profiles', render: (ws) => <ResourceView res={customersRes(ws)} /> },
  ],
  homestays: [
    { id: 'providers', label: 'Owners & Providers', render: (ws) => <ResourceView res={providersRes(ws)} /> },
    { id: 'records', label: 'Translations, Import & Details', render: (ws) => <ResourceView res={homestaysRes(ws)} /> },
  ],
  rooms: [
    { id: 'calendar', label: 'Availability Calendar', render: (ws) => {
      const { m } = ws;
      return <OpsPanel blocks={m.s.blocks} bookings={m.s.bookings} stays={m.s.homestays} packages={m.s.packages} labels={m.labels}
        readOnly={!ws.can('rooms')} onChanged={() => void ws.reload()} onOpenInquiry={(id) => ws.go({ module: 'bookings', id })} />;
    } },
  ],
  'trip-packages': [
    { id: 'providers', label: 'Tour Operators', render: (ws) => <ResourceView res={providersRes(ws, 'packages')} /> },
    { id: 'records', label: 'Combos, Translations & Import', render: (ws) => {
      const res = tripsRes(ws);
      res.rows = res.rows.map((r) => ({ ...r, hub: r.core.baseCity ?? '' }));
      return <ResourceView res={res} />;
    } },
  ],
  transportation: [
    { id: 'drivers', label: 'Drivers', render: (ws) => <ResourceView res={driversRes(ws)} /> },
    { id: 'transfers', label: 'All Transfers', render: (ws) => <ResourceView res={transfersRes(ws)} /> },
  ],
  bookings: [
    { id: 'records', label: 'Deposits, Chat & Full Records', render: (ws) => <ResourceView res={bookingsRes(ws)} /> },
    { id: 'cancellations', label: 'Cancellation Requests', render: (ws) => <ResourceView res={cancellationsRes(ws)} /> },
  ],
  payments: [
    { id: 'payments', label: 'Payment Ledger', render: (ws) => <ResourceView res={paymentsRes(ws)} /> },
    ...(MANUAL_PAYMENTS ? [{ id: 'mmqr', label: 'MMQR', render: (ws: Ws) => <MmqrPanel bookings={ws.m.s.bookings} readOnly={!ws.can('finance')} onOpenInquiry={ws.openLegacy} /> }] : []),
    { id: 'credits', label: 'Credits', render: (ws) => <CreditsPanel readOnly={!ws.can('finance')} onChanged={() => void ws.reload()} /> },
    { id: 'commission', label: 'Commission', render: () => <Commissions /> },
    { id: 'invoices', label: 'Issued Invoices', render: (ws) => <ResourceView res={invoicesRes(ws)} /> },
    { id: 'reconcile', label: 'Statement Reconciliation', render: (ws) => <ResourceView res={reconcileRes(ws)} /> },
  ],
  reviews: [{ id: 'records', label: 'Add & Edit Reviews', render: (ws) => <ResourceView res={reviewsRes(ws)} /> }],
  promotions: [{ id: 'alerts', label: 'Price Alerts', render: () => <PriceAlerts /> }],
  reports: [
    { id: 'reports', label: 'Report Builder', render: () => <Reports /> },
    { id: 'scheduled', label: 'Scheduled Reports', render: (ws) => <ResourceView res={schedulesRes(ws)} /> },
    { id: 'insights', label: 'Inquiry Insights', render: () => <Insights /> },
  ],
  settings: [
    { id: 'alerts', label: 'Travel Alerts', render: (ws) => <AlertsPanel readOnly={!ws.can('settings')} /> },
    { id: 'channels', label: 'Notification Channels', render: () => <NotifyChannelsPanel /> },
  ],
};

// Reviews in place, because the booking drawer is read-only for the finance role.
const MMQR_REVIEW: Extra = { id: 'mmqr', label: 'MMQR', render: (ws) => (
  <MmqrPanel reviewOnly bookings={ws.m.s.bookings} readOnly={!ws.can('finance')} onOpenInquiry={(id) => {
    const b = ws.m.bookingById.get(id);
    if (b) ws.modal((close) => (
      <Modal title={`MMQR proof · ${b.name}`} onClose={close}>
        <MmqrBooking booking={b.core} readOnly={!ws.can('finance')} disabled={false} onBookingUpdated={() => { close(); ws.toast('MMQR proof reviewed'); void ws.reload(); }} />
      </Modal>
    ));
  }} />
) };

/** Tabs for a section. With manual payments off, MMQR appears only while an earlier proof awaits review. */
export function useExtras(section: NavSectionId, ws: Ws): Extra[] {
  const [pending, setPending] = useState(false);
  const check = !MANUAL_PAYMENTS && section === 'payments' && ws.sees('finance');
  const bookings = ws.m.s.bookings;
  useEffect(() => {
    if (!check) return;
    let live = true;
    // Once shown, the tab stays for this visit so it does not vanish after the last review.
    fetchMmqrPayments().then((rows) => { if (live && rows.some((p) => p.status === 'review')) setPending(true); }).catch(() => {});
    return () => { live = false; };
  }, [check, bookings]);
  const tabs = EXTRAS[section] ?? [];
  return check && pending ? [...tabs.slice(0, 1), MMQR_REVIEW, ...tabs.slice(1)] : tabs;
}

const LINKED: Partial<Record<NavSectionId, () => ReactNode>> = {
  'trip-packages': PackagesPage, 'trip-schedules': SchedulesPage,
  'tour-guides': GuidesPage, transportation: TransportPage, payments: FinancePage, promotions: PromotionsPage, support: SupportPage,
};

/** Record links from the embedded tools open the full record view, which understands those links. */
export function linkedExtra(section: NavSectionId, ws: Ws): Extra | null {
  const { id, q, create, filter, tab } = ws.nav;
  if (!id && !q && !create && !filter) return null;
  if ((EXTRAS[section] ?? []).some((x) => x.id === tab)) return null;
  if (section === 'reviews') return { id: 'linked', label: 'Linked Record', render: (w) => <ResourceView res={reviewsRes(w)} /> };
  const Page = LINKED[section];
  return Page ? { id: 'linked', label: 'Linked Record', render: () => <Page /> } : null;
}
