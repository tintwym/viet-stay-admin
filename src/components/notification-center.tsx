"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { formatWhen } from "@/lib/format";
import {
  markAllInquiriesSeen,
  markInquirySeen,
  unseenInquiries,
  unseenInquiryCount,
} from "@/lib/inquiry-notifications";
import { adminCopy } from "@/lib/ui-copy";
import type { AdminBooking } from "@/lib/api";

export function NotificationCenter({
  bookings,
  onOpenInquiry,
}: {
  bookings: AdminBooking[];
  onOpenInquiry: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);

  const count = useMemo(() => unseenInquiryCount(bookings), [bookings, tick]);
  const items = useMemo(() => unseenInquiries(bookings), [bookings, tick]);

  useEffect(() => {
    if (!open) return;
    function onDocClick(event: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function handleOpenInquiry(id: string) {
    markInquirySeen(id);
    setTick((n) => n + 1);
    setOpen(false);
    onOpenInquiry(id);
  }

  function handleMarkAll() {
    markAllInquiriesSeen(bookings);
    setTick((n) => n + 1);
    setOpen(false);
  }

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="admin-btn admin-btn-ghost relative h-9 px-3"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={adminCopy.notificationsAria(count)}
      >
        <Bell className="size-4" aria-hidden />
        {count > 0 ? (
          <span className="absolute -top-0.5 -right-0.5 flex min-w-[1.1rem] items-center justify-center rounded-full bg-[var(--lantern)] px-1 text-[10px] font-bold text-[var(--jade-deep)]">
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={adminCopy.notificationsTitle}
          className="absolute top-full right-0 z-30 mt-2 w-[min(100vw-2rem,22rem)] overflow-hidden rounded-xl border border-[var(--line)] bg-white shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
            <p className="text-sm font-semibold text-[var(--ink)]">{adminCopy.notificationsTitle}</p>
            {count > 0 ? (
              <button
                type="button"
                onClick={handleMarkAll}
                className="rounded-md text-xs font-semibold text-[var(--jade)] hover:text-[var(--jade-deep)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--focus)]"
              >
                {adminCopy.notificationsMarkAll}
              </button>
            ) : null}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-[var(--ink-soft)]">{adminCopy.notificationsEmpty}</p>
          ) : (
            <ul className="max-h-72 overflow-y-auto overscroll-contain scroll-pb-2 divide-y divide-[var(--line)] pb-1">
              {items.slice(0, 12).map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleOpenInquiry(item.id)}
                    className="w-full px-4 py-3 text-left hover:bg-[var(--mist)]/60 focus-visible:outline-none focus-visible:bg-[var(--mist)]/80 focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-[var(--jade)]"
                  >
                    <p className="text-sm font-medium text-[var(--ink)]">{item.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
                      {formatWhen(item.createdAt)}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}