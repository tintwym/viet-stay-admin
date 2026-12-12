"use client";

import { FormEvent, useEffect, useState } from "react";
import { CheckCircle2, Eye, EyeOff, Inbox, Loader2, Sparkles } from "lucide-react";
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
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    wakeApi();
  }, []);

  return (
    <div className="grid min-h-screen min-w-[64rem] grid-cols-[minmax(22rem,1.12fr)_minmax(28rem,0.88fr)]">
      <aside className="relative flex flex-col justify-between overflow-hidden bg-[var(--jade-deep)] px-12 py-14 text-white xl:px-16 xl:py-16">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 85% 60% at 8% 0%, #2f8a6899 0%, transparent 58%), radial-gradient(ellipse 50% 40% at 100% 100%, #ca8a2c55 0%, transparent 52%)",
          }}
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.24]"
          style={{
            backgroundImage: "url(/brand/splash.png)",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
          aria-hidden
        />
        <div className="admin-login-sheen pointer-events-none absolute inset-0" aria-hidden />

        <div className="relative admin-rise">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/mark-on-dark.png"
            alt=""
            width={72}
            height={72}
            className="object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.35)]"
          />
          <p className="mt-8 font-[family-name:var(--font-display),serif] text-[clamp(3.25rem,6vw,5.25rem)] leading-[0.92] tracking-tight">
            An Việt
          </p>
          <p className="mt-5 max-w-md text-[1.05rem] leading-relaxed text-white/72">
            Host console for inquiries, stays, loyalty, and trip plans.
          </p>
        </div>

        <ul className="relative mt-16 space-y-4 text-sm text-white/78 admin-rise-delay">
          <li className="flex items-start gap-3">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-white/10">
              <Inbox className="size-3.5 text-[var(--lantern)]" aria-hidden />
            </span>
            <span>Triage inquiries in one queue</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-white/10">
              <CheckCircle2 className="size-3.5 text-[var(--lantern)]" aria-hidden />
            </span>
            <span>Confirm nights and keep calendars clear</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-white/10">
              <Sparkles className="size-3.5 text-[var(--lantern)]" aria-hidden />
            </span>
            <span>Watch AI plans and guest points</span>
          </li>
        </ul>
      </aside>

      <main className="relative flex items-center justify-center px-10 py-16 xl:px-14">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 70% 50% at 80% 10%, color-mix(in oklab, var(--jade) 10%, transparent), transparent 55%), radial-gradient(ellipse 45% 35% at 0% 100%, color-mix(in oklab, var(--lantern) 8%, transparent), transparent 50%)",
          }}
          aria-hidden
        />

        <div className="relative w-full max-w-[24rem] admin-rise-delay-2">
          <p className="admin-meta text-[var(--jade)]">Host access</p>
          <h1 className="mt-3 font-[family-name:var(--font-display),serif] text-[2.35rem] leading-none tracking-tight text-[var(--jade-deep)]">
            Sign in
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">
            Use your admin credentials. After idle, the API on Render may need a
            moment to wake.
          </p>

          <form
            onSubmit={onSubmit}
            className="mt-9 space-y-5 rounded-[1.35rem] border border-[var(--line)] bg-white/80 p-7 shadow-[0_24px_60px_-36px_rgba(18,63,54,0.45)] backdrop-blur-sm"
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
              {loading ? statusHint ?? "Signing in…" : "Open console"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
