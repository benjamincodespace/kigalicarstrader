"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  Car,
  Check,
  Download,
  Flag,
  Globe,
  Loader2,
  LogIn,
  MessageCircle,
  Phone,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { useCurrency } from "@/lib/currency";
import { confirmGlass } from "@/lib/glass-dialog";
import { useSiteSettings } from "@/lib/site-settings";
import type { AdminDashboardStats, ContactNumber, PublicUser, ReportItem, SocialLinks, Vehicle } from "@/lib/types";

export function AdminDashboard() {
  const { user, loading, signIn, signOut } = useAuth();
  const { format } = useCurrency();
  const { telHref, whatsapp } = useSiteSettings();
  const [dashboard, setDashboard] = useState<AdminDashboardStats | null>(null);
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

  // Deleting a listing also removes its MongoDB rows and its Cloudinary photos,
  // so the admin gets one confirmation that spells that out.
  async function deleteListing(vehicle: Vehicle) {
    const ok = await confirmGlass({
      title: `Delete ${vehicle.make} ${vehicle.model}?`,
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
        <span className="text-[9px] text-white/50">v1</span>
      </header>

      <div className="px-3.5 pt-4 md:mx-auto md:max-w-[920px] md:px-6 md:pt-6">
        {error && <p className="mb-2 text-center text-[10.5px] text-red-600">{error}</p>}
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

        <Link
          href="/sell"
          className="mt-3 flex h-10 items-center justify-center gap-2 rounded-full bg-ink text-[11.5px] font-bold text-white"
        >
          <Car className="size-4" /> Add a car
        </Link>

        <Link
          href="/admin/kigalicartrader"
          className="mt-2 flex h-10 items-center justify-center gap-2 rounded-full border border-ink/15 bg-white text-[11.5px] font-bold"
        >
          <Download className="size-4" /> Install the admin app
        </Link>

        <p className="mb-2 mt-4 text-[12px] font-extrabold">Moderate Listings</p>
        <div className="space-y-2 md:grid md:grid-cols-2 md:gap-2 md:space-y-0">
          {vehicles.map((v) => (
            <div key={v.id} className="flex items-center gap-3 rounded-2xl bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={v.images[0]?.url} alt="" className="h-12 w-16 rounded-lg object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] font-extrabold">
                  {v.make} {v.model}
                </p>
                <p className="text-[9px] text-ink/50">
                  {format(v.priceRwf)} · {v.status}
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
                  aria-label={`Delete ${v.make} ${v.model}`}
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
                  {report.vehicle.year} {report.vehicle.make} {report.vehicle.model} · {format(report.vehicle.priceRwf)}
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
          <button
            type="submit"
            disabled={busy === "new-user"}
            className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-ink text-[11.5px] font-bold text-white disabled:opacity-50"
          >
            {busy === "new-user" ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />} Create
            account
          </button>
          {userNotice && (
            <p className={`mt-2 text-center text-[10px] font-medium ${userNotice === "Account created." ? "text-emerald-600" : "text-red-600"}`}>
              {userNotice}
            </p>
          )}
        </form>

        <ContactSettingsCard />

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

/**
 * The numbers visitors call or message and the social profiles linked from the
 * contact page. Saving here changes the whole site immediately.
 */
function ContactSettingsCard() {
  const { settings, save } = useSiteSettings();
  const [contacts, setContacts] = useState<ContactNumber[]>(settings.contacts);
  const [socials, setSocials] = useState<SocialLinks>(settings.socials);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    setContacts(settings.contacts);
    setSocials(settings.socials);
  }, [settings]);

  function setContact(index: number, key: keyof ContactNumber, value: string) {
    setContacts((prev) => prev.map((c, i) => (i === index ? { ...c, [key]: value } : c)));
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setNote("");
    try {
      await save({ contacts, socials });
      setNote("Saved. The whole site shows these now.");
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : "Could not save. Is the API running?");
    } finally {
      setBusy(false);
    }
  }

  const socialFields: { key: keyof SocialLinks; label: string; placeholder: string }[] = [
    { key: "instagram", label: "Instagram", placeholder: "https://instagram.com/…" },
    { key: "facebook", label: "Facebook", placeholder: "https://facebook.com/…" },
    { key: "tiktok", label: "TikTok", placeholder: "https://tiktok.com/@…" },
    { key: "x", label: "X", placeholder: "https://x.com/…" },
    { key: "telegram", label: "Telegram", placeholder: "https://t.me/…" },
  ];

  return (
    <>
      <p className="mb-2 mt-4 flex items-center gap-1.5 text-[12px] font-extrabold">
        <Phone className="size-3.5" /> Contact Numbers &amp; Socials
      </p>
      <form onSubmit={submit} className="rounded-2xl bg-white p-3">
        <p className="text-[9.5px] text-ink/50">
          The first number drives the Call and WhatsApp buttons across the site. Empty social links are hidden.
        </p>

        <div className="mt-2 space-y-2">
          {contacts.map((contact, index) => (
            <div key={index} className="flex items-center gap-1.5">
              <input
                value={contact.label}
                onChange={(e) => setContact(index, "label", e.target.value)}
                placeholder="Label"
                maxLength={40}
                className="h-10 w-24 shrink-0 rounded-full border border-ink/15 px-3 text-[11px] outline-none placeholder:text-ink/45"
              />
              <input
                value={contact.phone}
                onChange={(e) => setContact(index, "phone", e.target.value)}
                type="tel"
                required
                placeholder="0780 439 778"
                className="h-10 min-w-0 flex-1 rounded-full border border-ink/15 px-3.5 text-[11.5px] outline-none placeholder:text-ink/45"
              />
              <button
                type="button"
                onClick={() => setContacts((prev) => prev.filter((_, i) => i !== index))}
                disabled={contacts.length === 1}
                aria-label={`Delete ${contact.label || "number"}`}
                className="grid size-9 shrink-0 place-items-center rounded-full border border-red-200 text-red-600 disabled:opacity-40"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setContacts((prev) => [...prev, { label: "Support", phone: "" }])}
          disabled={contacts.length >= 6}
          className="mt-2 inline-flex h-8 items-center gap-1 rounded-full border border-ink/20 px-3 text-[10px] font-bold disabled:opacity-40"
        >
          <Plus className="size-3" /> Add number
        </button>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {socialFields.map((social) => (
            <label key={social.key} className="min-w-0">
              <span className="mb-1 block text-[9px] font-bold uppercase tracking-wide text-ink/45">
                {social.label}
              </span>
              <span className="flex h-10 items-center gap-2 rounded-full border border-ink/15 px-3.5">
                <Globe className="size-3.5 shrink-0 text-ink/40" />
                <input
                  value={socials[social.key]}
                  onChange={(e) => setSocials({ ...socials, [social.key]: e.target.value })}
                  placeholder={social.placeholder}
                  className="min-w-0 flex-1 bg-transparent text-[11px] outline-none placeholder:text-ink/40"
                />
              </span>
            </label>
          ))}
        </div>

        <button
          type="submit"
          disabled={busy}
          className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-ink text-[11.5px] font-bold text-white disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Save contact details
        </button>
        {note && (
          <p className={`mt-2 text-center text-[10px] font-medium ${note.startsWith("Saved") ? "text-emerald-600" : "text-red-600"}`}>
            {note}
          </p>
        )}
      </form>
    </>
  );
}
