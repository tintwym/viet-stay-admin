"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Currency, Doc } from "@/lib/ws/core";
import type { Model } from "@/lib/ws/model";

export type Nav = { module: string; tab?: string; id?: string; create?: boolean; filter?: string; q?: string; preset?: Doc };

export type MessageDraft = { bookingId?: string; customerId?: string; ticketId?: string; email?: string; to: string; subject?: string; body?: string; kind?: string; templates?: boolean };

export type Ws = {
  m: Model;
  nav: Nav;
  go: (nav: Nav | string) => void;
  reload: () => Promise<void>;
  /** Runs a mutation, reloads data, and reports the outcome. Resolves to false on failure. */
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>;
  toast: (text: string, tone?: "ok" | "error") => void;
  confirm: (text: string, action?: string) => Promise<boolean>;
  can: (module: string) => boolean;
  sees: (module: string) => boolean;
  owner: boolean;
  cur: Currency;
  money: (usd: number) => string;
  compact: (usd: number) => string;
  compose: (draft: MessageDraft) => void;
  openLegacy: (bookingId: string) => void;
  modal: (node: (close: () => void) => ReactNode) => void;
};

export const WsContext = createContext<Ws | null>(null);

export function useWs() {
  const ws = useContext(WsContext);
  if (!ws) throw new Error("Workspace missing");
  return ws;
}
