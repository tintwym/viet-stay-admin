'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useWs, type Ws } from '@/components/ws/context';
import { activeInvoice, bookingDoc, invoiceStale, issueInvoice } from '@/components/ws/shared';
import { setAdminToken } from '@/lib/api';
import { addDays, api, call, errText, fetchPrivateFile, rates, round2, sum, uploadFile } from '@/lib/ws/core';
import { buildActions, settingsPatch, uploaded, type Run } from '../data/actions';
import { adminName, mapState, MODULE_OF, privateId, privateUrl, ROLE } from '../data/map';
import type { AdminStoreState } from '../data/seedData';
import type { AdminPermissionKey, AdminRole, NavSectionId, SystemSettings } from '../types/admin';
import { bridge } from '../utils/csv';

function metricsOf(ws: Ws, state: AdminStoreState) {
  const { m } = ws;
  const count = <V,>(rows: V[], fn: (r: V) => boolean) => rows.filter(fn).length;
  const totalRooms = sum(m.homestays, (h) => h.totalRooms);
  const availableRooms = sum(m.homestays, (h) => h.available);
  const occupiedRooms = sum(m.homestays, (h) => h.occupied);
  const usable = sum(m.homestays, (h) => h.usable);
  const revenue = (prefix: string) => round2(
    sum(m.received.filter((p) => String(p.date).startsWith(prefix)), (p) => p.amount) -
    sum(m.refunds.filter((r) => r.status === 'completed' && String(r.refundedOn || r.date).startsWith(prefix)), (r) => r.amount),
  );
  return {
    totalCustomers: state.customers.length,
    activeCustomers: count(state.customers, (c) => c.status === 'Active'),
    newRegistrations30d: count(state.customers, (c) => c.registeredAt >= addDays(m.now, -30)),
    totalHomestays: state.homestays.length,
    approvedHomestays: count(state.homestays, (h) => h.approvalStatus === 'Approved' && h.propertyStatus === 'Active'),
    totalRooms, availableRooms, occupiedRooms,
    occupancyRate: usable > 0 ? Math.round((occupiedRooms / usable) * 100) : 0,
    activePackages: count(state.tripPackages, (p) => p.approvalStatus === 'Active'),
    upcomingTrips: count(state.tripSchedules, (s) => ['Scheduled', 'Full', 'Ongoing'].includes(s.status)),
    availableSeats: sum(state.tripSchedules.filter((s) => ['Scheduled', 'Full', 'Ongoing'].includes(s.status)), (s) => Math.max(0, s.totalSeats - s.bookedSeats)),
    totalBookings: state.bookings.length,
    pendingBookings: count(state.bookings, (b) => b.status === 'Pending'),
    confirmedBookings: count(state.bookings, (b) => b.status === 'Confirmed'),
    completedBookings: count(state.bookings, (b) => b.status === 'Completed'),
    cancelledBookings: count(state.bookings, (b) => b.status === 'Cancelled'),
    totalRevenue: revenue(''),
    monthlyRevenue: revenue(m.now.slice(0, 7)),
    dailyRevenue: revenue(m.now),
    yearlyRevenue: revenue(m.now.slice(0, 4)),
    pendingApprovalsCount: count(state.homestays, (h) => h.approvalStatus === 'Pending Approval') +
      count(state.tripPackages, (p) => p.approvalStatus === 'Pending Approval') +
      count(state.tourGuides, (g) => g.verification?.status === 'Pending'),
    unreadNotificationsCount: count(state.notifications, (n) => !n.read),
  };
}

type Store = ReturnType<typeof buildActions> & {
  ws: Ws;
  state: AdminStoreState;
  metrics: ReturnType<typeof metricsOf>;
  activeRole: AdminRole;
  adminName: string;
  section: NavSectionId;
  navigate: (s: NavSectionId) => void;
  canOpen: (s: NavSectionId) => boolean;
  saving: boolean;
  hasPermission: (p: AdminPermissionKey) => boolean;
  signOut: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  updateSettings: (p: Partial<SystemSettings>) => void;
  /** Uploads a file and resolves to its URL, or '' when the upload failed. */
  upload: (file: File, isPublic?: boolean) => Promise<string>;
  openFile: (url: string) => void;
  notify: (text: string, tone?: 'ok' | 'error') => void;
};

const Ctx = createContext<Store | null>(null);
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };

