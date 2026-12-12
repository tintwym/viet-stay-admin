"use client";

import { useEffect, useId, useRef } from "react";
import { CalendarDays, Sparkles, User, X } from "lucide-react";
import { PlanDayCards } from "@/components/plan-day-cards";
import { formatDateRange, formatWhen } from "@/lib/format";
import { adminCopy } from "@/lib/ui-copy";
import { planSummaryEn, type TripPlanRow } from "@/lib/trip-plan-types";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function PlanDrawer({
  plan,
  relatedInquiryIds,
  onClose,
  onOpenGuest,
  onOpenInquiry,
}: {
  plan: TripPlanRow | null;
  relatedInquiryIds: string[];
  onClose: () => void;
  onOpenGuest?: (userId: string) => void;
  onOpenInquiry?: (inquiryId: string) => void;
}) {
  const open = plan != null;
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  useBodyScrollLock(open);

  useEffect(() => {
    if (open) {
      restoreFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const t = window.setTimeout(() => closeBtnRef.current?.focus(), 0);
      return () => window.clearTimeout(t);
    }
    restoreFocusRef.current?.focus();
    restoreFocusRef.current = null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trapRoot = panelRef.current;
    if (!trapRoot) return;
    const root = trapRoot;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const nodes = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null,
      );
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const source = plan?.source ?? "—";
  const isGemini = source === "gemini";

  return (
    <>
      <div
        className={`fixed inset-0 z-40 bg-[var(--jade-deep)]/30 transition ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={adminCopy.planDetailAria}
        aria-labelledby={titleId}
        aria-hidden={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-[var(--line)] bg-[color-mix(in_oklab,var(--mist)_35%,white)] shadow-[-24px_0_60px_-28px_rgba(18,63,54,0.45)] transition-transform duration-200 ${
          open ? "translate-x-0" : "translate-x-full pointer-events-none"
        }`}
      >
        {plan ? (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] bg-white/80 px-5 py-4 backdrop-blur">
              <div className="min-w-0">
                <p
                  id={titleId}
                  className="font-[family-name:var(--font-display),serif] text-2xl text-[var(--jade-deep)]"
                >
                  {planSummaryEn(plan)}
                </p>
                <p className="mt-1 text-xs text-[var(--ink-soft)]">
                  {plan.createdAt ? formatWhen(plan.createdAt) : "—"}
                  {plan.id ? ` · ${plan.id}` : ""}
                </p>
                <div className="mt-2">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      isGemini
                        ? "bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]"
                        : "bg-[var(--mist-deep)] text-[var(--ink-soft)]"
                    }`}
                  >
                    {source}
                  </span>
                </div>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={onClose}
                className="admin-icon-btn"
                aria-label={adminCopy.closeAria}
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4">
                <p className="admin-meta">{adminCopy.planEstimateLabel}</p>
                <p className="mt-1 font-[family-name:var(--font-display),serif] text-2xl text-[var(--jade-deep)]">
                  {plan.estimatedUsd != null ? `$${plan.estimatedUsd}` : "—"}
                </p>
              </div>

              {plan.checkIn && plan.checkOut ? (
                <p className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-soft)]">
                  <CalendarDays className="size-3.5" aria-hidden />
                  {formatDateRange(plan.checkIn, plan.checkOut)}
                  {plan.guests != null ? ` · ${plan.guests} guests` : ""}
                </p>
              ) : null}

              {plan.interests && plan.interests.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {plan.interests.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-[var(--mist)] px-2 py-0.5 text-[11px] text-[var(--ink-soft)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}

              {(plan.userId || relatedInquiryIds.length > 0) && (
                <div className="rounded-xl border border-[var(--line)] bg-white/80 p-4 space-y-2">
                  <p className="admin-meta">{adminCopy.planLinksSection}</p>
                  {plan.userId && onOpenGuest ? (
                    <button
                      type="button"
                      className="admin-btn admin-btn-ghost w-full justify-start text-left"
                      onClick={() => onOpenGuest(plan.userId!)}
                    >
                      <User className="size-4 shrink-0" aria-hidden />
                      {adminCopy.viewGuestAccount(plan.userId)}
                    </button>
                  ) : null}
                  {relatedInquiryIds.map((id) =>
                    onOpenInquiry ? (
                      <button
                        key={id}
                        type="button"
                        className="admin-btn admin-btn-ghost w-full justify-start text-left"
                        onClick={() => onOpenInquiry(id)}
                      >
                        <Sparkles className="size-4 shrink-0" aria-hidden />
                        {adminCopy.viewInquiry(id)}
                      </button>
                    ) : null,
                  )}
                </div>
              )}

              {plan.notes ? (
                <div className="rounded-xl border border-[var(--line)] bg-white p-4">
                  <p className="admin-meta">{adminCopy.planGuestNotes}</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{plan.notes}</p>
                </div>
              ) : null}

              <div>
                <p className="admin-meta mb-3">{adminCopy.planItinerarySection}</p>
                <PlanDayCards days={plan.days ?? []} />
              </div>

              {plan.disclaimer?.en ? (
                <p className="text-xs leading-relaxed text-[var(--ink-soft)]">{plan.disclaimer.en}</p>
              ) : null}
            </div>
          </>
        ) : null}
      </aside>
    </>
  );
}