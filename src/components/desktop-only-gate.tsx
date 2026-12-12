"use client";

import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";

const DESKTOP_MEDIA = "(min-width: 1024px)";

function subscribeWide(onStoreChange: () => void) {
  const mq = window.matchMedia(DESKTOP_MEDIA);
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
}

function isWideViewport() {
  return window.matchMedia(DESKTOP_MEDIA).matches;
}

/** Admin console is desktop-only (≥1024px). */
export function DesktopOnlyGate({ children }: { children: ReactNode }) {
  const wide = useSyncExternalStore(subscribeWide, isWideViewport, () => true);

  if (!wide) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--mist)] px-6 py-12">
        <div className="max-w-md text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/mark.png"
            alt=""
            width={56}
            height={56}
            className="mx-auto object-contain"
          />
          <p className="mt-6 font-[family-name:var(--font-display),serif] text-3xl text-[var(--jade-deep)]">
            An Việt Admin
          </p>
          <h1 className="mt-3 text-lg font-semibold text-[var(--ink)]">Desktop required</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-soft)]">
            The host console is built for laptop and desktop screens (1024px wide or
            larger). Open this page on a computer or widen your browser window.
          </p>
        </div>
      </div>
    );
  }

  return children;
}