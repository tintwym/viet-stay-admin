"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Dropdown } from "@/components/ui/dropdown";
import { CheckCircle2, Send, XCircle } from "lucide-react";
import { InquiryDrawer } from "@/components/inquiry-drawer";
import { ApiError, deleteBooking, setAdminToken, updateBookingStatus } from "@/lib/api";
import { api, call, errText, fmtCompact, fmtMoney, label, rates, type Snapshot } from "@/lib/ws/core";
import { buildModel } from "@/lib/ws/model";
import Panel from "@/panel/App";
import { MODULE_OF, sectionOf } from "@/panel/data/map";
import type { NavSectionId } from "@/panel/types/admin";
import { WsContext, useWs, type MessageDraft, type Nav, type Ws } from "./context";
import { cx, Modal, Spinner } from "./ui";

const SECTIONS = Object.keys(MODULE_OF) as NavSectionId[];

function canSee(s: Snapshot, mod: string) {
  const see = (x: string) => !!s.permissions[x] && s.permissions[x] !== "none";
  if (mod === "documents") return ["homestays", "guides", "transport", "customers", "support", "finance"].some(see);
  return see(mod);
}

const KINDS: [string, string][] = [["confirmation", "Confirmation"], ["reminder", "Reminder"], ["payment", "Payment reminder"], ["cancellation", "Cancellation"]];
function Compose({ d, onClose }: { d: MessageDraft; onClose: () => void }) {
  const ws = useWs();
  const [subject, setSubject] = useState(d.subject ?? "");
  const [body, setBody] = useState(d.body ?? "");
  const [kind, setKind] = useState(d.kind ?? "message");
  const [channel, setChannel] = useState("both");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saved = ws.m.recs("templates");
  const fill = (t: string) => (t ?? "").replaceAll("{{name}}", d.to);
  const choose = async (v: string) => {
    if (!v) return;
    if (v.startsWith("k:")) {
      try { const p = await call(`/bookings/${d.bookingId}/preview?template=${v.slice(2)}`); setKind(v.slice(2)); setSubject(p.subject); setBody(p.body); } catch (e) { setError(errText(e)); }
      return;
    }
    const t = saved.find((x) => x.id === v);
    if (t) { if (t.subject) setSubject(fill(t.subject)); setBody(fill(t.body)); }
  };
  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const r = await api.send({ bookingId: d.bookingId, customerId: d.customerId, ticketId: d.ticketId, email: d.email, subject, body, kind, channel });
      await ws.reload();
      if (r.delivery === "not_delivered") ws.toast("Message saved but not delivered. Email is unavailable and the customer has no website inbox.", "error");
      else ws.toast(`Message sent by ${label(r.delivery).toLowerCase()}`);
      onClose();
    } catch (err) { setError(errText(err)); setBusy(false); }
  };
  const hasTemplates = (d.bookingId && ws.sees("bookings")) || saved.length;
  return (
    <Modal title={`Message ${d.to}`} onClose={onClose} width={620} footer={<>
      {error ? <p role="alert" className="mr-auto self-center text-sm text-red-600">{error}</p> : null}
      <button className="ws-btn" onClick={onClose}>Cancel</button>
      <button form="ws-compose" className="ws-btn ws-btn-primary" disabled={busy}>{busy ? <Spinner /> : <Send className="size-4" />}Send</button>
    </>}>
      <form id="ws-compose" onSubmit={send} className="space-y-3.5">
        <p className="text-sm text-muted">To: <b className="text-ink">{d.email || d.to}</b>{!ws.m.s.integrations.email ? " · Email is not configured, so only the website inbox will receive this." : ""}</p>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="ws-label" htmlFor="c-ch">Send via</label>
            <Dropdown id="c-ch" className="ws-input" value={channel} onChange={(e) => setChannel(e.target.value)}><option value="both">Email + website</option><option value="email">Email only</option><option value="website">Website only</option></Dropdown></div>
          {hasTemplates ? <div><label className="ws-label" htmlFor="c-t">Template</label>
            <Dropdown id="c-t" className="ws-input" defaultValue="" onChange={(e) => void choose(e.target.value)}>
              <option value="">Choose a template…</option>
              {d.bookingId && ws.sees("bookings") ? KINDS.map(([k, l]) => <option key={k} value={`k:${k}`}>{l}</option>) : null}
              {saved.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Dropdown></div> : null}
        </div>
        <div><label className="ws-label" htmlFor="c-s">Subject</label><input id="c-s" required maxLength={200} className="ws-input" value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
        <div><label className="ws-label" htmlFor="c-b">Message</label><textarea id="c-b" required maxLength={1900} rows={10} className="ws-input" value={body} onChange={(e) => setBody(e.target.value)} /></div>
      </form>
    </Modal>
  );
}

