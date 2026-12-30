import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Send, X } from 'lucide-react';
import { useAdminStore } from '../context/AdminStoreContext';
import type { NavSectionId } from '../types/admin';
import { formatCurrency } from '../utils/csv';
import { call, errText } from '@/lib/ws/core';

const anvietLogoUrl = '/images/panel/anviet_logo_white.jpg';
let saved: ChatMessage[] = [];

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  isError?: boolean;
}

const STARTER_PROMPTS = [
  'Summarize pending approvals and urgent support tickets',
  'Give a quick booking and revenue health brief',
  'List upcoming trip departures and remaining seats',
  'Draft a polite customer reply for a booking refund request',
];

export function AdminChatbot({ activeSection }: { activeSection: NavSectionId }) {
  const { state, activeRole, metrics, ws, canOpen } = useAdminStore();
  const aiOn = !!ws.m.s.integrations.gemini;
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>(saved);
  useEffect(() => { saved = messages; }, [messages]);
  const [isStreaming, setIsStreaming] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open]);

  const workspaceContext = useMemo(() => {
    const currency = state.settings.currency;
    const pendingHomestays = state.homestays
      .filter((h) => h.approvalStatus === 'Pending Approval')
      .map((h) => `${h.id} (${h.name}, ${h.location})`);
    const pendingTrips = state.tripPackages
      .filter((p) => p.approvalStatus === 'Pending Approval')
      .map((p) => `${p.id} (${p.title})`);
    const pendingGuides = state.tourGuides
      .filter((g) => g.status === 'Pending Approval' || g.verification?.status === 'Pending')
      .map((g) => `${g.id} (${g.fullName})`);

    const openTickets = state.supportTickets
      .filter((t) => t.status !== 'Resolved')
      .slice(0, 6)
      .map(
        (t) =>
          `${t.id} [${t.priority}/${t.status}] ${t.category}: ${t.subject}`,
      );

    const upcomingSchedules = state.tripSchedules
      .filter((s) => ['Scheduled', 'Full', 'Ongoing', 'Upcoming'].includes(s.status))
      .slice(0, 6)
      .map(
        (s) =>
          `${s.id} ${s.packageTitle} (${s.departureDate} · ${s.bookedSeats}/${s.totalSeats} seats · Guide: ${s.guideName})`,
      );

    const recentBookings = state.bookings
      .slice(0, 6)
      .map(
        (b) =>
          `${b.id} · ${b.itemName} · ${formatCurrency(b.totalAmount, currency)} · ${b.status}/${b.paymentStatus}`,
      );

    const activePromos = state.promotions
      .filter((p) => p.status === 'Active')
      .map((p) => `${p.code} (${p.title}, ${p.usedCount}/${p.maxUses} used)`);

    return [
      `Organization: ${state.settings.companyName}`,
      `Current Screen: ${activeSection}`,
      `Signed-in Role: ${activeRole}`,
      `Display Currency: ${currency}`,
      `Maintenance Mode: ${state.settings.maintenanceMode ? 'ACTIVE' : 'Normal'}`,
      `KPIs: Customers=${metrics.totalCustomers} (${metrics.activeCustomers} active), Homestays=${metrics.totalHomestays} (${metrics.approvedHomestays} approved), Rooms=${metrics.availableRooms}/${metrics.totalRooms} available (${metrics.occupancyRate}% occupied), Active Packages=${metrics.activePackages}, Bookings=${metrics.totalBookings} (Pending=${metrics.pendingBookings}, Confirmed=${metrics.confirmedBookings}, Cancelled=${metrics.cancelledBookings}), Monthly Revenue=${formatCurrency(metrics.monthlyRevenue, currency)}, Pending Approvals=${metrics.pendingApprovalsCount}`,
      `Pending Homestay Approvals: ${pendingHomestays.length ? pendingHomestays.join('; ') : 'None'}`,
      `Pending Trip Approvals: ${pendingTrips.length ? pendingTrips.join('; ') : 'None'}`,
      `Pending Guide Verifications: ${pendingGuides.length ? pendingGuides.join('; ') : 'None'}`,
      `Open Support Tickets: ${openTickets.length ? openTickets.join(' | ') : 'None'}`,
      `Upcoming Schedules: ${upcomingSchedules.length ? upcomingSchedules.join(' | ') : 'None'}`,
      `Recent Bookings: ${recentBookings.length ? recentBookings.join(' | ') : 'None'}`,
      `Active Promotions: ${activePromos.length ? activePromos.join('; ') : 'None'}`,
    ].join('\n');
  }, [state, activeRole, activeSection, metrics]);

  const sendMessage = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || isStreaming) return;

    const userMsg: ChatMessage = {
      id: `USR-${Date.now()}`,
      role: 'user',
      text: clean,
    };
    const assistantId = `AST-${Date.now() + 1}`;
    const placeholderAssistant: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      text: '',
    };

    const historyPayload = messages
      .filter((m) => !m.isError && m.text.trim())
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg, placeholderAssistant]);
    setInput('');
    setIsStreaming(true);

    const reply = (text: string, isError = false) => setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, text, isError } : m)));
    const local = () => {
      const q = clean.toLowerCase();
      const cur = state.settings.currency;
      const bullets = (title: string, rows: string[]) => `${title}\n${rows.length ? rows.slice(0, 8).map((r) => `- ${r}`).join('\n') : '- None'}`;
      if (/draft|reply|write/.test(q)) return 'Drafting replies needs the AI assistant. Set GEMINI_API_KEY on the server to turn it on.';
      if (/approv|ticket|support|urgent/.test(q)) return [
        bullets('Pending approvals', [...state.homestays.filter((h) => h.approvalStatus === 'Pending Approval').map((h) => `Homestay: ${h.name}`), ...state.tripPackages.filter((p) => p.approvalStatus === 'Pending Approval').map((p) => `Trip: ${p.title}`), ...state.tourGuides.filter((g) => g.verification?.status === 'Pending').map((g) => `Guide: ${g.fullName}`)]),
        bullets('Open support tickets', state.supportTickets.filter((t) => t.status !== 'Resolved').sort((a, b) => Number(b.priority === 'Urgent') - Number(a.priority === 'Urgent')).map((t) => `[${t.priority}] ${t.subject}`)),
      ].join('\n\n');
      if (/depart|schedul|seat|upcoming|trip/.test(q)) return bullets('Upcoming departures', state.tripSchedules.filter((s) => ['Scheduled', 'Full', 'Ongoing'].includes(s.status)).map((s) => `${s.departureDate} · ${s.packageTitle} · ${Math.max(0, s.totalSeats - s.bookedSeats)} seats left`));
      if (/promo|coupon/.test(q)) return bullets('Active promotions', state.promotions.filter((p) => p.status === 'Active').map((p) => `${p.code} · ${p.usedCount}/${p.maxUses} used`));
      if (/book|revenue|sales|income|summar|brief|overview/.test(q)) return [
        `Bookings: ${metrics.totalBookings} total, ${metrics.pendingBookings} pending, ${metrics.confirmedBookings} confirmed, ${metrics.completedBookings} completed, ${metrics.cancelledBookings} cancelled.`,
        canOpen('payments') || canOpen('reports') ? `Net revenue: ${formatCurrency(metrics.dailyRevenue, cur)} today, ${formatCurrency(metrics.monthlyRevenue, cur)} this month, ${formatCurrency(metrics.totalRevenue, cur)} overall.` : '',
      ].filter(Boolean).join('\n');
      return 'I can summarize bookings and revenue, pending approvals, support tickets, upcoming departures, and promotions. Set GEMINI_API_KEY on the server for open-ended questions.';
    };
    try {
      if (!aiOn) reply(local());
      else reply((await call<{ reply: string }>('/assistant', 'POST', { message: clean, history: historyPayload, context: workspaceContext })).reply);
    } catch (err) {
      reply(`${errText(err)}.\n\n${local()}`);
    } finally {
      setIsStreaming(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const handleClear = () => {
    if (isStreaming) return;
    setMessages([]);
  };

  return (
    <>
      {/* Compact Logo Chat Trigger */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Operations Assistant"
          aria-label="Open operations assistant chat"
          className="fixed bottom-5 right-5 z-40 w-12 h-12 rounded-2xl overflow-hidden bg-white border border-slate-200 dark:border-slate-700 shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <img
            src={anvietLogoUrl}
            alt="AN VIET Operations Assistant"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </button>
      )}

      {/* Compact Docked Chat Panel */}
      {open && (
        <section
          aria-label="Operations Assistant Chat"
          className="fixed bottom-5 right-5 z-40 w-[340px] sm:w-[376px] max-w-[calc(100vw-2rem)] h-[440px] max-h-[calc(100vh-5rem)] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={anvietLogoUrl}
                alt="AN VIET"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-cover bg-white border border-slate-200 dark:border-slate-700 shrink-0"
              />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">
                  AN VIET Assistant
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {activeRole} · {state.settings.currency}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={isStreaming}
                  title="Clear conversation"
                  aria-label="Clear conversation"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close chat"
                aria-label="Close chat"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/40 dark:bg-slate-950/30"
          >
            {messages.length === 0 ? (
              <div className="space-y-4 py-2">
                <div className="p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Ask about live bookings, pending approvals, upcoming departures, support tickets, or draft guest responses.
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Suggested questions
                  </p>
                  <div className="space-y-1.5">
                    {STARTER_PROMPTS.slice(0, aiOn ? 4 : 3).map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendMessage(prompt)}
                        className="w-full text-left px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-teal-700 dark:hover:border-teal-500 hover:text-teal-800 dark:hover:text-teal-300 transition-colors cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] px-3.5 py-2.5 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-teal-800 text-white'
                        : msg.isError
                          ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {msg.text || (isStreaming && msg.role === 'assistant' ? 'Thinking...' : '')}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-end gap-2 shrink-0"
          >
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about bookings, approvals, drafts..."
              className="flex-1 resize-none px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700/30 focus:border-teal-700 max-h-24"
            />
            <button
              type="submit"
              disabled={!input.trim() || isStreaming}
              aria-label="Send message"
              className="p-2 rounded-lg bg-teal-800 hover:bg-teal-900 text-white disabled:opacity-40 transition-colors shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
