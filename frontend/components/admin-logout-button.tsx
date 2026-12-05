"use client";

import { useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { useAuth } from "@/lib/auth";

/** Ends the admin session and returns to the public site. */
export function AdminLogoutButton() {
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);

  async function logout() {
    if (busy) return;
    setBusy(true);
    await signOut();
    window.location.href = "/";
  }

  return (
    <button
      type="button"
      onClick={() => void logout()}
      disabled={busy}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white text-[12.5px] font-extrabold text-red-600 shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition active:bg-red-50 disabled:opacity-60"
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" strokeWidth={2.2} />}
      {busy ? "Signing out…" : "Log out"}
    </button>
  );
}
