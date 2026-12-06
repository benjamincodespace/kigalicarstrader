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

function Pill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
        ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"
      }`}
    >
      {label}
    </span>
  );
}

/** One verdict about how visitors get the image bytes. */
function deliveryMessage(report: B2StorageCheck): { ok: boolean; text: string } {
  if (!report.configured) {
    return { ok: false, text: "Storage is not configured, so there are no photos to serve either way." };
  }
  const delivery = report.delivery;
  if (delivery.mode === "bucket" && delivery.reachable) {
    return { ok: true, text: "Photos load straight from B2, so Render pays no bandwidth for them." };
  }
  if (delivery.mode === "bucket") {
    return {
      ok: false,
      text: "B2_PUBLIC_URL is set, but the bucket did not serve the probe photo, so photos stay on the API until it does. Fix the address or make the bucket public.",
    };
  }
  return {
    ok: false,
    text: "Every photo is streamed by the API, so Render pays their bandwidth. Set B2_PUBLIC_URL to move them off it.",
  };
}

/** A 2x2 PNG: the bucket only accepts the image types the site stores. */
async function makeProbePhoto(): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 2;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#2563eb";
    context.fillRect(0, 0, 2, 2);
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("This browser could not build a test photo");
  return blob;
}

/** Loads an <img>, which is what a visitor's browser does: no CORS needed. */
function photoLoads(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image();
    const finish = (ok: boolean) => resolve(ok);
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    image.src = url;
    window.setTimeout(() => finish(false), 15000);
  });
}

type BrowserProbe = {
  wrote: boolean;
  writeStatus?: number;
  writeNote?: string;
  loaded: boolean;
  fromBucket: boolean;
  removed: boolean;
};

/**
 * Admin-only diagnosis of the API's B2 setup. It reports whether each variable
 * is set (never its value), whether the host a signed upload points at
 * resolves, whether photos are served straight from B2 or streamed by the API,
 * what the bucket answers to a browser's CORS preflight, and the result of one
 * real test write (from the API and from this browser).
 */
export function AdminStorageCheck() {
  const { user, loading } = useAuth();
  const [report, setReport] = useState<B2StorageCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [probing, setProbing] = useState(false);
  const [probe, setProbe] = useState<BrowserProbe | null>(null);
  const [probeError, setProbeError] = useState("");
  const isAdmin = user?.role === "admin";

  const run = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      // The API answers what the bucket would allow for this site's origin.
      const origin = typeof window === "undefined" ? undefined : window.location.origin;
      const { data } = await api.b2Check(origin);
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

  // Uploads one tiny photo the same way the listing form does: the browser
  // PUTs it to the signed B2 URL, then loads the address visitors would get.
  // That is the only way to prove the CORS rule and the public address really
  // work from a browser; the API-side probe cannot see either.
  const runBrowserTest = useCallback(async () => {
    setProbing(true);
    setProbeError("");
    setProbe(null);
    try {
      const photo = await makeProbePhoto();
      const { data: params } = await api.uploadSignature("kigalicarstrader/vehicles", "png", photo.size);
      let wrote = false;
      let writeStatus: number | undefined;
      let writeNote = "";
      try {
        const res = await fetch(params.uploadUrl, {
          method: params.method,
          headers: params.headers,
          body: photo,
        });
        writeStatus = res.status;
        wrote = res.ok;
        if (!wrote) writeNote = `B2 answered HTTP ${res.status}, so the browser could not write the photo.`;
      } catch {
        writeNote =
          "The browser's PUT never got a response. That is what a missing bucket CORS rule looks like, and the upload form falls back to the API.";
      }
      const fromBucket = /^https?:\/\//i.test(params.publicUrl);
      const loaded = wrote ? await photoLoads(params.publicUrl) : false;
      let removed = false;
      if (wrote) {
        try {
          await api.deleteUpload(params.key);
          removed = true;
        } catch {
          removed = false;
        }
      }
      setProbe({ wrote, writeStatus, writeNote, loaded, fromBucket, removed });
    } catch (err) {
      setProbeError(
        err instanceof ApiError ? err.message : err instanceof Error ? err.message : "The browser test could not run",
      );
    } finally {
      setProbing(false);
    }
  }, []);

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

  const uploadsWork = Boolean(report?.configured && report.host.resolves && report.upload.ok);
  const delivery = report ? deliveryMessage(report) : null;
  const direct = report?.direct;
  const deliveryFromBucket = Boolean(report?.delivery.mode === "bucket" && report.delivery.reachable);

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
          Reports whether uploads reach the bucket and whether photos still pass through the API. The browser test
          uploads one tiny photo from this device, so it also covers the bucket&apos;s CORS rule.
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
            <div className="space-y-2">
              <p
                className={`rounded-2xl px-3.5 py-3 text-[11.5px] font-semibold ${
                  uploadsWork ? "bg-green-50 text-green-700" : "bg-white text-ink"
                }`}
              >
                {uploadsWork
                  ? "Uploads work: the API wrote and deleted a test object in the bucket."
                  : "Uploads are not ready — the first failing step below is the one to fix."}
              </p>
              {delivery && (
                <p
                  className={`rounded-2xl px-3.5 py-3 text-[11.5px] font-semibold ${
                    delivery.ok ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {delivery.text}
                </p>
              )}
            </div>

            <Card title="Photo delivery">
              <div className="flex items-start gap-2 py-2">
                <Mark ok={deliveryFromBucket} />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold">
                    {report.delivery.mode === "bucket"
                      ? deliveryFromBucket
                        ? "Served by the bucket or CDN"
                        : "Public address unproven — photos stay on the API"
                      : report.delivery.mode === "api"
                        ? "Streamed by the API"
                        : "Not configured"}
                  </p>
                  <p className="mt-1 break-all font-mono text-[9.5px] leading-snug text-ink/50">
                    {report.delivery.publicBase || "no B2_PUBLIC_URL"}
                  </p>
                  {report.delivery.detail && (
                    <p className="mt-1 break-words text-[9.5px] leading-snug text-ink/60">{report.delivery.detail}</p>
                  )}
                  {deliveryFromBucket && (
                    <p className="mt-1 break-words text-[9.5px] leading-snug text-ink/45">
                      Old <span className="font-mono">/api/v1/media/…</span> links redirect here too, so photos saved
                      before this setting move with it.
                    </p>
                  )}
                </div>
                <Pill
                  ok={deliveryFromBucket}
                  label={report.delivery.mode === "bucket" ? "from B2" : report.delivery.mode === "api" ? "via API" : "—"}
                />
              </div>
            </Card>

            <Card title="Direct upload (browser → B2)">
              <div className="flex items-start gap-2 py-2">
                <Mark ok={Boolean(direct?.allowed)} />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold">
                    {direct?.allowed
                      ? "The bucket allows a browser PUT from this site"
                      : direct?.attempted
                        ? "The bucket's preflight does not allow a direct upload"
                        : "Not checked"}
                  </p>
                  <p className="mt-1 break-words text-[9.5px] leading-snug text-ink/50">
                    {[
                      direct?.status ? `HTTP ${direct.status}` : "",
                      direct?.origin ? `from ${direct.origin}` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </p>
                  {direct?.detail && (
                    <p className="mt-1 break-words text-[9.5px] leading-snug text-ink/60">{direct.detail}</p>
                  )}
                </div>
                <Pill
                  ok={Boolean(direct?.allowed)}
                  label={direct?.allowed ? "allowed" : direct?.attempted ? "blocked" : "skipped"}
                />
              </div>

              <div className="space-y-2 py-2">
                <button
                  type="button"
                  onClick={() => void runBrowserTest()}
                  disabled={probing || !report.configured}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-[11px] font-bold text-white disabled:opacity-50"
                >
                  {probing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                  {probing ? "Uploading a test photo…" : "Test upload from this browser"}
                </button>
                {probeError && <p className="text-[9.5px] leading-snug text-red-600">{probeError}</p>}
              </div>

              {probe && (
                <div className="space-y-2 py-2">
                  <div className="flex items-start gap-2">
                    <Mark ok={probe.wrote} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold">
                        {probe.wrote ? "This browser wrote the photo straight to B2" : "This browser's PUT to B2 failed"}
                      </p>
                      <p className="mt-1 break-words text-[9.5px] leading-snug text-ink/55">
                        {probe.wrote ? "" : probe.writeNote}
                        {probe.wrote && !probe.removed
                          ? "The test photo could not be deleted; the cleanup job removes it later."
                          : ""}
                      </p>
                      {probe.wrote && probe.removed && (
                        <p className="mt-1 text-[9.5px] leading-snug text-ink/45">Test photo deleted again.</p>
                      )}
                    </div>
                    <Pill ok={probe.wrote} label={probe.wrote ? "direct" : "blocked"} />
                  </div>
                  {probe.wrote && (
                    <div className="flex items-start gap-2">
                      <Mark ok={probe.loaded} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold">
                          {probe.loaded
                            ? probe.fromBucket
                              ? "The photo loads straight from B2"
                              : "The photo loads through the API"
                            : "The photo did not load"}
                        </p>
                        <p className="mt-1 break-words text-[9.5px] leading-snug text-ink/55">
                          {probe.loaded
                            ? probe.fromBucket
                              ? "A browser without credentials fetched the image bytes from storage, so the saving is live."
                              : "The link points at the API, so every view of this photo uses Render bandwidth."
                            : "The stored photo came back broken. Check the public address and the bucket's read permission."}
                        </p>
                      </div>
                      <Pill ok={probe.loaded} label={probe.loaded ? "loads" : "broken"} />
                    </div>
                  )}
                </div>
              )}
            </Card>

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
                <span className="font-mono">B2_PUBLIC_URL</span> is what moves photos off the API. Without it every
                photo, and every upload, goes through the API.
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

            <Card title="Test write (API → bucket)">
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