function Legacy({ id, onClose }: { id: string | null; onClose: () => void }) {
  const ws = useWs();
  const [busy, setBusy] = useState(false);
  const b = id ? ws.m.bookingById.get(id) : undefined;
  const ro = !ws.can("bookings");
  return (
    <div className="ws-overlay relative z-[55]">
      <InquiryDrawer inquiry={b?.core ?? null} labels={ws.m.labels} packages={ws.m.s.packages} readOnly={ro} saving={busy} deleting={busy} onClose={onClose}
        onStatusChange={async (bid, status, notes, channel, o) => { setBusy(true); await ws.run(() => updateBookingStatus(bid, status, notes, channel, o), "Booking updated"); setBusy(false); }}
        onDelete={ro ? undefined : async (bid) => { setBusy(true); if (await ws.run(() => deleteBooking(bid), "Booking deleted")) onClose(); setBusy(false); }}
        onGuestShareCreated={() => void ws.reload()} onAssignmentSaved={() => void ws.reload()}
        matchedGuestId={b?.customerId && ws.sees("customers") ? b.customerId : null}
        onOpenGuest={(g) => { onClose(); ws.go({ module: "customers", id: g }); }} />
    </div>
  );
}

let uiSeq = 0;

function Workspace({ snap, reload }: { snap: Snapshot; reload: () => Promise<void>; refreshing: boolean }) {
  const m = useMemo(() => buildModel(snap), [snap]);
  const [route, setRoute] = useState<{ nav: Nav; n: number }>(() => {
    const h = window.location.hash.slice(1);
    const mod = (MODULE_OF as Record<string, string>)[h] ?? h;
    const known = SECTIONS.map((x) => MODULE_OF[x]).filter((x) => canSee(snap, x));
    return { nav: { module: known.includes(mod) ? mod : known[0] ?? "dashboard" }, n: 0 };
  });
  const [toasts, setToasts] = useState<{ id: number; text: string; tone: string }[]>([]);
  const [modals, setModals] = useState<{ id: number; node: (close: () => void) => ReactNode }[]>([]);
  const [ask, setAsk] = useState<{ text: string; action: string; done: (v: boolean) => void } | null>(null);
  const [legacy, setLegacy] = useState<string | null>(null);

  const toast = useCallback((text: string, tone: "ok" | "error" = "ok") => {
    const id = ++uiSeq;
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 3200);
  }, []);
  const modal = useCallback((node: (close: () => void) => ReactNode) => { const id = ++uiSeq; setModals((x) => [...x, { id, node }]); }, []);
  const confirm = useCallback((text: string, action = "Confirm") => new Promise<boolean>((done) => setAsk({ text, action, done })), []);
  const run = useCallback(async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); await reload(); if (ok) toast(ok); return true; } catch (e) { toast(errText(e), "error"); await reload().catch(() => {}); return false; }
  }, [reload, toast]);
  const closeLegacy = useCallback(() => { setLegacy(null); void reload(); }, [reload]);

  const ws = useMemo<Ws>(() => {
    const r = rates(m.settings);
    const c = r[m.settings.currency] ? m.settings.currency : "USD";
    const cur = { code: c, rate: r[c] };
    return {
      m, nav: route.nav, reload, run, toast, confirm, modal, cur,
      go: (n) => {
        const nav = typeof n === "string" ? { module: n } : { ...n };
        if (nav.module === "approvals") nav.module = "dashboard";
        if (!canSee(snap, nav.module)) return toast("Your role cannot open that page", "error");
        setModals([]); setLegacy(null);
        setRoute((x) => ({ nav, n: x.n + 1 }));
        window.history.replaceState(null, "", `#${sectionOf(nav.module)}`);
        window.scrollTo(0, 0);
      },
      can: (x) => snap.permissions[x] === "edit",
      sees: (x) => canSee(snap, x),
      owner: snap.me.role === "owner",
      money: (v) => fmtMoney(v, cur),
      compact: (v) => fmtCompact(v, cur),
      compose: (d) => modal((close) => <Compose d={d} onClose={close} />),
      openLegacy: setLegacy,
    };
  }, [m, snap, route, reload, run, toast, confirm, modal]);
  const { go } = ws;
  const navigate = useCallback((s: NavSectionId) => go(MODULE_OF[s]), [go]);
  const answer = (v: boolean) => { ask?.done(v); setAsk(null); };

  return (
    <WsContext.Provider value={ws}>
      <Panel key={route.n} section={sectionOf(route.nav.module)} navigate={navigate} />
      <div className="ws-root ws-overlay">
        <Legacy id={legacy} onClose={closeLegacy} />
        <div className="relative z-[70]">
          {modals.map((x) => <Fragment key={x.id}>{x.node(() => setModals((all) => all.filter((y) => y.id !== x.id)))}</Fragment>)}
          {ask ? (
            <Modal title="Please confirm" width={440} onClose={() => answer(false)} footer={<><button className="ws-btn" onClick={() => answer(false)}>Cancel</button><button autoFocus className="ws-btn ws-btn-primary" onClick={() => answer(true)}>{ask.action}</button></>}>
              <p className="text-sm">{ask.text}</p>
            </Modal>
          ) : null}
        </div>
      </div>
      <div aria-live="polite" className="pointer-events-none fixed top-12 right-4 z-[90] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} role={t.tone === "error" ? "alert" : "status"} className={cx("ws-in flex items-start gap-2.5 rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg", t.tone === "error" ? "bg-rose-700" : "bg-teal-800")}>
            {t.tone === "error" ? <XCircle className="mt-0.5 size-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0" />}{t.text}
          </div>
        ))}
      </div>
    </WsContext.Provider>
  );
}

