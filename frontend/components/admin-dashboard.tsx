"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowLeft,
  BadgeCheck,
  Car,
  Check,
  ChevronRight,
  Download,
  Flag,
  Loader2,
  LogIn,
  MessageCircle,
  Phone,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { carName, timeAgo } from "@/lib/format";
import { useCurrency } from "@/lib/currency";
import { confirmGlass } from "@/lib/glass-dialog";
import { useSiteSettings } from "@/lib/site-settings";
import type { AdminDashboardStats, ContactStats, PublicUser, ReportItem, Vehicle } from "@/lib/types";

export function AdminDashboard() {
  const { user, loading, signIn, signOut } = useAuth();
  const { formatPrice } = useCurrency();
  const { telHref, whatsapp } = useSiteSettings();
  const [dashboard, setDashboard] = useState<AdminDashboardStats | null>(null);
  const [contactStats, setContactStats] = useState<ContactStats | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [people, setPeople] = useState<PublicUser[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [gatePhone, setGatePhone] = useState("");
  const [gatePassword, setGatePassword] = useState("");
  const [gateError, setGateError] = useState("");
  const [gateBusy, setGateBusy] = useState(false);
  const [newUser, setNewUser] = useState({ name: "", phone: "", password: "", role: "user" });
  const [userNotice, setUserNotice] = useState("");

  useEffect(() => {
    if (!user || user.role !== "admin") return;
    api
      .adminDashboard()
      .then(({ data }) => setDashboard(data))
      .catch(() => setError("Could not load the dashboard"));
    api
      .adminVehicles(12)
      .then(({ data }) => setVehicles(data ?? []))
      .catch(() => undefined);
    api.adminReports("open").then(({ data }) => setReports(data)).catch(() => undefined);
    api.adminUsers().then(({ data }) => setPeople(data)).catch(() => undefined);
    api.contactEvents(1).then(({ data }) => setContactStats(data.stats)).catch(() => undefined);
  }, [user]);

  async function resolveReport(report: ReportItem, status: "resolved" | "dismissed") {
    setBusy(report.id);
    try {
      await api.adminResolveReport(report.id, status);
      setReports((prev) => prev.filter((r) => r.id !== report.id));
    } catch {
      setError("Could not update the report");
    } finally {
      setBusy("");
    }
  }

  async function removeReportedComment(report: ReportItem) {
    if (!report.comment) return;
    if (!(await confirmGlass({ title: "Remove this comment?", confirmLabel: "Remove" }))) return;
    setBusy(report.id);
    try {
      await api.deleteComment(report.comment.id);
      await api.adminResolveReport(report.id, "resolved");
      setReports((prev) => prev.filter((r) => r.id !== report.id));
    } catch {
      setError("Could not remove the comment");
    } finally {
      setBusy("");
    }
  }

  async function hideReportedVehicle(report: ReportItem) {
    if (!report.vehicle) return;
    setBusy(report.id);
    try {
      await api.adminSetVehicleStatus(report.vehicle.id, "hidden");
      await api.adminResolveReport(report.id, "resolved");
      setReports((prev) => prev.filter((r) => r.id !== report.id));
      setVehicles((prev) => prev.map((v) => (v.id === report.vehicle!.id ? { ...v, status: "hidden" } : v)));
    } catch {
      setError("Could not hide the listing");
    } finally {
      setBusy("");
    }
  }

  async function toggleVerified(person: PublicUser) {
    setBusy(person.id);
    try {
      const { data } = await api.adminVerifyUser(person.id, !person.verified);
      setPeople((prev) => prev.map((p) => (p.id === person.id ? { ...p, verified: data.verified } : p)));
    } catch {
      setError("Could not update verification");
    } finally {
      setBusy("");
    }
  }

  async function setStatus(id: string, status: string) {
    try {
      await api.adminSetVehicleStatus(id, status);
      setVehicles((prev) => prev.map((v) => (v.id === id ? { ...v, status: status as Vehicle["status"] } : v)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update the listing");
    }
  }

  // Deleting a listing also removes its MongoDB rows and its stored photos,
  // so the admin gets one confirmation that spells that out.
  async function deleteListing(vehicle: Vehicle) {
    const ok = await confirmGlass({
      title: `Delete ${carName(vehicle.make, vehicle.model)}?`,
      confirmLabel: "Delete car",
    });
    if (!ok) return;
    setBusy(vehicle.id);
    setError("");
    try {
      await api.deleteVehicle(vehicle.id);
      setVehicles((prev) => prev.filter((v) => v.id !== vehicle.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete the listing");
    } finally {
      setBusy("");
    }
  }

  async function gateSignIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setGateError("");
    setGateBusy(true);
    try {
      const signed = await signIn(gatePhone, gatePassword);
      if (signed.role !== "admin") {
        await signOut();
        setGateError("Only administrators can sign in.");
      }
    } catch (err) {
      setGateError(err instanceof ApiError ? err.message : "Could not sign in. Is the API running?");
    } finally {
      setGateBusy(false);
    }
  }

  async function addUser(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setUserNotice("");
    setBusy("new-user");
    try {
      const { data } = await api.adminCreateUser(newUser);
      setPeople((prev) => [data, ...prev]);
      setNewUser({ name: "", phone: "", password: "", role: "user" });
      setUserNotice("Account created.");
    } catch (err) {
      setUserNotice(err instanceof ApiError ? err.message : "Could not create the account");
    } finally {
      setBusy("");
    }
  }

  if (!loading && (!user || user.role !== "admin")) {
    return (
      <main className="app-column flex min-h-screen flex-col justify-center px-5 py-10">
        <div className="mx-auto w-full max-w-[360px]">
          <div className="flex flex-col items-center text-center">
            <span className="grid size-12 place-items-center rounded-full bg-ink text-white">
              <ShieldCheck className="size-6" />
            </span>
            <h1 className="mt-3 text-xl font-extrabold">Admin sign in</h1>
            <p className="mt-1 text-[11.5px] text-ink/60">
              Only the Kigali Car&apos;s Trade administrator team can open this page.
            </p>
          </div>

          <form onSubmit={gateSignIn} className="mt-4 space-y-2.5">
            <label className="flex h-11 items-center gap-2.5 rounded-full bg-[#F1F1F2] px-4">
              <Phone className="size-4 shrink-0" strokeWidth={2.2} />
              <span className="h-4 w-px bg-ink/15" />
              <input
                value={gatePhone}
                onChange={(e) => setGatePhone(e.target.value)}
                type="tel"
                required
                autoComplete="tel"
                placeholder="Telephone Number"
                className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-ink/45"
              />
            </label>
            <label className="flex h-11 items-center gap-2.5 rounded-full bg-[#F1F1F2] px-4">
              <ShieldCheck className="size-4 shrink-0" strokeWidth={2.2} />
              <span className="h-4 w-px bg-ink/15" />
              <input
                value={gatePassword}
                onChange={(e) => setGatePassword(e.target.value)}
                type="password"
                required
                autoComplete="current-password"
                placeholder="Password"
                className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-ink/45"
              />
            </label>

            {gateError && <p role="alert" className="px-2 text-center text-[11px] font-medium text-red-600">{gateError}</p>}

            <button
              type="submit"
              disabled={gateBusy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[13px] font-bold text-white disabled:opacity-60"
            >
              <LogIn className="size-4" strokeWidth={2.4} /> {gateBusy ? "Signing in…" : "Sign in as admin"}
            </button>
          </form>

          <p className="mt-3 text-center text-[10.5px] text-ink/55">
            Accounts are created by the admin. Need access?
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <a
              href={telHref}
              className="flex h-9 items-center justify-center gap-1.5 rounded-full border border-ink/20 text-[10.5px] font-bold"
            >
              <Phone className="size-3.5" /> Call
            </a>
            <a
              href={whatsapp("Hi Kigali Car's Trade! I need admin access.")}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-9 items-center justify-center gap-1.5 rounded-full border border-ink/20 text-[10.5px] font-bold"
            >
              <MessageCircle className="size-3.5" /> WhatsApp
            </a>
          </div>
          <p className="mt-3 text-center text-[10px] text-ink/40">
            <Link href="/" className="underline underline-offset-2">
              Back to marketplace
            </Link>
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href="/account" aria-label="Back" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[16px] font-extrabold">Admin Dashboard</h1>
        <Link href="/admin/vercel-monitor" aria-label="Open the Vercel monitor" className="grid size-8 place-items-center">
          <Activity className="size-5" />
        </Link>
      </header>

      <div className="px-3.5 pt-4 md:mx-auto md:max-w-[1120px] md:px-6 md:pt-6">
        {error && <p className="mb-2 text-center text-[10.5px] text-red-600">{error}</p>}
        <div className="md:grid md:grid-cols-[minmax(0,1fr)_320px] md:items-start md:gap-3">
          <div className="grid grid-cols-3 gap-1.5 md:grid-cols-5 md:gap-3">
            {[
              { icon: Users, v: dashboard?.users ?? 0, l: "Users" },
              { icon: Car, v: dashboard?.vehicles ?? 0, l: "Vehicles" },
              { icon: Check, v: dashboard?.soldVehicles ?? 0, l: "Sold" },
              { icon: ShieldCheck, v: dashboard?.pendingVehicles ?? 0, l: "Pending" },
              { icon: X, v: dashboard?.reports ?? 0, l: "Reports" },
            ].map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.l} className="rounded-2xl bg-white px-2 py-3 text-center">
                  <Icon className="mx-auto size-4" />
                  <p className="mt-1 text-[15px] font-extrabold">{s.v}</p>
                  <p className="text-[8.5px] text-ink/50">{s.l}</p>
                </div>
              );
            })}
          </div>
  
          <div className="mt-3 space-y-2 md:mt-0">
            <Link
              href="/sell"
              className="flex h-10 items-center justify-center gap-2 rounded-full bg-ink text-[11.5px] font-bold text-white"
            >
              <Car className="size-4" /> Add a car
            </Link>
  
            <Link
              href="/admin/kigalicartrader"
              className="flex h-10 items-center justify-center gap-2 rounded-full border border-ink/15 bg-white text-[11.5px] font-bold"
            >
              <Download className="size-4" /> Install the admin app
            </Link>
          </div>
        </div>

        <Link href="/admin/calls" className="mt-2 flex items-center gap-3 rounded-2xl bg-white p-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#1a73e8] text-white">
            <Phone className="size-5" strokeWidth={2.2} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-extrabold">Calls &amp; chats</span>
            <span className="block text-[9.5px] text-ink/50">
              {contactStats
                ? `${contactStats.callsToday} call${contactStats.callsToday === 1 ? "" : "s"} · ${contactStats.whatsappToday} WhatsApp today · ${contactStats.total} in total`
                : "Every Call and WhatsApp tap, with the time it happened"}
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-ink/40" />
        </Link>

        <Link href="/admin/vercel-monitor" className="mt-2 flex items-center gap-3 rounded-2xl bg-white p-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-black text-white">
            <Activity className="size-5" strokeWidth={2.2} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-extrabold">Vercel monitor</span>
            <span className="block text-[9.5px] text-ink/50">Deployments, build logs and analytics, live from Vercel</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-ink/40" />
        </Link>

        <Link
          href="/admin/messages"
          className="mt-2 flex items-center justify-center gap-1.5 text-[10.5px] font-semibold text-ink/55"
        >
          <MessageCircle className="size-3.5" /> Edit phone &amp; WhatsApp details
        </Link>

        <p className="mb-2 mt-4 text-[12px] font-extrabold">Moderate Listings</p>
        <div className="space-y-2 md:grid md:grid-cols-2 md:gap-2 md:space-y-0">
          {vehicles.map((v) => (
            <div key={v.id} className="flex items-center gap-3 rounded-2xl bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={v.images[0]?.url} alt="" className="h-12 w-16 rounded-lg object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] font-extrabold">
                  {carName(v.make, v.model)}
                </p>
                <p className="text-[9px] text-ink/50">
                  {formatPrice(v.priceRwf)} · {v.status}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  onClick={() => setStatus(v.id, "active")}
                  className="rounded-full bg-ink px-2.5 py-1 text-[9px] font-bold text-white"
                >
                  Approve
                </button>
                <button
                  onClick={() => setStatus(v.id, "hidden")}
                  className="rounded-full border border-ink/20 px-2.5 py-1 text-[9px] font-bold"
                >
                  Hide
                </button>
                <button
                  onClick={() => void deleteListing(v)}
                  disabled={busy === v.id}
                  aria-label={`Delete ${carName(v.make, v.model)}`}
                  className="grid size-6 place-items-center rounded-full border border-red-200 text-red-600 disabled:opacity-50"
                >
                  {busy === v.id ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />}
                </button>
              </div>
            </div>
          ))}
          {vehicles.length === 0 && (
            <p className="rounded-2xl bg-white p-6 text-center text-[11px] text-ink/50">No listings to moderate.</p>
          )}
        </div>

        <p className="mb-2 mt-4 flex items-center gap-1.5 text-[12px] font-extrabold">
          <Flag className="size-3.5" /> Reported Content ({reports.length})
        </p>
        <div className="space-y-2">
          {reports.map((report) => (
            <div key={report.id} className="rounded-2xl bg-white p-3">
              <p className="text-[9px] font-bold uppercase tracking-wide text-red-500">
                {report.targetType} · reported by {report.reporterName ?? "a user"} · {timeAgo(report.createdAt)}
              </p>
              {report.comment && (
                <p className="mt-1 line-clamp-3 text-[11px] text-ink/70">
                  <span className="font-bold">{report.comment.author.name}: </span>
                  {report.comment.isDeleted ? "(already deleted)" : report.comment.body}
                </p>
              )}
              {report.vehicle && (
                <p className="mt-1 text-[11px] font-semibold">
                  {[report.vehicle.year > 0 ? report.vehicle.year : null, carName(report.vehicle.make, report.vehicle.model)].filter(Boolean).join(" ")} · {formatPrice(report.vehicle.priceRwf)}
                </p>
              )}
              <p className="mt-1 text-[9.5px] text-ink/50">Reason: {report.reason}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {report.comment && (
                  <button
                    onClick={() => void removeReportedComment(report)}
                    disabled={busy === report.id}
                    className="inline-flex h-7 items-center gap-1 rounded-full bg-red-600 px-2.5 text-[9px] font-bold text-white disabled:opacity-50"
                  >
                    {busy === report.id ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />} Remove comment
                  </button>
                )}
                {report.vehicle && (
                  <button
                    onClick={() => void hideReportedVehicle(report)}
                    disabled={busy === report.id}
                    className="inline-flex h-7 items-center gap-1 rounded-full bg-ink px-2.5 text-[9px] font-bold text-white disabled:opacity-50"
                  >
                    <X className="size-3" /> Hide listing
                  </button>
                )}
                <button
                  onClick={() => void resolveReport(report, "dismissed")}
                  disabled={busy === report.id}
                  className="h-7 rounded-full border border-ink/20 px-2.5 text-[9px] font-bold disabled:opacity-50"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}
          {reports.length === 0 && (
            <p className="rounded-2xl bg-white p-6 text-center text-[11px] text-ink/50">No open reports.</p>
          )}
        </div>

        <p className="mb-2 mt-4 flex items-center gap-1.5 text-[12px] font-extrabold">
          <UserPlus className="size-3.5" /> Add Account
        </p>
        <form onSubmit={addUser} className="rounded-2xl bg-white p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              required
              minLength={2}
              placeholder="Full name"
              className="h-10 rounded-full border border-ink/15 px-3.5 text-[11.5px] outline-none placeholder:text-ink/45"
            />
            <input
              value={newUser.phone}
              onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
              type="tel"
              required
              placeholder="Phone (07…)"
              className="h-10 rounded-full border border-ink/15 px-3.5 text-[11.5px] outline-none placeholder:text-ink/45"
            />
            <input
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              type="password"
              required
              minLength={8}
              placeholder="Password (min 8)"
              className="h-10 rounded-full border border-ink/15 px-3.5 text-[11.5px] outline-none placeholder:text-ink/45"
            />
            <div className="flex items-center gap-1 rounded-full bg-[#F4F4F5] p-1">
              {(["user", "admin"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setNewUser({ ...newUser, role: r })}
                  className={`h-8 flex-1 rounded-full text-[10.5px] font-bold capitalize ${
                    newUser.role === r ? "bg-ink text-white" : "text-ink/60"
                  }`}
                >
                  {r === "user" ? "Seller" : "Admin"}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2 md:flex md:items-center md:gap-3">
            <button
              type="submit"
              disabled={busy === "new-user"}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-ink text-[11.5px] font-bold text-white disabled:opacity-50 md:inline-flex md:w-auto md:px-8"
            >
              {busy === "new-user" ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />} Create
              account
            </button>
            {userNotice && (
              <p className={`mt-2 text-center text-[10px] font-medium md:mt-0 ${userNotice === "Account created." ? "text-emerald-600" : "text-red-600"}`}>
                {userNotice}
              </p>
            )}
          </div>
        </form>

        <p className="mb-2 mt-4 text-[12px] font-extrabold">Verified Accounts</p>
        <div className="space-y-1.5">
          {people.slice(0, 8).map((person) => (
            <div key={person.id} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#F1F1F2] text-[9px] font-bold">
                {person.name.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] font-bold">{person.name}</p>
                <p className="truncate text-[9px] text-ink/45">{person.phone ?? person.email ?? person.role}</p>
              </div>
              <button
                onClick={() => void toggleVerified(person)}
                disabled={busy === person.id}
                className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[9px] font-bold disabled:opacity-50 ${
                  person.verified ? "bg-ink text-white" : "border border-ink/20 text-ink"
                }`}
              >
                <BadgeCheck className="size-3" /> {person.verified ? "Verified" : "Verify"}
              </button>
            </div>
          ))}
          {people.length === 0 && (
            <p className="rounded-2xl bg-white p-6 text-center text-[11px] text-ink/50">No accounts loaded.</p>
          )}
        </div>
      </div>
    </main>
  );
}