export function AdminStoreProvider({ children, section, navigate }: { children: ReactNode; section: NavSectionId; navigate: (s: NavSectionId) => void }) {
  const ws = useWs();
  const { m, toast, reload, confirm } = ws;
  const seenKey = `anviet-seen-${m.s.me.id}`;
  const [seen, setSeen] = useState<Set<string>>(() => { try { return new Set(JSON.parse(read(seenKey) ?? '[]')); } catch { return new Set(); } });
  const [dark, setDark] = useState(() => read('anviet-admin-dark') === '1');
  const [busy, setBusy] = useState(0);
  const [draft, setDraft] = useState<Partial<SystemSettings>>({});
  const pending = useRef<Partial<SystemSettings>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushes = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    return () => document.documentElement.classList.remove('dark');
  }, [dark]);

  const run = useCallback<Run>((fn, ok) => {
    setBusy((n) => n + 1);
    const job = queue.current.then(async () => {
      try {
        await fn();
        await reload();
        if (ok) toast(ok);
        return true;
      } catch (e) {
        toast(errText(e), 'error');
        await reload().catch(() => {});
        return false;
      } finally {
        setBusy((n) => n - 1);
      }
    });
    queue.current = job;
    return job;
  }, [reload, toast]);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = {};
    const body = settingsPatch(p);
    if (!Object.keys(body).length) return;
    const n = ++flushes.current;
    void run(() => api.patch('settings', 'global', body), 'Settings saved').then(() => {
      if (n === flushes.current && !Object.keys(pending.current).length) setDraft({});
    });
  }, [run]);
  useEffect(() => () => flush(), [flush]);

  const base = useMemo(() => mapState(m, dark, seen), [m, dark, seen]);
  const state = useMemo<AdminStoreState>(() => ({ ...base, settings: { ...base.settings, ...draft, darkMode: dark } }), [base, draft, dark]);

  useEffect(() => {
    bridge.rates = rates(m.settings);
    bridge.doc = (id, kind) => {
      const b = m.bookingById.get(id);
      if (!b) return;
      if (kind === 'confirmation') void bookingDoc(ws, b, 'Booking confirmation');
      else if (ws.can('bookings') || ws.can('finance')) void run(() => issueInvoice(ws, b), 'Invoice downloaded');
      else {
        const inv = activeInvoice(m, b.id);
        void bookingDoc(ws, b, 'Invoice', invoiceStale(inv, b) ? undefined : inv);
      }
    };
  }, [m, ws, run]);

  const latest = useRef(ws);
  useEffect(() => { latest.current = ws; }, [ws]);
  const actions = useMemo(() => {
    type A = ReturnType<typeof buildActions>;
    const build = (w: Ws, r: Run, ask: Parameters<typeof buildActions>[3]) => buildActions(w, w === ws ? base : mapState(w.m, false, new Set()), r, ask);
    const direct: Run = async (fn, ok) => { await fn(); if (ok) latest.current.toast(ok); return true; };
    // Each job runs against the newest data, so quick successive edits do not overwrite each other.
    const later = (k: keyof A, args: unknown[]): Run => () => run(async () => {
      const live = build(latest.current, direct, (_t, fn) => direct(fn)) as any;
      await live[k](...args);
    });
    const out = {} as any;
    const shell = build(ws, direct, (_t, fn) => direct(fn)) as any;
    for (const k of Object.keys(shell) as (keyof A)[]) {
      out[k] = k === 'quoteBooking' || k === 'checkCoupon' ? shell[k] : (...args: unknown[]) => {
        const exec = later(k, args);
        const first = buildActions(latest.current, base, exec, async (text, fn, ok, action = 'Delete') => ((await confirm(text, action)) ? exec(fn, ok) : false)) as any;
        return first[k](...args);
      };
    }
    return out as A;
  }, [ws, base, run, confirm]);
  const metrics = useMemo(() => metricsOf(ws, base), [ws, base]);

  const value = useMemo<Store>(() => {
    const mod = MODULE_OF[section];
    const mark = (ids: string[]) => {
      const next = new Set([...seen, ...ids]);
      setSeen(next);
      write(seenKey, JSON.stringify(Array.from(next).slice(-800)));
    };
    return {
      ...actions, ws, state, metrics, section, navigate,
      activeRole: ROLE.to(m.s.me.role),
      adminName: adminName(m.settings, m.s.me.id, m.s.me.email),
      canOpen: (s) => ws.sees(MODULE_OF[s]),
      saving: busy > 0,
      hasPermission: (p) => (p === 'finance' ? ws.can('finance') : p === 'settings' ? ws.owner : ws.can(mod)),
      signOut: () => {
        flush();
        void queue.current.then(() => call('/logout', 'POST').catch(() => null)).then(() => {
          window.history.replaceState(null, '', window.location.pathname);
          setAdminToken(null);
        });
      },
      markNotificationRead: (id) => mark([id]),
      markAllNotificationsRead: () => mark(base.notifications.map((n) => n.id)),
      updateSettings: ({ darkMode, ...rest }) => {
        if (darkMode !== undefined) { setDark(darkMode); write('anviet-admin-dark', darkMode ? '1' : '0'); }
        if (!Object.keys(rest).length) return;
        if (!ws.owner) return toast('Only owners can change these settings', 'error');
        pending.current = { ...pending.current, ...rest };
        setDraft((d) => ({ ...d, ...rest }));
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(flush, 700);
      },
      upload: async (file, isPublic = true) => {
        setBusy((n) => n + 1);
        try {
          const f = await uploadFile(file, mod, isPublic);
          uploaded.set(f.id, f);
          return isPublic ? f.url : privateUrl(f.id)!;
        } catch (e) {
          toast(errText(e), 'error');
          return '';
        } finally {
          setBusy((n) => n - 1);
        }
      },
      openFile: (url) => {
        const id = privateId(url);
        if (!id) { if (/^(https?:\/\/|\/)/.test(url)) window.open(url, '_blank', 'noopener'); return; }
        const w = window.open('', '_blank');
        fetchPrivateFile(id).then((blob) => {
          const u = URL.createObjectURL(blob);
          if (w) w.location.href = u;
          setTimeout(() => URL.revokeObjectURL(u), 60000);
        }).catch((e) => { w?.close(); toast(errText(e), 'error'); });
      },
      notify: toast,
    };
  }, [actions, ws, m, state, base, metrics, section, navigate, seen, seenKey, busy, flush, toast]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAdminStore() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAdminStore must be used inside AdminStoreProvider');
  return ctx;
}
