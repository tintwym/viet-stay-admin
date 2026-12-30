"use client";

import { useEffect, useState } from "react";

const SPLASH_KEY = "anviet-admin-splash-seen";

export function BrandSplash() {
  const [visible, setVisible] = useState(true);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const seen = sessionStorage.getItem(SPLASH_KEY);
    const minMs = seen ? 400 : 800;
    const finish = () => {
      setLeaving(true);
      window.setTimeout(() => {
        setVisible(false);
        sessionStorage.setItem(SPLASH_KEY, "1");
      }, 280);
    };
    const timer = window.setTimeout(finish, minMs);
    const max = window.setTimeout(finish, 1800);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(max);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[var(--jade-deep)] transition-opacity duration-300 ${
        leaving ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      role="status"
      aria-label="Loading An Việt Admin"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background:
            "radial-gradient(ellipse 70% 45% at 50% 30%, #2f8a6688 0%, transparent 60%)",
        }}
        aria-hidden
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/anviet/app-icon.png"
        alt=""
        width={88}
        height={88}
        className="relative rounded-[22%] object-cover"
        style={{ animation: "admin-brand-pulse 1.4s ease-in-out infinite" }}
      />
      <p className="relative mt-5 font-[family-name:var(--font-display),serif] text-3xl text-white">
        An Việt
      </p>
      <p className="relative mt-1 text-xs tracking-[0.16em] text-white/45 uppercase">
        Admin panel
      </p>
      <style>{`
        @keyframes admin-brand-pulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.04); opacity: 0.88; }
        }
      `}</style>
    </div>
  );
}