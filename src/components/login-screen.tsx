"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Inbox,
  Loader2,
  Sparkles,
} from "lucide-react";
import { wakeApi } from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";
import { CONTACT } from "@/lib/contact";

const REMEMBER_KEY = "anviet.admin.rememberEmail";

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
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);

  useEffect(() => {
    wakeApi();
    try {
      const saved = window.localStorage.getItem(REMEMBER_KEY);
      if (saved) {
        onEmailChange(saved);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- read from browser storage after hydration
        setRemember(true);
      }
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate once
  }, []);

  function handleSubmit(event: FormEvent) {
    try {
      if (remember && email.trim()) {
        window.localStorage.setItem(REMEMBER_KEY, email.trim());
      } else {
        window.localStorage.removeItem(REMEMBER_KEY);
      }
    } catch {
      /* ignore */
    }
    onSubmit(event);
  }

  return (
    <div className="grid min-h-screen min-w-[64rem] grid-cols-2">
      <aside className="relative flex flex-col justify-between overflow-hidden bg-[var(--jade-deep)] px-10 py-12 text-white xl:px-14 xl:py-14">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: "url(/images/login-hero.jpg)",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(165deg, rgba(12,42,34,0.72) 0%, rgba(12,42,34,0.55) 42%, rgba(12,42,34,0.88) 100%)",
          }}
          aria-hidden
        />
        <div className="admin-login-sheen pointer-events-none absolute inset-0" aria-hidden />

        <div className="relative admin-rise">
          <div className="inline-block rounded-2xl bg-white px-5 py-3 shadow-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/anviet/logo-full.png" alt="An Việt" width={300} height={100} className="object-contain" />
          </div>
          <p className="mt-8 font-[family-name:var(--font-display),serif] text-5xl leading-none tracking-tight">Admin Panel</p>
          <p className="mt-4 max-w-sm text-[0.98rem] leading-relaxed text-white/78">
            Manage homestays, trips, bookings, customers, and finance in one place.
          </p>
        </div>

        <div className="relative admin-rise-delay">
          <ul className="space-y-3.5 text-sm text-white/82">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-white/12 backdrop-blur-sm">
                <Inbox className="size-3.5 text-[var(--lantern)]" aria-hidden />
              </span>
              <span>Manage homestay and trip bookings</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-white/12 backdrop-blur-sm">
                <CheckCircle2 className="size-3.5 text-[var(--lantern)]" aria-hidden />
              </span>
              <span>Approve listings and plan trip schedules</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-white/12 backdrop-blur-sm">
                <Sparkles className="size-3.5 text-[var(--lantern)]" aria-hidden />
              </span>
              <span>Track payments, payouts, and reports</span>
            </li>
          </ul>
          <p className="mt-10 max-w-sm text-sm leading-relaxed text-white/55">
            Empowering host hospitality across Vietnam.
          </p>
        </div>
      </aside>

      <main className="relative flex flex-col bg-[color-mix(in_oklab,var(--mist)_55%,white)]">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "radial-gradient(ellipse 70% 50% at 85% 8%, color-mix(in oklab, var(--jade) 12%, transparent), transparent 55%), radial-gradient(ellipse 40% 30% at 10% 95%, color-mix(in oklab, var(--lantern) 10%, transparent), transparent 50%)",
          }}
          aria-hidden
        />

        <div className="relative flex flex-1 flex-col justify-center px-12 py-14 xl:px-16">
          <div className="mx-auto w-full max-w-[26rem] admin-rise-delay-2">
            <p className="text-[0.7rem] font-semibold tracking-[0.2em] text-[var(--jade)] uppercase">
              Host access
            </p>
            <h1 className="mt-3 font-[family-name:var(--font-display),serif] text-[2.15rem] leading-[1.05] tracking-tight text-[var(--jade-deep)]">
              Sign in to An Việt
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">
              Use your admin credentials. After idle, the API on Render may need a
              moment to wake.
            </p>

            <form
              onSubmit={handleSubmit}
              className="mt-8 space-y-5 rounded-[1.35rem] border border-[var(--line)] bg-white/90 p-7 shadow-[0_28px_70px_-40px_rgba(18,63,54,0.5)] backdrop-blur-sm"
            >
              <label className="block text-sm font-medium text-[var(--ink)]">
                {adminCopy.loginEmailLabel}
                <input
                  type="email"
                  value={email}
                  onChange={(e) => onEmailChange(e.target.value)}
                  autoComplete="username"
                  className="admin-input mt-2"
                  placeholder="ops@example.com"
                />
                <span className="mt-1.5 block text-xs font-normal leading-snug text-[var(--ink-soft)]">
                  {adminCopy.loginEmailHint}
                </span>
              </label>
              <label className="block text-sm font-medium text-[var(--ink)]">
                {adminCopy.loginPasswordLabel}
                <span className="relative mt-2 block">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => onPasswordChange(e.target.value)}
                    autoComplete="current-password"
                    className="admin-input pr-11"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((open) => !open)}
                    className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ink-soft)] transition hover:bg-[var(--mist)] hover:text-[var(--ink)]"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden />
                    ) : (
                      <Eye className="size-4" aria-hidden />
                    )}
                  </button>
                </span>
              </label>

              <div className="flex items-center justify-between gap-3 text-sm">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--ink-soft)]">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="size-4 rounded border-[var(--line)] text-[var(--jade)] accent-[var(--jade)]"
                  />
                  Remember me
                </label>
                <a
                  href={`mailto:${CONTACT.email}?subject=Admin%20password%20help`}
                  className="text-[var(--jade-deep)] underline-offset-2 hover:underline"
                >
                  Forgot password?
                </a>
              </div>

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
              <button
                type="submit"
                disabled={loading}
                className="admin-btn admin-btn-primary mt-1 h-11 w-full text-[0.9375rem]"
              >
                {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                {loading ? statusHint ?? "Signing in…" : "Open console →"}
              </button>
            </form>
          </div>
        </div>

        <div className="relative flex items-center justify-between gap-4 border-t border-[var(--line)] px-12 py-4 text-xs text-[var(--ink-soft)] xl:px-16">
          <a
            href={`mailto:${CONTACT.email}`}
            className="hover:text-[var(--jade-deep)]"
          >
            Need help? Contact host support
          </a>
          <span>An Việt Host Platform © 2026</span>
        </div>
      </main>
    </div>
  );
}
