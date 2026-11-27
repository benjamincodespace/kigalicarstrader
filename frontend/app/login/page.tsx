"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, Lock, LogIn, Phone, UserPlus } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";

function LoginForm() {
  const { signIn } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const redirect = params.get("redirect") ?? "/";
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError("");
    setBusy(true);
    try {
      await signIn(String(data.get("phone")), String(data.get("password")));
      router.push(redirect);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not log in. Is the API running?");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      heading="Welcome Back!"
      subtitle="Login to continue your car journey in Kigali."
      title="Login"
      text="Enter your credentials"
      icon={Lock}
    >
      <form onSubmit={submit} className="space-y-2.5">
        <label className="flex h-11 items-center gap-2.5 rounded-full bg-[#F1F1F2] px-4">
          <Phone className="size-4 shrink-0" strokeWidth={2.2} />
          <span className="h-4 w-px bg-ink/15" />
          <input
            name="phone"
            type="tel"
            required
            autoComplete="tel"
            placeholder="Telephone Number"
            className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-ink/45"
          />
        </label>

        <label className="flex h-11 items-center gap-2.5 rounded-full bg-[#F1F1F2] px-4">
          <Lock className="size-4 shrink-0" strokeWidth={2.2} />
          <span className="h-4 w-px bg-ink/15" />
          <input
            name="password"
            type={show ? "text" : "password"}
            required
            autoComplete="current-password"
            placeholder="Password"
            className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-ink/45"
          />
          <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"}>
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </label>

        {error && <p role="alert" className="px-2 text-center text-[11px] font-medium text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={busy}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[13px] font-bold text-white disabled:opacity-60"
        >
          <LogIn className="size-4" strokeWidth={2.4} /> {busy ? "Logging in…" : "Login"}
        </button>

        <div className="flex items-center gap-3 py-1">
          <span className="h-px flex-1 bg-ink/10" />
          <span className="text-[10.5px] text-ink/55">Don&apos;t have an account?</span>
          <span className="h-px flex-1 bg-ink/10" />
        </div>

        <Link
          href="/signup"
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-ink text-[13px] font-bold"
        >
          <UserPlus className="size-4" strokeWidth={2.4} /> Sign Up
        </Link>

        <Link href="/forgot-password" className="block text-center text-[10.5px] font-medium text-ink/60 underline underline-offset-2">
          Forgot your password?
        </Link>
      </form>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="app-column-dark" />}>
      <LoginForm />
    </Suspense>
  );
}
