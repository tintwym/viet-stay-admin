"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { fetchNotifyChannels } from "@/lib/api";
import { adminCopy } from "@/lib/ui-copy";

type NotifyStatus = { telegram: boolean; email: boolean };

function channelLabel(configured: boolean) {
  return configured ? "Configured" : "Not configured";
}

export function NotifyChannelsPanel() {
  const [status, setStatus] = useState<NotifyStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchNotifyChannels()
      .then((data) => {
        if (!cancelled) setStatus(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setStatus(null);
          setError(err instanceof Error ? err.message : "Failed to load notify channels");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="admin-panel overflow-hidden">
      <div className="admin-panel-head">
        <h2 className="font-[family-name:var(--font-display),serif] text-xl text-[var(--jade-deep)]">
          Notify channels
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-soft)]">
          Read-only status. Telegram and email credentials are set via server environment variables
          (no secrets editor in the console).
        </p>
      </div>

      {error ? (
        <p className="admin-error-banner mx-5 mt-3" role="alert">
          {error}
        </p>
      ) : null}

      <div className="px-5 pb-5">
        {loading ? (
          <p className="flex items-center gap-2 py-4 text-sm text-[var(--ink-soft)]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {adminCopy.loading}
          </p>
        ) : status ? (
          <ul className="mt-2 grid gap-3 sm:grid-cols-2">
            <li className="rounded-lg border border-[var(--line)] bg-[var(--mist)]/40 px-4 py-3">
              <span className="text-xs font-medium tracking-[0.06em] text-[var(--ink-soft)] uppercase">
                Telegram
              </span>
              <p
                className={`mt-1 text-sm font-medium ${status.telegram ? "text-[var(--jade-deep)]" : "text-[var(--ink-soft)]"}`}
              >
                {channelLabel(status.telegram)}
              </p>
            </li>
            <li className="rounded-lg border border-[var(--line)] bg-[var(--mist)]/40 px-4 py-3">
              <span className="text-xs font-medium tracking-[0.06em] text-[var(--ink-soft)] uppercase">
                Email
              </span>
              <p
                className={`mt-1 text-sm font-medium ${status.email ? "text-[var(--jade-deep)]" : "text-[var(--ink-soft)]"}`}
              >
                {channelLabel(status.email)}
              </p>
            </li>
          </ul>
        ) : null}
      </div>
    </section>
  );
}