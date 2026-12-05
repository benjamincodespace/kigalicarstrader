"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, HardDrive, Loader2, Lock, RefreshCw, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { B2StorageCheck } from "@/lib/types";

function Mark({ ok }: { ok: boolean }) {
  return (
    <span
      className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full ${
        ok ? "bg-green-600 text-white" : "bg-ink/10 text-ink/60"
      }`}
    >
      {ok ? <Check className="size-2.5" strokeWidth={3} /> : <X className="size-2.5" strokeWidth={3} />}
    </span>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-3.5">
      <h2 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink/45">{title}</h2>
      <div className="mt-2 divide-y divide-ink/5">{children}</div>
    </section>
  );
}

/**
 * Admin-only diagnosis of the API's B2 setup. It reports whether each variable
 * is set (never its value), whether the host a signed upload points at
 * resolves, and what one real test write to the bucket returns. A browser
 * blocked by CORS never reaches the API, so this covers the server half only.
 */
export function AdminStorageCheck() {
  const { user, loading } = useAuth();
  const [report, setReport] = useState<B2StorageCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isAdmin = user?.role === "admin";

  const run = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.b2Check();
      setReport(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not run the storage check");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin && !report) void run();
  }, [isAdmin, report, run]);

  if (!loading && !isAdmin) {
    return (
      <main className="app-column flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <Lock className="size-9" />
        <p className="mt-3 text-[13px] font-extrabold">Administrators only</p>
        <p className="mt-1 text-[11px] text-ink/55">Sign in with the admin account to check B2 storage.</p>
        <Link
          href="/login?redirect=/admin/storage"
          className="mt-4 inline-flex h-10 items-center rounded-full bg-ink px-5 text-[12px] font-bold text-white"
        >
          Sign in
        </Link>
      </main>
    );
  }

  const healthy = Boolean(report?.configured && report.host.resolves && report.upload.ok);

  return (
    <main className="app-column min-h-dvh bg-[#F4F4F5] pb-28">
      <header className="flex items-center gap-2 bg-ink px-4 pb-4 pt-4 text-white">
        <Link href="/admin/menu" aria-label="Back" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[15px] font-extrabold">Storage check</h1>
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy}
          aria-label="Run the check again"
          className="grid size-8 place-items-center disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
        </button>
      </header>

      <div className="space-y-2.5 px-3.5 pt-3.5 md:mx-auto md:max-w-[1120px] md:px-6">
        <p className="px-1 text-[10.5px] leading-snug text-ink/55">
          Covers the API side only. A browser blocked by the bucket&apos;s CORS rule never reaches the API — that
          appears as &ldquo;could not reach B2 storage&rdquo; on the upload form.
        </p>

        {error && (
          <p role="alert" className="rounded-xl bg-white px-3 py-2 text-[11px] text-red-600">
            {error}
          </p>
        )}

        {busy && !report && (
          <div className="grid place-items-center rounded-2xl bg-white py-10">
            <Loader2 className="size-5 animate-spin" />
          </div>
        )}

        {report && (
          <>
            <p
              className={`rounded-2xl px-3.5 py-3 text-[11.5px] font-semibold ${
                healthy ? "bg-green-50 text-green-700" : "bg-white text-ink"
              }`}
            >
              {healthy
                ? "Storage is configured and a test upload to the bucket succeeded."
                : "Storage is not ready — the first failing step below is the one to fix."}
            </p>

            <Card title="API variables">
              {report.variables.map((variable) => (
                <div key={variable.name} className="flex items-start gap-2 py-2">
                  <Mark ok={variable.set} />
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[11px] font-bold">{variable.name}</p>
                    <p className="mt-0.5 text-[9.5px] leading-snug text-ink/50">{variable.hint}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                      variable.set ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"
                    }`}
                  >
                    {variable.set ? "set" : "missing"}
                  </span>
                </div>
              ))}
              <p className="py-2 text-[9.5px] leading-snug text-ink/50">
                An empty <span className="font-mono">B2_PUBLIC_URL</span> is fine: image links then point at the
                bucket&apos;s S3 address.
              </p>
            </Card>

            <Card title="Signed upload host">
              <div className="flex items-start gap-2 py-2">
                <Mark ok={report.host.resolves} />
                <div className="min-w-0 flex-1">
                  <p className="break-all font-mono text-[11px] font-bold">
                    {report.host.name || report.endpoint || "—"}
                  </p>
                  {report.host.error ? (
                    <p className="mt-1 break-words text-[9.5px] leading-snug text-red-600">{report.host.error}</p>
                  ) : (
                    <p className="mt-1 break-words text-[9.5px] leading-snug text-ink/50">
                      {report.host.addresses?.join(", ") || "not checked"}
                    </p>
                  )}
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                    report.host.resolves ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"
                  }`}
                >
                  {report.host.resolves ? "resolves" : "fails"}
                </span>
              </div>
            </Card>

            <Card title="Test upload">
              <div className="flex items-start gap-2 py-2">
                <Mark ok={report.upload.ok} />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold">
                    {report.upload.ok
                      ? "The API wrote a test object to the bucket"
                      : report.upload.attempted
                        ? "The bucket refused the test write"
                        : "Not attempted"}
                  </p>
                  <p className="mt-1 break-words text-[9.5px] leading-snug text-ink/50">
                    {[
                      report.upload.status ? `HTTP ${report.upload.status}` : "",
                      report.upload.millis ? `${report.upload.millis} ms` : "",
                      report.upload.cleanedUp ? "test object deleted" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </p>
                  {report.upload.detail && (
                    <p className="mt-1 break-words text-[9.5px] leading-snug text-ink/60">{report.upload.detail}</p>
                  )}
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                    report.upload.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"
                  }`}
                >
                  {report.upload.ok ? "ok" : report.upload.attempted ? "failed" : "skipped"}
                </span>
              </div>
            </Card>

            <p className="flex items-start gap-2 px-1 text-[9.5px] leading-snug text-ink/45">
              <HardDrive className="mt-0.5 size-3 shrink-0" />
              Values are never shown here; only whether they are set. Change them on the API host and restart it —
              this check reads the running process.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
