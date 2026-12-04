"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, KeyRound, Lock, LogIn, Phone, UserPlus, UserRound } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";

export default function SignupPage() {
  const { registerAdmin } = useAuth();
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError("");
    setBusy(true);
    try {
      await registerAdmin(
        String(data.get("name")),
        String(data.get("phone")),
        String(data.get("password")),
        String(data.get("superKey")),
      );
      router.push("/admin");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the account. Is the API running?");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      heading="Admin Registration"
      subtitle="Only the app owner can create an administrator account."
      title="Register"
      text="The super key from the server is required"
      icon={UserPlus}
    >
      <form onSubmit={submit} className="space-y-2.5">
        <label className="flex h-11 items-center gap-2.5 rounded-full bg-[#F1F1F2] px-4">
          <UserRound className="size-4 shrink-0" strokeWidth={2.2} />
          <span className="h-4 w-px bg-ink/15" />
          <input
            name="name"
            type="text"
            required
            minLength={2}
            maxLength={80}
            autoComplete="name"
            placeholder="Full name"
            className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-ink/45"
          />
        </label>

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
            minLength={8}
            autoComplete="new-password"
            placeholder="Password (at least 8 characters)"
            className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-ink/45"
          />
          <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"}>
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </label>

        <label className="flex h-11 items-center gap-2.5 rounded-full bg-[#F1F1F2] px-4">
          <KeyRound className="size-4 shrink-0" strokeWidth={2.2} />
          <span className="h-4 w-px bg-ink/15" />
          <input
            name="superKey"
            type={show ? "text" : "password"}
            required
            autoComplete="off"
            placeholder="Super key"
            className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-ink/45"
          />
        </label>

        {error && (
          <p role="alert" className="px-2 text-center text-[11px] font-medium text-red-600">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[13px] font-bold text-white disabled:opacity-60"
        >
          <UserPlus className="size-4" strokeWidth={2.4} /> {busy ? "Creating account…" : "Create admin account"}
        </button>

        <p className="px-2 pt-1 text-center text-[9.5px] leading-snug text-ink/50">
          The super key is set by the owner as <span className="font-mono">ADMIN_SUPER_KEY</span> in the API environment. Without
          it, registration stays closed.
        </p>

        <Link
          href="/login"
          className="flex h-10 w-full items-center justify-center gap-2 rounded-full text-[12.5px] font-bold underline underline-offset-4"
        >
          <LogIn className="size-4" /> Administrator login
        </Link>
      </form>
    </AuthShell>
  );
}