export function AdminApp({ onExpired }: { onExpired: (msg: string) => void }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const seq = useRef(0);
  const expire = useRef(onExpired);
  useEffect(() => { expire.current = onExpired; });

  const reload = useCallback(async () => {
    const n = ++seq.current;
    setBusy(true);
    try {
      const s = await api.snapshot();
      if (n === seq.current) { setSnap(s); setError(""); }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { expire.current("Your session has expired. Please sign in again."); return; }
      if (n === seq.current) setError(errText(e));
    }
    if (n === seq.current) setBusy(false);
  }, []);

  useEffect(() => {
    const n = ++seq.current;
    api.snapshot().then((s) => { if (n === seq.current) { setSnap(s); setBusy(false); } }).catch((e) => {
      if (e instanceof ApiError && e.status === 401) return expire.current("Your session has expired. Please sign in again.");
      if (n === seq.current) { setError(errText(e)); setBusy(false); }
    });
    const t = setInterval(() => { if (document.visibilityState === "visible") void reload(); }, 120000);
    return () => clearInterval(t);
  }, [reload]);

  if (snap) return <Workspace snap={snap} reload={reload} refreshing={busy} />;
  return (
    <div className="ws-root flex min-h-screen flex-col items-center justify-center gap-4 bg-white text-sm text-muted">
      <img src="/brand/anviet/logo-full.png" alt="An Việt" className="w-64" />
      {error ? (
        <>
          <p role="alert" className="text-red-600">{error}</p>
          <div className="flex gap-2"><button className="ws-btn ws-btn-primary" onClick={() => void reload()}>Try again</button><button className="ws-btn" onClick={() => setAdminToken(null)}>Sign out</button></div>
        </>
      ) : <p className="flex items-center gap-2"><Spinner />Loading admin panel…</p>}
    </div>
  );
}
