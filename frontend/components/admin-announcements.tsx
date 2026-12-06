"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ImagePlus, Loader2, Lock, Megaphone, Trash2, X } from "lucide-react";
import { SessionExpiredLink } from "@/components/session-expired-link";
import { api, ApiError, isSessionExpired, prepareImage, uploadErrorMessage, uploadImage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import type { Announcement } from "@/lib/types";

const TEXT_LIMIT = 2000;

/**
 * Composing panel for the home page announcements: a post is either text alone
 * or text with one photo, which is uploaded to B2 through the API like every
 * other image on the site.
 */
export function AdminAnnouncements() {
  const { user, loading } = useAuth();
  const [items, setItems] = useState<Announcement[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [text, setText] = useState("");
  const [image, setImage] = useState<{ url: string; publicId: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [signInNeeded, setSignInNeeded] = useState(false);
  const [removing, setRemoving] = useState("");
  const [confirming, setConfirming] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const isAdmin = user?.role === "admin";

  useEffect(() => {
    if (!isAdmin) {
      setListLoading(false);
      return;
    }
    let live = true;
    api
      .announcements()
      .then(({ data }) => live && setItems(data))
      .catch((err) => live && setError(err instanceof ApiError ? err.message : "Could not load the announcements"))
      .finally(() => live && setListLoading(false));
    return () => {
      live = false;
    };
  }, [isAdmin]);

  async function onFile(file: File | undefined) {
    if (!file || uploading) return;
    setUploading(true);
    setError("");
    setSignInNeeded(false);
    try {
      const smaller = await prepareImage(file);
      const { data: params } = await api.uploadSignature(
        "kigalicarstrader/announcements",
        smaller.name.split(".").pop() ?? "jpg",
        smaller.size,
      );
      setImage(await uploadImage(smaller, params));
    } catch (err) {
      setError(uploadErrorMessage(err, "The photo could not be uploaded. Please try again."));
      setSignInNeeded(isSessionExpired(err));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function publish() {
    const body = text.trim();
    if (!body || publishing) return;
    setPublishing(true);
    setError("");
    try {
      const { data } = await api.createAnnouncement(body, image?.url ?? "", image?.publicId ?? "");
      setItems((prev) => [data, ...prev]);
      setText("");
      setImage(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not publish the announcement");
    } finally {
      setPublishing(false);
    }
  }

  async function remove(id: string) {
    setRemoving(id);
    setError("");
    try {
      await api.deleteAnnouncement(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setConfirming("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not remove that announcement");
    } finally {
      setRemoving("");
    }
  }

  if (!loading && !isAdmin) {
    return (
      <main className="app-column flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <Lock className="size-9" />
        <h1 className="mt-4 text-xl font-extrabold">Administrator only</h1>
        <Link href="/" className="mt-4 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white">
          Back to home
        </Link>
      </main>
    );
  }

  return (
    <main className="app-column min-h-dvh bg-[#F4F4F5] pb-28">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href="/admin/menu" aria-label="Back" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-white/50">Admin</p>
          <h1 className="text-[16px] font-extrabold">Announcements</h1>
        </div>
      </header>

      <div className="px-3.5 pt-3 md:mx-auto md:grid md:max-w-[1120px] md:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] md:items-start md:gap-5 md:px-6 md:pt-6">
        <section className="rounded-2xl bg-white p-4 md:sticky md:top-[5.5rem]">
          <p className="text-[13px] font-extrabold">New announcement</p>
          <p className="mt-1 text-[10.5px] leading-snug text-ink/55">
            It appears at the top of the home page straight away, as text alone or with one photo.
          </p>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            maxLength={TEXT_LIMIT}
            placeholder="What should buyers know today?"
            className="mt-3 min-h-[130px] w-full resize-y rounded-xl bg-[#F5F5F6] p-3 text-[12px] leading-snug outline-none placeholder:text-ink/35"
          />
          <div className="mt-1 flex items-center justify-between text-[9.5px] text-ink/40">
            <span>Text is required, the photo is optional.</span>
            <span>
              {text.length}/{TEXT_LIMIT}
            </span>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void onFile(e.target.files?.[0])}
            className="hidden"
          />

          {image ? (
            <div className="relative mt-3 overflow-hidden rounded-xl bg-[#F1F1F2]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.url} alt="" className="max-h-56 w-full object-cover" />
              <button
                type="button"
                onClick={() => setImage(null)}
                aria-label="Remove the photo"
                className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/65 text-white"
              >
                <X className="size-3.5" strokeWidth={2.6} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full border border-ink/15 bg-white text-[11.5px] font-bold disabled:opacity-60"
            >
              {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
              {uploading ? "Uploading…" : "Add a photo"}
            </button>
          )}

          <button
            type="button"
            onClick={() => void publish()}
            disabled={publishing || uploading || !text.trim()}
            className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[12.5px] font-bold text-white disabled:opacity-50"
          >
            {publishing ? <Loader2 className="size-4 animate-spin" /> : <Megaphone className="size-4" strokeWidth={2.4} />}
            {publishing ? "Publishing…" : "Publish announcement"}
          </button>

          {error && (
            <p role="alert" className="mt-2 text-[10.5px] font-medium text-red-600">
              {error}{" "}
              {signInNeeded && <SessionExpiredLink next="/admin/announcements" />}
            </p>
          )}
        </section>

        <section className="mt-4 space-y-3 md:mt-0">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[13px] font-extrabold">Published</h2>
            <span className="text-[10px] font-semibold text-ink/45">{items.length}</span>
          </div>

          {listLoading ? (
            <p className="flex items-center gap-2 rounded-2xl bg-white px-4 py-5 text-[11px] text-ink/50">
              <Loader2 className="size-3.5 animate-spin" /> Loading announcements…
            </p>
          ) : items.length === 0 ? (
            <p className="rounded-2xl bg-white px-4 py-8 text-center text-[11px] text-ink/50">
              Nothing published yet. Write an announcement above and it appears here.
            </p>
          ) : (
            items.map((item) => (
              <article key={item.id} className="flex gap-3 rounded-2xl bg-white p-3">
                {item.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.imageUrl}
                    alt=""
                    loading="lazy"
                    className="size-16 shrink-0 rounded-xl object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-3 whitespace-pre-line text-[11.5px] leading-snug">{item.text}</p>
                  <p className="mt-1 text-[9.5px] text-ink/45">
                    {item.authorName} · {timeAgo(item.createdAt)}
                  </p>
                </div>
                {confirming === item.id ? (
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <button
                      type="button"
                      onClick={() => setConfirming("")}
                      disabled={removing === item.id}
                      className="h-8 rounded-full border border-ink/20 px-3 text-[10px] font-bold"
                    >
                      Keep
                    </button>
                    <button
                      type="button"
                      onClick={() => void remove(item.id)}
                      disabled={removing === item.id}
                      className="inline-flex h-8 items-center gap-1 rounded-full bg-red-600 px-3 text-[10px] font-bold text-white disabled:opacity-60"
                    >
                      {removing === item.id && <Loader2 className="size-3 animate-spin" />}
                      Delete
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirming(item.id)}
                    aria-label="Delete this announcement"
                    className="grid size-8 shrink-0 place-items-center self-start rounded-full text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="size-4" strokeWidth={2.2} />
                  </button>
                )}
              </article>
            ))
          )}
        </section>
      </div>
    </main>
  );
}
