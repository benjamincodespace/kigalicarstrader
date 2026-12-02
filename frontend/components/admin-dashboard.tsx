"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, BadgeCheck, Car, Check, Flag, Loader2, MessageSquare, ShieldCheck, Trash2, Users, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRwf, timeAgo } from "@/lib/format";
import { confirmGlass } from "@/lib/glass-dialog";
import type { PublicUser, ReportItem, Vehicle } from "@/lib/types";

interface Dashboard {
  users: number;
  vehicles: number;
  activeVehicles: number;
  soldVehicles: number;
  messages: number;
  favorites: number;
  reports: number;
  pendingVehicles: number;
}

export function AdminDashboard() {
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [people, setPeople] = useState<PublicUser[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (!user || user.role !== "admin") return;
    api
      .analytics(30)
      .catch(() => undefined)
      .finally(() => undefined);
    fetch("/api/v1/admin/dashboard", { credentials: "include" })
      .then((r) => r.json())
      .then((body) => setDashboard(body.data as Dashboard))
      .catch(() => setError("Could not load the dashboard"));
    fetch("/api/v1/admin/vehicles?pageSize=12", { credentials: "include" })
      .then((r) => r.json())
      .then((body) => setVehicles((body.data as Vehicle[]) ?? []))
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
      const res = await fetch(`/api/v1/admin/vehicles/${id}/status`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("failed");
      setVehicles((prev) => prev.map((v) => (v.id === id ? { ...v, status: status as Vehicle["status"] } : v)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update the listing");
    }
  }

  if (!loading && (!user || user.role !== "admin")) {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <ShieldCheck className="size-9" />
        <h1 className="mt-4 text-xl font-extrabold">Admins only</h1>
        <p className="mt-2 text-[12px] text-ink/60">Sign in with an administrator account to moderate listings.</p>
        <Link href={`/login?redirect=${pathname}`} className="mt-4 rounded-full bg-ink px-5 py-2.5 text-xs font-bold text-white">
          Login
        </Link>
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
        <div className="grid grid-cols-3 gap-1.5 md:grid-cols-6 md:gap-3">
          {[
            { icon: Users, v: dashboard?.users ?? 0, l: "Users" },
            { icon: Car, v: dashboard?.vehicles ?? 0, l: "Vehicles" },
            { icon: MessageSquare, v: dashboard?.messages ?? 0, l: "Messages" },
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
                  {formatRwf(v.priceRwf)} · {v.status}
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
                  {report.vehicle.year} {report.vehicle.make} {report.vehicle.model} · {formatRwf(report.vehicle.priceRwf)}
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
