"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, KeyRound, Loader2, Phone } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { api, ApiError } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");

  async function request(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const res = await api.forgotPassword(String(data.get("phone")));
      setMessage(res.data.message);
      if (res.data.resetToken) setToken(res.data.resetToken);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create a reset request");
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setBusy(true);
    setError("");
    try {
      await fetch("/api/v1/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      }).then(async (r) => {
        if (!r.ok) {
          const body = await r.json();
          throw new Error(body?.error?.message ?? "Could not reset the password");
        }
      });
      setMessage("Password updated. You can log in now.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset the password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      heading="Reset Your Password"
      subtitle="We'll help you get back into your Kigali Car's Trade account."
      title="Forgot Password"
      text="Enter your telephone number"
      icon={KeyRound}
    >
      <form onSubmit={request} className="space-y-2.5">
        <label className="flex h-11 items-center gap-2.5 rounded-full bg-[#F1F1F2] px-4">
          <Phone className="size-4 shrink-0" />
          <input
            name="phone"
            type="tel"
            required
            placeholder="Telephone Number"
            className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-ink/45"
          />
        </label>
        <button type="submit" disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[13px] font-bold text-white disabled:opacity-60">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Send reset link
        </button>
      </form>

      {message && <p className="mt-3 text-center text-[10.5px] text-ink/65">{message}</p>}
      {error && <p className="mt-2 text-center text-[10.5px] font-medium text-red-600">{error}</p>}

      {token && (
        <div className="mt-4 rounded-xl bg-[#F5F5F6] p-3">
          <p className="text-[10px] font-bold">Development reset token</p>
          <input value={token} readOnly className="mt-1 w-full rounded bg-white p-2 text-[9px] outline-none" />
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            placeholder="New password (min 8 characters)"
            className="mt-2 h-9 w-full rounded-full bg-white px-3 text-[11px] outline-none"
          />
          <button onClick={reset} disabled={password.length < 8 || busy} className="mt-2 h-9 w-full rounded-full bg-ink text-[11px] font-bold text-white disabled:opacity-50">
            Set new password
          </button>
        </div>
      )}

      <Link href="/login" className="mt-4 flex items-center justify-center gap-1 text-[11px] font-semibold text-ink/70">
        <ArrowLeft className="size-3.5" /> Back to login
      </Link>
    </AuthShell>
  );
}
