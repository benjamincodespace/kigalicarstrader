"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Loader2, MessageCircle, Phone, RefreshCw, Settings } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { markContactActivitySeen } from "@/lib/contact-activity";
import type { ContactEvent, ContactStats } from "@/lib/types";

// Every tap on a Call or WhatsApp button across the site, with the page and the
// time it happened, so the admin can see how visitors reach the business.
export function AdminCalls() {
  const { user, loading } = useAuth();
  const [events, setEvents] = useState<ContactEvent[]>([]);
  const [stats, setStats] = useState<ContactStats | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // `silent` refreshes keep the list current without flashing the spinner.
  const load = useCallback(async (silent = false) => {
    if (!silent) setBusy(true);
    setError("");
    try {
      const { data } = await api.contactEvents(100);
      setEvents(data.items ?? []);
      setStats(data.stats);
      // The admin is looking at the taps, so the nav badge can clear.
      markContactActivitySeen();
    } catch {
      if (!silent) setError("Could not load the calls. Try again.");
    } finally {
      if (!silent) setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === "admin") void load();
  }, [user, load]);

  // Live page: a new tap shows up on its own while the admin keeps it open.
  useEffect(() => {
    if (user?.role !== "admin") return;
    const id = setInterval(() => {
      if (!document.hidden) void load(true);
    }, 20_000);
    return () => clearInterval(id);
  }, [user, load]);

  if (loading) {
    return (
      <main className="app-column grid min-h-[60vh] place-items-center bg-[#F4F4F5]">
        <Loader2 className="size-5 animate-spin text-ink/50" />
      </main>
    );
  }

  if (!user || user.role !== "admin") {
    return (
      <main className="app-column grid min-h-[70vh] place-items-center bg-[#F4F4F5] px-6 text-center">
        <div>
          <p className="text-[13px] font-extrabold">Administrators only</p>
          <p className="mt-1 text-[11px] text-ink/55">Sign in with the admin account to see the calls.</p>
          <Link
            href="/login?redirect=/admin/calls"
            className="mt-4 inline-flex h-10 items-center rounded-full bg-ink px-5 text-[12px] font-bold text-white"
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href="/admin" aria-label="Back to the dashboard" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex flex-1 items-center justify-center gap-1.5 text-[16px] font-extrabold">
          <Phone className="size-4" strokeWidth={2.4} /> Calls &amp; chats
        </h1>
        <button
          type="button"
          onClick={() => void load()}
          aria-label="Refresh"
          disabled={busy}
          className="grid size-8 place-items-center disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
        </button>
      </header>

      <div className="px-3.5 pt-4 md:mx-auto md:max-w-[1120px] md:px-6 md:pt-6">
        {error && <p className="mb-2 text-center text-[10.5px] text-red-600">{error}</p>}

        <div className="grid grid-cols-3 gap-1.5">
          <div className="rounded-2xl bg-white px-2 py-3 text-center">
            <Phone className="mx-auto size-4 text-[#1a73e8]" />
            <p className="mt-1 text-[15px] font-extrabold">{stats?.callsToday ?? 0}</p>
            <p className="text-[8.5px] text-ink/50">Calls today</p>
          </div>
          <div className="rounded-2xl bg-white px-2 py-3 text-center">
            <MessageCircle className="mx-auto size-4 text-[#25D366]" />
            <p className="mt-1 text-[15px] font-extrabold">{stats?.whatsappToday ?? 0}</p>
            <p className="text-[8.5px] text-ink/50">WhatsApp today</p>
          </div>
          <div className="rounded-2xl bg-white px-2 py-3 text-center">
            <p className="text-[15px] font-extrabold">{stats?.total ?? 0}</p>
            <p className="mt-5 text-[8.5px] text-ink/50">All time</p>
          </div>
        </div>

        <p className="mt-4 text-[12px] font-extrabold">Latest taps</p>
        <div className="mt-2 space-y-1.5 md:grid md:grid-cols-2 md:items-start md:gap-1.5 md:space-y-0">
          {events.length === 0 && !busy && (
            <p className="rounded-2xl bg-white p-4 text-center text-[11px] text-ink/50">
              Nothing yet. A tap on any Call or WhatsApp button shows up here.
            </p>
          )}
          {events.map((event) => {
            const call = event.channel === "call";
            const Icon = call ? Phone : MessageCircle;
            const when = new Date(event.createdAt);
            return (
              <div key={event.id} className="flex items-center gap-3 rounded-2xl bg-white p-3">
                <span
                  className={`grid size-9 shrink-0 place-items-center rounded-full text-white ${
                    call ? "bg-[#1a73e8]" : "bg-[#25D366]"
                  }`}
                >
                  <Icon className="size-4" strokeWidth={2.2} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11.5px] font-extrabold">{call ? "Call" : "WhatsApp chat"}</p>
                  <p className="truncate text-[9.5px] text-ink/50">{event.path || "—"}</p>
                </div>
                <p className="shrink-0 text-right text-[9.5px] font-semibold text-ink/60">
                  {when.toLocaleDateString(undefined, { day: "2-digit", month: "short" })}
                  <br />
                  {when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
            );
          })}
        </div>

        <Link
          href="/admin/messages"
          className="mt-4 flex h-10 items-center justify-center gap-2 rounded-full border border-ink/15 bg-white text-[11.5px] font-bold"
        >
          <Settings className="size-4" /> Edit phone &amp; WhatsApp details
        </Link>
      </div>
    </main>
  );
}
