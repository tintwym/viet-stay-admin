"use client";

import { FormEvent, useState, useSyncExternalStore } from "react";
import { LoginScreen } from "@/components/login-screen";
import { AdminApp } from "@/components/ws/app";
import { adminCopy } from "@/lib/ui-copy";
import { adminLogin, ensureApiAwake, getAdminToken, isRenderHostedApi, setAdminEmail, setAdminRole, setAdminToken, subscribeAdminToken } from "@/lib/api";

export default function AdminHomePage() {
  const token = useSyncExternalStore(subscribeAdminToken, getAdminToken, () => null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  async function onLogin(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    setHint(isRenderHostedApi() ? adminCopy.wakingApi : adminCopy.signingIn);
    try {
      if (isRenderHostedApi()) await ensureApiAwake();
      setHint(adminCopy.signingIn);
      const result = await adminLogin(password, email.trim() || undefined);
      setPassword("");
      setEmail("");
      setAdminRole(result.role);
      setAdminEmail(result.email);
      setAdminToken(result.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : adminCopy.loginFailed);
    } finally {
      setLoading(false);
      setHint(null);
    }
  }

  if (!token) {
    return <LoginScreen email={email} password={password} error={error} loading={loading} statusHint={hint} onEmailChange={setEmail} onPasswordChange={setPassword} onSubmit={onLogin} />;
  }
  return <AdminApp key={token} onExpired={(msg) => { setError(msg); setAdminToken(null); }} />;
}
