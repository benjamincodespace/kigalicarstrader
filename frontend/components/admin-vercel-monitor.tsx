"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  ChevronDown,
  Clock,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Server,
  Terminal,
  X,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type {
  VercelAnalytics,
  VercelBuildLog,
  VercelDeployment,
  VercelObservability,
  VercelOverview,
  VercelRuntimeLogs,
} from "@/lib/types";

type Tab = "overview" | "deployments" | "logs" | "runtime" | "analytics" | "traffic";

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "deployments", label: "Deployments" },
  { id: "logs", label: "Build logs" },
  { id: "runtime", label: "Runtime" },
  { id: "analytics", label: "Analytics" },
  { id: "traffic", label: "Traffic" },
];

const OVERVIEW_POLL_MS = 45_000;
const ANALYTICS_POLL_MS = 5 * 60_000;

function stateTone(state: string) {
  switch (state) {
    case "READY":
      return "bg-emerald-100 text-emerald-700";
    case "ERROR":
      return "bg-red-100 text-red-700";
    case "BUILDING":
    case "INITIALIZING":
    case "QUEUED":
      return "bg-amber-100 text-amber-700";
    default:
      return "bg-black/[0.06] text-ink/60";
  }
}

function formatWhen(ms?: number) {
  if (!ms) return "—";
  const date = new Date(ms);
  return `${date.toLocaleDateString(undefined, { day: "2-digit", month: "short" })} ${date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

function formatClock(ms?: number) {
  if (!ms) return "—";
  return new Date(ms).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatNumber(value: number) {
  return value.toLocaleString();
}

function compactID(id: string) {
  return id.length > 14 ? `${id.slice(0, 10)}…${id.slice(-4)}` : id;
}

/** One Vercel answer turned into a readable message. */
function describeError(err: unknown) {
  if (err instanceof ApiError) return err.message;
  return "Could not reach the server. Check the connection and try again.";
}

function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="h-14 animate-pulse rounded-2xl bg-white" />
      ))}
    </div>
  );
}

export function AdminVercelMonitor() {
  const { user, loading } = useAuth();
  const [tab, setTab] = useState<Tab>("overview");

  const [overview, setOverview] = useState<VercelOverview | null>(null);
  const [deployments, setDeployments] = useState<VercelDeployment[]>([]);
  const [nextCursor, setNextCursor] = useState<number | undefined>();
  const [hasMore, setHasMore] = useState(false);
  const [filters, setFilters] = useState({ state: "", target: "", search: "" });

  const [selected, setSelected] = useState<VercelDeployment | null>(null);
  const [detail, setDetail] = useState<VercelDeployment | null>(null);
  const [buildLog, setBuildLog] = useState<VercelBuildLog | null>(null);
  const [logSearch, setLogSearch] = useState("");
  const [onlyProblems, setOnlyProblems] = useState(false);

  const [runtime, setRuntime] = useState<VercelRuntimeLogs | null>(null);
  const [runtimeLevel, setRuntimeLevel] = useState("all");
  const [runtimeMinutes, setRuntimeMinutes] = useState(60);

  const [analytics, setAnalytics] = useState<VercelAnalytics | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState(7);
  const [traffic, setTraffic] = useState<VercelObservability | null>(null);

  const [busy, setBusy] = useState<Tab | "">("");
  const [error, setError] = useState("");
  const [syncedAt, setSyncedAt] = useState<string | null>(null);

  const alive = useRef(true);
  const inFlight = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const finish = useCallback((at?: string) => {
    if (!alive.current) return;
    setBusy("");
    if (at) setSyncedAt(at);
  }, []);

  const loadOverview = useCallback(
    async (fresh = false) => {
      setBusy("overview");
      setError("");
      try {
        const { data } = await api.vercelOverview(fresh);
        if (!alive.current) return;
        setOverview(data);
        finish(data.fetchedAt);
      } catch (err) {
        if (!alive.current) return;
        setError(describeError(err));
        finish();
      }
    },
    [finish],
  );

  const loadDeployments = useCallback(
    async (fresh = false, append = false) => {
      setBusy("deployments");
      setError("");
      try {
        const { data } = await api.vercelDeployments(
          {
            state: filters.state || undefined,
            target: filters.target || undefined,
            limit: 20,
            until: append ? nextCursor : undefined,
          },
          fresh,
        );
        if (!alive.current) return;
        setDeployments((prev) => (append ? [...prev, ...data.items] : data.items));
        setNextCursor(data.next);
        setHasMore(data.hasMore);
        finish(data.fetchedAt);
      } catch (err) {
        if (!alive.current) return;
        setError(describeError(err));
        finish();
      }
    },
    [filters.state, filters.target, nextCursor, finish],
  );

  const loadBuildLogs = useCallback(
    async (deployment: VercelDeployment, fresh = false) => {
      setSelected(deployment);
      setTab("logs");
      setBusy("logs");
      setError("");
      setBuildLog(null);
      try {
        const { data } = await api.vercelBuildLogs(deployment.id, fresh);
        if (!alive.current) return;
        setBuildLog(data);
        finish(data.fetchedAt);
      } catch (err) {
        if (!alive.current) return;
        setError(describeError(err));
        finish();
      }
    },
    [finish],
  );

  const loadRuntime = useCallback(
    async (deployment: VercelDeployment, fresh = false) => {
      setSelected(deployment);
      setTab("runtime");
      setBusy("runtime");
      setError("");
      setRuntime(null);
      try {
        const { data } = await api.vercelRuntimeLogs(deployment.id, fresh);
        if (!alive.current) return;
        setRuntime(data);
        finish(data.fetchedAt);
      } catch (err) {
        if (!alive.current) return;
        setError(describeError(err));
        finish();
      }
    },
    [finish],
  );

  const loadAnalytics = useCallback(
    async (fresh = false, days = analyticsDays) => {
      setBusy("analytics");
      setError("");
      try {
        const { data } = await api.vercelAnalytics(days, fresh);
        if (!alive.current) return;
        setAnalytics(data);
        finish(data.fetchedAt);
      } catch (err) {
        if (!alive.current) return;
        setError(describeError(err));
        finish();
      }
    },
    [analyticsDays, finish],
  );

  const loadTraffic = useCallback(async () => {
    setBusy("traffic");
    setError("");
    try {
      const { data } = await api.vercelObservability();
      if (!alive.current) return;
      setTraffic(data);
      finish(data.fetchedAt);
    } catch (err) {
      if (!alive.current) return;
      setError(describeError(err));
      finish();
    }
  }, [finish]);

  const loadDetail = useCallback(async (deployment: VercelDeployment) => {
    setDetail(deployment);
    try {
      const { data } = await api.vercelDeployment(deployment.id);
      if (!alive.current) return;
      setDetail(data);
    } catch {
      // The list row already shows the important fields; a detail failure is not
      // worth an error banner.
    }
  }, []);

  // First load: overview, history and the plan limits, one after another so the
  // page never fires a burst of Vercel requests.
  useEffect(() => {
    if (!user || user.role !== "admin") return;
    if (inFlight.current) return;
    inFlight.current = true;
    void (async () => {
      await loadOverview();
      await loadDeployments();
      await loadAnalytics();
      await loadTraffic();
      inFlight.current = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Polling: only while the tab is visible, and never on top of a running load.
  useEffect(() => {
    if (!user || user.role !== "admin") return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible" || busy !== "") return;
      void loadOverview();
      void loadDeployments();
    }, OVERVIEW_POLL_MS);
    return () => clearInterval(timer);
  }, [user, busy, loadOverview, loadDeployments]);

  useEffect(() => {
    if (!user || user.role !== "admin") return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void loadAnalytics();
    }, ANALYTICS_POLL_MS);
    return () => clearInterval(timer);
  }, [user, loadAnalytics]);

  const refreshCurrent = useCallback(() => {
    switch (tab) {
      case "overview":
        void loadOverview(true);
        void loadDeployments(true);
        break;
      case "deployments":
        void loadDeployments(true);
        break;
      case "logs":
        if (selected) void loadBuildLogs(selected, true);
        break;
      case "runtime":
        if (selected) void loadRuntime(selected, true);
        break;
      case "analytics":
        void loadAnalytics(true);
        break;
      case "traffic":
        void loadTraffic();
        break;
    }
  }, [tab, selected, loadOverview, loadDeployments, loadBuildLogs, loadRuntime, loadAnalytics, loadTraffic]);

  const visibleDeployments = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    if (!search) return deployments;
    return deployments.filter((deployment) =>
      [deployment.id, deployment.url, deployment.branch, deployment.commitMessage, deployment.commitSha, deployment.environment]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search)),
    );
  }, [deployments, filters.search]);

  const visibleLogEntries = useMemo(() => {
    if (!buildLog) return [];
    const search = logSearch.trim().toLowerCase();
    return buildLog.entries.filter((entry) => {
      if (onlyProblems && entry.level === "info") return false;
      if (search && !entry.text.toLowerCase().includes(search)) return false;
      return true;
    });
  }, [buildLog, logSearch, onlyProblems]);

  const visibleRuntime = useMemo(() => {
    if (!runtime) return [];
    const since = Date.now() - runtimeMinutes * 60_000;
    return runtime.entries.filter((entry) => {
      if (runtimeLevel !== "all" && entry.level !== runtimeLevel) return false;
      return entry.timestamp >= since;
    });
  }, [runtime, runtimeLevel, runtimeMinutes]);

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
          <p className="mt-1 text-[11px] text-ink/55">Sign in with the admin account to monitor the Vercel project.</p>
          <Link
            href="/login?redirect=/admin/vercel-monitor"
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
        <h1 className="flex-1 text-center text-[16px] font-extrabold">Vercel Monitor</h1>
        <button
          type="button"
          onClick={refreshCurrent}
          aria-label="Refresh"
          disabled={busy !== ""}
          className="grid size-8 place-items-center disabled:opacity-50"
        >
          {busy !== "" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
        </button>
      </header>

      <div className="px-3.5 pt-3 md:mx-auto md:max-w-[1120px] md:px-6 md:pt-5">
        <p className="flex flex-wrap items-center gap-1.5 text-[9.5px] text-ink/50">
          <Activity className="size-3" />
          Live from the Vercel API · {syncedAt ? `last sync ${new Date(syncedAt).toLocaleTimeString()}` : "not synced yet"}
          <span className="text-ink/30">·</span>
          Vercel frontend only — the Go API on Render is separate traffic
        </p>

        <div className="-mx-3.5 mt-2 flex gap-1.5 overflow-x-auto px-3.5 pb-1 no-scrollbar md:mx-0 md:px-0">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`h-8 shrink-0 rounded-full px-3 text-[10.5px] font-bold transition ${
                tab === item.id ? "bg-ink text-white" : "bg-white text-ink/60"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mt-2 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-3">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-red-700">{error}</p>
              <button
                type="button"
                onClick={refreshCurrent}
                className="mt-1 text-[10.5px] font-bold text-red-700 underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          </div>
        )}

        {/* ---------------- overview ---------------- */}
        {tab === "overview" && (
          <section className="mt-3 space-y-2">
            {!overview && busy === "overview" && <Skeleton rows={4} />}
            {overview && (
              <>
                <div className="rounded-2xl bg-white p-3.5">
                  <p className="text-[13px] font-extrabold">{overview.project}</p>
                  <p className="text-[9.5px] text-ink/50">
                    {overview.framework ? `${overview.framework} · ` : ""}
                    {overview.projectId} · last {overview.window} deployments
                    {overview.hasMore ? " (more available)" : ""}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-1.5 md:grid-cols-3">
                  {[
                    { label: "Deployments", value: formatNumber(overview.total), note: "in this window" },
                    { label: "Successful", value: formatNumber(overview.ready), note: "READY" },
                    { label: "Failed", value: formatNumber(overview.failed), note: "ERROR" },
                    { label: "Building", value: formatNumber(overview.building), note: "queued or running" },
                    { label: "Success rate", value: `${overview.successRate.toFixed(0)}%`, note: "finished builds" },
                    { label: "Canceled", value: formatNumber(overview.canceled), note: "canceled or blocked" },
                  ].map((card) => (
                    <div key={card.label} className="rounded-2xl bg-white px-3 py-2.5">
                      <p className="text-[9px] font-semibold uppercase tracking-wide text-ink/45">{card.label}</p>
                      <p className="mt-0.5 text-[19px] font-extrabold leading-none">{card.value}</p>
                      <p className="mt-1 text-[8.5px] text-ink/45">{card.note}</p>
                    </div>
                  ))}
                </div>

                {overview.latest ? (
                  <div className="rounded-2xl bg-white p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11.5px] font-extrabold">Latest deployment</p>
                      <span className={`rounded-full px-2 py-0.5 text-[8.5px] font-bold ${stateTone(overview.latest.state)}`}>
                        {overview.latest.state}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[10px] text-ink/55">
                      {overview.latest.commitMessage || overview.latest.name || overview.latest.id}
                    </p>
                    <p className="mt-0.5 text-[9.5px] text-ink/45">
                      {overview.latest.environment}
                      {overview.latest.branch ? ` · ${overview.latest.branch}` : ""} · {formatWhen(overview.latest.createdAt)}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {overview.latest.url && (
                        <a
                          href={overview.latest.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex h-8 items-center gap-1.5 rounded-full border border-ink/15 px-3 text-[10px] font-bold"
                        >
                          <ExternalLink className="size-3" /> Open
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void loadBuildLogs(overview.latest!)}
                        className="flex h-8 items-center gap-1.5 rounded-full bg-ink px-3 text-[10px] font-bold text-white"
                      >
                        <Terminal className="size-3" /> Build logs
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadRuntime(overview.latest!)}
                        className="flex h-8 items-center gap-1.5 rounded-full border border-ink/15 px-3 text-[10px] font-bold"
                      >
                        <Activity className="size-3" /> Runtime
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="rounded-2xl bg-white p-4 text-center text-[11px] text-ink/50">
                    Vercel returned no deployments for this project yet.
                  </p>
                )}

                <p className="px-1 text-[9px] leading-relaxed text-ink/40">
                  Counts cover the newest deployments Vercel returned, not a lifetime total. Vercel&apos;s API pages
                  through history rather than reporting a grand total, so nothing here is estimated.
                </p>
              </>
            )}
          </section>
        )}

        {/* ---------------- deployments ---------------- */}
        {tab === "deployments" && (
          <section className="mt-3 space-y-2">
            <div className="rounded-2xl bg-white p-2.5">
              <div className="flex flex-wrap gap-1.5">
                <label className="relative flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-ink/15 px-2.5">
                  <Search className="size-3.5 shrink-0 text-ink/40" />
                  <input
                    value={filters.search}
                    onChange={(event) => setFilters((prev) => ({ ...prev, search: event.target.value }))}
                    placeholder="Search commit, branch, id or URL"
                    className="min-w-0 flex-1 bg-transparent text-[11px] text-ink outline-none placeholder:text-ink/35"
                  />
                </label>
                <select
                  value={filters.state}
                  onChange={(event) => setFilters((prev) => ({ ...prev, state: event.target.value }))}
                  className="h-9 rounded-xl border border-ink/15 bg-white px-2 text-[10.5px] font-semibold text-ink outline-none"
                  aria-label="Filter by status"
                >
                  <option value="">All statuses</option>
                  <option value="READY">Ready</option>
                  <option value="ERROR">Error</option>
                  <option value="BUILDING">Building</option>
                  <option value="QUEUED">Queued</option>
                  <option value="CANCELED">Canceled</option>
                </select>
                <select
                  value={filters.target}
                  onChange={(event) => setFilters((prev) => ({ ...prev, target: event.target.value }))}
                  className="h-9 rounded-xl border border-ink/15 bg-white px-2 text-[10.5px] font-semibold text-ink outline-none"
                  aria-label="Filter by environment"
                >
                  <option value="">All environments</option>
                  <option value="production">Production</option>
                  <option value="preview">Preview</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setNextCursor(undefined);
                    void loadDeployments(true);
                  }}
                  className="flex h-9 items-center gap-1.5 rounded-xl bg-ink px-3 text-[10.5px] font-bold text-white"
                >
                  <RefreshCw className="size-3.5" /> Apply
                </button>
              </div>
              <p className="mt-1.5 px-1 text-[9px] text-ink/40">
                Status and environment are filtered by Vercel; the search box filters the rows already loaded here.
              </p>
            </div>

            {detail && (
              <div className="relative rounded-2xl border border-ink/10 bg-white p-3.5">
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  aria-label="Close details"
                  className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-black/[0.05]"
                >
                  <X className="size-3.5" />
                </button>
                <p className="text-[11.5px] font-extrabold">Deployment details</p>
                <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[9.5px]">
                  {[
                    ["ID", detail.id],
                    ["State", detail.state],
                    ["Environment", detail.environment],
                    ["Branch", detail.branch || "—"],
                    ["Commit", detail.commitSha ? detail.commitSha.slice(0, 10) : "—"],
                    ["Author", detail.commitAuthor || detail.creator || "—"],
                    ["Created", formatWhen(detail.createdAt)],
                    ["Ready", formatWhen(detail.readyAt)],
                    ["Source", detail.source || "—"],
                    ["URL", detail.url.replace(/^https?:\/\//, "")],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-ink/45">{label}</dt>
                      <dd className="truncate font-semibold text-ink/80">{value}</dd>
                    </div>
                  ))}
                </dl>
                {detail.commitMessage && (
                  <p className="mt-2 rounded-xl bg-[#F6F7F8] p-2 text-[10px] text-ink/70">{detail.commitMessage}</p>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {detail.url && (
                    <a
                      href={detail.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-8 items-center gap-1.5 rounded-full border border-ink/15 px-3 text-[10px] font-bold"
                    >
                      <ExternalLink className="size-3" /> Open deployment
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadBuildLogs(detail)}
                    className="flex h-8 items-center gap-1.5 rounded-full bg-ink px-3 text-[10px] font-bold text-white"
                  >
                    <Terminal className="size-3" /> Build logs
                  </button>
                </div>
              </div>
            )}

            {busy === "deployments" && deployments.length === 0 && <Skeleton rows={5} />}

            {deployments.length === 0 && busy !== "deployments" && (
              <p className="rounded-2xl bg-white p-4 text-center text-[11px] text-ink/50">
                No deployments match this filter.
              </p>
            )}

            <div className="space-y-1.5">
              {visibleDeployments.map((deployment) => (
                <div key={deployment.id} className="rounded-2xl bg-white p-3">
                  <div className="flex items-start gap-2">
                    <span className={`mt-0.5 rounded-full px-2 py-0.5 text-[8.5px] font-bold ${stateTone(deployment.state)}`}>
                      {deployment.state}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-extrabold">
                        {deployment.commitMessage || deployment.name || compactID(deployment.id)}
                      </p>
                      <p className="mt-0.5 truncate text-[9px] text-ink/50">
                        {compactID(deployment.id)} · {deployment.environment}
                        {deployment.branch ? ` · ${deployment.branch}` : ""}
                      </p>
                      <p className="text-[9px] text-ink/40">
                        {formatWhen(deployment.createdAt)} → {formatWhen(deployment.readyAt)}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => void loadDetail(deployment)}
                      className="flex h-7 items-center gap-1 rounded-full border border-ink/15 px-2.5 text-[9.5px] font-bold"
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => void loadBuildLogs(deployment)}
                      className="flex h-7 items-center gap-1 rounded-full border border-ink/15 px-2.5 text-[9.5px] font-bold"
                    >
                      <Terminal className="size-3" /> Logs
                    </button>
                    <button
                      type="button"
                      onClick={() => void loadRuntime(deployment)}
                      className="flex h-7 items-center gap-1 rounded-full border border-ink/15 px-2.5 text-[9.5px] font-bold"
                    >
                      <Activity className="size-3" /> Runtime
                    </button>
                    {deployment.url && (
                      <a
                        href={deployment.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-7 items-center gap-1 rounded-full border border-ink/15 px-2.5 text-[9.5px] font-bold"
                      >
                        <ExternalLink className="size-3" /> Open
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {hasMore && (
              <button
                type="button"
                onClick={() => void loadDeployments(false, true)}
                disabled={busy === "deployments"}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-ink/15 bg-white text-[11px] font-bold disabled:opacity-50"
              >
                {busy === "deployments" ? <Loader2 className="size-3.5 animate-spin" /> : <ChevronDown className="size-3.5" />}
                Load older deployments
              </button>
            )}
          </section>
        )}

        {/* ---------------- build logs ---------------- */}
        {tab === "logs" && (
          <section className="mt-3 space-y-2">
            {!selected && (
              <p className="rounded-2xl bg-white p-4 text-center text-[11px] text-ink/50">
                Open a deployment from the Deployments tab (or the latest one on Overview) to read its build output.
              </p>
            )}

            {selected && (
              <div className="rounded-2xl bg-white p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-extrabold">Build log · {compactID(selected.id)}</p>
                    <p className="text-[9px] text-ink/50">
                      {selected.commitMessage || selected.branch || selected.environment} · {formatWhen(selected.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadBuildLogs(selected, true)}
                    className="flex h-8 items-center gap-1 rounded-full bg-ink px-3 text-[10px] font-bold text-white"
                  >
                    {busy === "logs" ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
                    Refresh
                  </button>
                </div>
                {buildLog && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[9px] font-bold">
                      {buildLog.entries.length} lines
                    </span>
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-[9px] font-bold text-red-700">
                      {buildLog.errors} errors
                    </span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold text-amber-700">
                      {buildLog.warnings} warnings
                    </span>
                    {buildLog.exitCode !== undefined && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
                          buildLog.exitCode === 0 ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                        }`}
                      >
                        exit {buildLog.exitCode}
                      </span>
                    )}
                    {buildLog.truncated && (
                      <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[9px] font-bold">
                        first 2000 lines
                      </span>
                    )}
                  </div>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <label className="relative flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-ink/15 px-2.5">
                    <Search className="size-3.5 shrink-0 text-ink/40" />
                    <input
                      value={logSearch}
                      onChange={(event) => setLogSearch(event.target.value)}
                      placeholder="Search the build output"
                      className="min-w-0 flex-1 bg-transparent text-[10.5px] outline-none placeholder:text-ink/35"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setOnlyProblems((prev) => !prev)}
                    className={`h-8 rounded-xl px-2.5 text-[10px] font-bold ${
                      onlyProblems ? "bg-red-600 text-white" : "border border-ink/15 text-ink/60"
                    }`}
                  >
                    Errors &amp; warnings
                  </button>
                </div>
              </div>
            )}

            {busy === "logs" && <Skeleton rows={4} />}

            {buildLog && (
              <div className="overflow-hidden rounded-2xl bg-[#0F1115]">
                {visibleLogEntries.length === 0 ? (
                  <p className="p-4 text-center text-[10.5px] text-white/50">
                    {buildLog.entries.length === 0
                      ? "Vercel returned no build output for this deployment."
                      : "No lines match this filter."}
                  </p>
                ) : (
                  <div className="max-h-[60vh] overflow-auto p-2 font-mono text-[10px] leading-relaxed">
                    {visibleLogEntries.map((entry, index) => (
                      <div
                        key={`${entry.created}-${index}`}
                        className={`flex gap-2 border-l-2 px-1.5 py-0.5 ${
                          entry.level === "error"
                            ? "border-red-500 bg-red-500/10 text-red-200"
                            : entry.level === "warning"
                              ? "border-amber-400 bg-amber-400/10 text-amber-100"
                              : "border-transparent text-white/75"
                        }`}
                      >
                        <span className="w-[62px] shrink-0 text-white/25">{formatClock(entry.created)}</span>
                        <span className="whitespace-pre-wrap break-words">{entry.text}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* ---------------- runtime ---------------- */}
        {tab === "runtime" && (
          <section className="mt-3 space-y-2">
            {!selected && (
              <p className="rounded-2xl bg-white p-4 text-center text-[11px] text-ink/50">
                Pick a deployment from the Deployments tab to read its runtime logs.
              </p>
            )}

            {selected && (
              <div className="rounded-2xl bg-white p-3">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-extrabold">Runtime · {compactID(selected.id)}</p>
                    <p className="text-[9px] text-ink/50">{selected.environment} · {formatWhen(selected.createdAt)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadRuntime(selected, true)}
                    className="flex h-8 items-center gap-1 rounded-full bg-ink px-3 text-[10px] font-bold text-white"
                  >
                    {busy === "runtime" ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
                    Refresh
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <select
                    value={runtimeLevel}
                    onChange={(event) => setRuntimeLevel(event.target.value)}
                    className="h-8 rounded-xl border border-ink/15 bg-white px-2 text-[10px] font-semibold"
                    aria-label="Filter by severity"
                  >
                    <option value="all">All levels</option>
                    <option value="error">Errors</option>
                    <option value="warning">Warnings</option>
                    <option value="info">Info</option>
                  </select>
                  <select
                    value={runtimeMinutes}
                    onChange={(event) => setRuntimeMinutes(Number(event.target.value))}
                    className="h-8 rounded-xl border border-ink/15 bg-white px-2 text-[10px] font-semibold"
                    aria-label="Time range"
                  >
                    <option value={15}>Last 15 min</option>
                    <option value={60}>Last hour</option>
                    <option value={360}>Last 6 hours</option>
                    <option value={1440}>Last 24 hours</option>
                  </select>
                  <span className="flex h-8 items-center rounded-xl bg-black/[0.06] px-2 text-[9.5px] font-semibold text-ink/60">
                    {visibleRuntime.length} shown
                  </span>
                </div>
                <p className="mt-1.5 text-[9px] leading-relaxed text-ink/40">
                  Vercel streams the most recent runtime entries for the deployment; the severity and time filters apply
                  to that stream. Nothing is filled in when Vercel sends no rows.
                </p>
              </div>
            )}

            {busy === "runtime" && <Skeleton rows={4} />}

            {runtime && !runtime.available && (
              <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <div>
                  <p className="text-[11px] font-bold text-amber-800">Runtime logs are not available</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-amber-800/80">{runtime.reason}</p>
                </div>
              </div>
            )}

            {runtime?.available && visibleRuntime.length === 0 && (
              <p className="rounded-2xl bg-white p-4 text-center text-[11px] text-ink/50">
                {runtime.entries.length === 0 ? "No runtime entries for this deployment." : "No entries in that range."}
              </p>
            )}

            {runtime?.available && visibleRuntime.length > 0 && (
              <div className="overflow-hidden rounded-2xl bg-[#0F1115]">
                <div className="max-h-[60vh] divide-y divide-white/5 overflow-auto p-2 font-mono text-[10px]">
                  {visibleRuntime.map((entry, index) => (
                    <div key={`${entry.timestamp}-${index}`} className="px-1.5 py-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[8.5px] font-bold uppercase ${
                            entry.level === "error"
                              ? "bg-red-500/20 text-red-200"
                              : entry.level === "warning"
                                ? "bg-amber-400/20 text-amber-100"
                                : "bg-white/10 text-white/60"
                          }`}
                        >
                          {entry.level || "log"}
                        </span>
                        {entry.method && <span className="text-white/40">{entry.method}</span>}
                        {entry.path && <span className="text-white/70">{entry.path}</span>}
                        {entry.status ? (
                          <span className={entry.status >= 500 ? "text-red-300" : entry.status >= 400 ? "text-amber-300" : "text-emerald-300"}>
                            {entry.status}
                          </span>
                        ) : null}
                        <span className="ml-auto text-white/25">{formatClock(entry.timestamp)}</span>
                      </div>
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-white/75">{entry.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* ---------------- analytics ---------------- */}
        {tab === "analytics" && (
          <section className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[1, 7, 30].map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => {
                    setAnalyticsDays(days);
                    void loadAnalytics(true, days);
                  }}
                  className={`h-8 rounded-full px-3 text-[10px] font-bold ${
                    analyticsDays === days ? "bg-ink text-white" : "bg-white text-ink/60"
                  }`}
                >
                  {days === 1 ? "24 hours" : `${days} days`}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void loadAnalytics(true)}
                className="ml-auto flex h-8 items-center gap-1 rounded-full bg-white px-3 text-[10px] font-bold text-ink/70"
              >
                {busy === "analytics" ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
                Refresh
              </button>
            </div>

            {busy === "analytics" && !analytics && <Skeleton rows={3} />}

            {analytics && !analytics.available && (
              <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <div>
                  <p className="text-[11px] font-bold text-amber-800">Web Analytics is not available</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-amber-800/80">{analytics.reason}</p>
                </div>
              </div>
            )}

            {analytics?.available && (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="rounded-2xl bg-white px-3 py-2.5">
                    <p className="text-[9px] font-semibold uppercase tracking-wide text-ink/45">Page views</p>
                    <p className="mt-0.5 text-[19px] font-extrabold leading-none">{formatNumber(analytics.pageviews)}</p>
                  </div>
                  <div className="rounded-2xl bg-white px-3 py-2.5">
                    <p className="text-[9px] font-semibold uppercase tracking-wide text-ink/45">Visitors</p>
                    <p className="mt-0.5 text-[19px] font-extrabold leading-none">{formatNumber(analytics.visitors)}</p>
                  </div>
                </div>

                <div className="rounded-2xl bg-white p-3">
                  <p className="flex items-center gap-1.5 text-[11.5px] font-extrabold">
                    <BarChart3 className="size-3.5" /> Daily traffic
                  </p>
                  {analytics.daily.length === 0 ? (
                    <p className="mt-2 text-[10px] text-ink/50">No daily rows in this window.</p>
                  ) : (
                    <div className="mt-2 space-y-1">
                      {analytics.daily.map((point) => {
                        const max = Math.max(...analytics.daily.map((row) => row.pageviews), 1);
                        return (
                          <div key={point.key} className="flex items-center gap-2">
                            <span className="w-[70px] shrink-0 text-[9px] text-ink/50">{point.key}</span>
                            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/[0.05]">
                              <div
                                className="h-full rounded-full bg-[#1a73e8]"
                                style={{ width: `${Math.max(2, (point.pageviews / max) * 100)}%` }}
                              />
                            </div>
                            <span className="w-[46px] shrink-0 text-right text-[9px] font-semibold text-ink/60">
                              {formatNumber(point.pageviews)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {[
                  { title: "Top pages", rows: analytics.topPages },
                  { title: "Referrers", rows: analytics.referrers },
                  { title: "Countries", rows: analytics.countries },
                  { title: "Devices", rows: analytics.devices },
                ].map((block) => (
                  <div key={block.title} className="rounded-2xl bg-white p-3">
                    <p className="text-[11.5px] font-extrabold">{block.title}</p>
                    {block.rows.length === 0 ? (
                      <p className="mt-1 text-[10px] text-ink/45">Nothing returned for this window.</p>
                    ) : (
                      <div className="mt-1.5 space-y-1">
                        {block.rows.map((row) => (
                          <div key={`${block.title}-${row.key}`} className="flex items-center gap-2">
                            <span className="min-w-0 flex-1 truncate text-[10px] text-ink/70">{row.key || "unknown"}</span>
                            <span className="text-[9.5px] font-semibold text-ink/50">
                              {formatNumber(row.pageviews)} views
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}

            <div className="flex items-start gap-2 rounded-2xl bg-white p-3">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-ink/35" />
              <div>
                <p className="text-[10.5px] font-bold">Speed Insights</p>
                <p className="mt-0.5 text-[9.5px] leading-relaxed text-ink/50">
                  {analytics?.speedInsights.reason ||
                    "Core Web Vitals are read in the Vercel dashboard; there is no public REST endpoint for them."}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* ---------------- traffic ---------------- */}
        {tab === "traffic" && (
          <section className="mt-3 space-y-2">
            {busy === "traffic" && !traffic && <Skeleton rows={2} />}

            {traffic && (
              <>
                <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3">
                  <Server className="mt-0.5 size-4 shrink-0 text-amber-600" />
                  <div>
                    <p className="text-[11px] font-bold text-amber-800">
                      Vercel request and status-code counts are not exposed here
                    </p>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-amber-800/80">{traffic.reason}</p>
                  </div>
                </div>

                <div className="rounded-2xl bg-white p-3">
                  <p className="text-[11.5px] font-extrabold">What this page does and does not count</p>
                  <p className="mt-1 rounded-xl bg-[#F6F7F8] p-2 text-[9.5px] leading-relaxed text-ink/65">
                    {traffic.scope}
                  </p>
                  <ul className="mt-2 space-y-1">
                    {traffic.notes.map((note) => (
                      <li key={note} className="flex gap-1.5 text-[9.5px] leading-relaxed text-ink/60">
                        <Clock className="mt-0.5 size-3 shrink-0 text-ink/30" />
                        {note}
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
