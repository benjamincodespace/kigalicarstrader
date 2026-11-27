"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff, Lock, Phone, User, UserPlus } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";

export default function SignupPage() {
  const { signUp } = useAuth();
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
      await signUp(String(data.get("name")), String(data.get("phone")), String(data.get("password")));
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create your account. Is the API running?");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      heading="Join Our Community!"
      subtitle="Create your account and start buying or selling cars in Kigali."
      title="Sign Up"
      text="Create your account with just a few steps"
      icon={UserPlus}
    >
      <form onSubmit={submit} className="space-y-2.5">
        <label className="flex h-11 items-center gap-2.5 rounded-full bg-[#F1F1F2] px-4">
          <User className="size-4 shrink-0" strokeWidth={2.2} />
          <span className="h-4 w-px bg-ink/15" />
          <input
            name="name"
            required
            minLength={2}
            autoComplete="name"
            placeholder="User Name"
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
            placeholder="Password (min 8 characters)"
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
          <UserPlus className="size-4" strokeWidth={2.4} /> {busy ? "Creating account…" : "Create Account"}
        </button>

        <div className="flex items-center gap-3 py-1">
          <span className="h-px flex-1 bg-ink/10" />
          <span className="text-[10.5px] text-ink/55">Already have an account?</span>
          <span className="h-px flex-1 bg-ink/10" />
        </div>

        <Link href="/login" className="flex h-10 w-full items-center justify-center rounded-full text-[12.5px] font-bold underline underline-offset-4">
          Login
        </Link>
      </form>
    </AuthShell>
  );
}
