"use client";

import { FormEvent, useEffect } from "react";
import { CheckCircle2, Inbox, Loader2, Sparkles } from "lucide-react";
import { wakeApi } from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";

export function LoginScreen({
  email,
  password,
  error,
  loading,
  statusHint,
  onEmailChange,
  onPasswordChange,
  onSubmit,
}: {
  email: string;
  password: string;
  error: string | null;
  loading: boolean;
  statusHint?: string | null;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  useEffect(() => {
    wakeApi();
  }, []);

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
      <aside className="relative hidden overflow-hidden bg-[var(--jade-deep)] px-12 py-14 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 80% 55% at 12% 8%, #2f8a6888 0%, transparent 55%), radial-gradient(ellipse 45% 35% at 100% 100%, #ca8a2c44 0%, transparent 50%)",
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage: "url(/brand/splash.png)",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
          aria-hidden
        />

        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/mark-on-dark.png"
            alt=""
            width={88}
            height={88}
            className="object-contain"
          />
          <p className="mt-6 font-[family-name:var(--font-display),serif] text-6xl tracking-tight">
            An Việt
          </p>
          <p className="mt-3 max-w-md text-base leading-relaxed text-white/70">
            Host console for inquiries, confirmed stays, loyalty points, and trip plans.
          </p>
        </div>

        <ul className="relative space-y-4 text-sm text-white/75">
          <li className="flex gap-3">
            <Inbox className="mt-0.5 size-4 text-[var(--lantern)]" aria-hidden />
            Triage new inquiries in one queue
          </li>
          <li className="flex gap-3">
            <CheckCircle2 className="mt-0.5 size-4 text-[var(--lantern)]" aria-hidden />
            Confirm nights and keep calendars accurate
          </li>
          <li className="flex gap-3">
            <Sparkles className="mt-0.5 size-4 text-[var(--lantern)]" aria-hidden />
            Watch AI itinerary requests and guest points
          </li>
        </ul>
      </aside>

      <main className="relative flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/mark.png" alt="" width={44} height={44} className="object-contain" />
            <p className="font-[family-name:var(--font-display),serif] text-4xl text-[var(--jade-deep)]">
              An Việt
            </p>
          </div>

          <p className="admin-meta">Host access</p>
          <h1 className="mt-2 font-[family-name:var(--font-display),serif] text-3xl tracking-tight text-[var(--jade-deep)]">
            Sign in
          </h1>
          <p className="mt-2 text-sm text-[var(--ink-soft)]">
            Use the admin password from your backend environment. First login after idle
            may take up to a minute while the API wakes on Render.
          </p>

          <form onSubmit={onSubmit} className="mt-8 space-y-4">
            <label className="block text-sm font-medium text-[var(--ink)]">
              {adminCopy.loginEmailLabel}
              <input
                type="email"
                value={email}
                onChange={(e) => onEmailChange(e.target.value)}
                autoComplete="username"
                className="admin-input mt-1.5"
                placeholder="ops@example.com"
              />
              <span className="mt-1 block text-xs font-normal text-[var(--ink-soft)]">
                {adminCopy.loginEmailHint}
              </span>
            </label>
            <label className="block text-sm font-medium text-[var(--ink)]">
              {adminCopy.loginPasswordLabel}
              <input
                type="password"
                value={password}
                onChange={(e) => onPasswordChange(e.target.value)}
                autoComplete="current-password"
                className="admin-input mt-1.5"
                required
              />
            </label>
            {error ? (
              <p className="text-sm text-red-700" role="alert">
                {error}
              </p>
            ) : null}
            {loading && statusHint ? (
              <p className="text-sm text-[var(--ink-soft)]" role="status">
                {statusHint}
              </p>
            ) : null}
            <button type="submit" disabled={loading} className="admin-btn admin-btn-primary w-full">
              {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {loading ? statusHint ?? "Signing in…" : "Open console"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
