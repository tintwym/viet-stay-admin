"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import type { AdminBooking, CalendarBlock, TravelPackage } from "@/lib/api";
import { primaryStaySlugFromSelection } from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function CalendarDayPanel({
  dayIso,
  dayLabel,
  blocks,
  bookings,
  labels,
  packages = [],
  onClose,
  onSelectBooking,
}: {
  dayIso: string | null;
  dayLabel: string;
  blocks: CalendarBlock[];
  bookings: AdminBooking[];
  labels: Record<string, string>;
  packages?: TravelPackage[];
  onClose: () => void;
  onSelectBooking?: (id: string) => void;
}) {
  const open = dayIso != null;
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

  const empty = blocks.length === 0 && bookings.length === 0;

  return (
    <>
      <div
        className={`fixed inset-0 z-30 bg-[var(--jade-deep)]/20 transition md:hidden ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={adminCopy.calendarDayAria}
        aria-labelledby={titleId}
        aria-hidden={!open}
        className={`z-30 flex flex-col border-[var(--line)] bg-[color-mix(in_oklab,var(--mist)_35%,white)] transition duration-200 ${
          open ? "" : "pointer-events-none"
        } fixed inset-x-0 bottom-0 max-h-[min(70vh,28rem)] rounded-t-2xl border-t shadow-[0_-12px_40px_-16px_rgba(18,63,54,0.35)] md:fixed md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-full md:max-w-sm md:rounded-none md:rounded-l-2xl md:border md:border-l md:shadow-[-16px_0_48px_-20px_rgba(18,63,54,0.35)] ${
          open
            ? "translate-y-0 md:translate-x-0"
            : "translate-y-full md:translate-y-0 md:translate-x-full"
        }`}
      >
        {dayIso ? (
          <>
            <div
              className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[var(--line)] md:hidden"
              aria-hidden
            />
            <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] bg-white/80 px-4 py-3 backdrop-blur md:px-5 md:py-4">
              <div>
                <p
                  id={titleId}
                  className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]"
                >
                  {adminCopy.calendarDayTitle(dayLabel)}
                </p>
                <p className="text-xs text-[var(--ink-soft)]">{dayIso}</p>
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
            <div className="flex-1 overflow-y-auto px-4 py-4 md:px-5">
              {empty ? (
                <p className="text-sm text-[var(--ink-soft)]">{adminCopy.calendarDayEmpty}</p>
              ) : (
                <div className="space-y-5">
                  {blocks.length > 0 ? (
                    <section>
                      <h3 className="admin-meta">{adminCopy.calendarBlocksHeading(blocks.length)}</h3>
                      <ul className="mt-2 space-y-2">
                        {blocks.map((block) => {
                          const stayTitle =
                            labels[`homestay:${block.slug}`] || block.slug;
                          return (
                          <li
                            key={block.id}
                            className="rounded-xl border border-[color-mix(in_oklab,var(--lantern)_30%,transparent)] bg-[color-mix(in_oklab,var(--lantern)_10%,white)] px-3 py-2.5 text-sm"
                          >
                            <p className="font-medium text-[var(--ink)]">{stayTitle}</p>
                            <p className="text-xs text-[var(--ink-soft)]">
                              {block.slug} · {block.start} → {block.end}
                              {block.reason ? ` · ${block.reason}` : ""}
                            </p>
                          </li>
                          );
                        })}
                      </ul>
                    </section>
                  ) : null}
                  {bookings.length > 0 ? (
                    <section>
                      <h3 className="admin-meta">{adminCopy.calendarStaysHeading(bookings.length)}</h3>
                      <ul className="mt-2 space-y-2">
                        {bookings.map((booking) => {
                          const selectionLabel =
                            (booking.selection && labels[booking.selection]) ||
                            booking.selection ||
                            booking.interest;
                          const staySlug = primaryStaySlugFromSelection(
                            booking.selection,
                            packages,
                          );
                          return (
                            <li key={booking.id}>
                              <button
                                type="button"
                                className="w-full rounded-xl border border-[color-mix(in_oklab,var(--jade)_30%,transparent)] bg-[color-mix(in_oklab,var(--jade)_8%,white)] px-3 py-2.5 text-left text-sm transition hover:bg-[color-mix(in_oklab,var(--jade)_14%,white)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--focus)]"
                                onClick={() => onSelectBooking?.(booking.id)}
                              >
                                <p className="font-medium text-[var(--ink)]">{booking.name}</p>
                                <p className="text-xs text-[var(--ink-soft)]">
                                  {selectionLabel}
                                  {staySlug ? ` · ${staySlug}` : ""}
                                </p>
                                <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                                  {booking.checkIn} → {booking.checkOut}
                                </p>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ) : null}
                </div>
              )}
            </div>
          </>
        ) : null}
      </aside>
    </>
  );
}