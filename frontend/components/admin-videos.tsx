"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ExternalLink, Loader2, Lock, Play, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Video } from "@/lib/types";

const platformNames: Record<string, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  facebook: "Facebook",
  x: "X",
  vimeo: "Vimeo",
};

/**
 * Turns a pasted link into a player address for the platforms that allow
 * embedding. Only a link is ever used — no video file is stored here.
 */
function embedSrc(video: Video): string | null {
  try {
    const url = new URL(video.url);
    const host = url.hostname.replace(/^www\./, "");
    if (video.platform === "youtube") {
      if (host === "youtu.be") return `https://www.youtube.com/embed/${url.pathname.slice(1)}`;
      const id = url.searchParams.get("v") ?? url.pathname.match(/\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (video.platform === "tiktok") {
      const id = url.pathname.match(/\/video\/(\d+)/)?.[1];
      return id ? `https://www.tiktok.com/embed/v2/${id}` : null;
    }
    if (video.platform === "instagram") {
      const match = url.pathname.match(/\/(p|reel|tv)\/([\w-]+)/);
      return match ? `https://www.instagram.com/${match[1]}/${match[2]}/embed` : null;
    }
    if (video.platform === "vimeo") {
      const id = url.pathname.match(/(\d+)/)?.[1];
      return id ? `https://player.vimeo.com/video/${id}` : null;
    }
    if (video.platform === "facebook") {
      return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(video.url)}`;
    }
    return null;
  } catch {
    return null;
  }
}

export function AdminVideos() {
  const { user, loading } = useAuth();
  const [videos, setVideos] = useState<Video[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState("");
  const [confirming, setConfirming] = useState("");

  const isAdmin = user?.role === "admin";

  useEffect(() => {
    if (!isAdmin) {
      setListLoading(false);
      return;
    }
    let live = true;
    api
      .adminVideos()
      .then(({ data }) => live && setVideos(data))
      .catch((err) => live && setError(err instanceof ApiError ? err.message : "Could not load the videos"))
      .finally(() => live && setListLoading(false));
    return () => {
      live = false;
    };
  }, [isAdmin]);

  async function add() {
    const link = url.trim();
    if (!link || adding) return;
    setAdding(true);
    setError("");
    try {
      const { data } = await api.addVideo(link, title.trim());
      setVideos((prev) => [data, ...prev]);
      setUrl("");
      setTitle("");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not save that link. Use a YouTube, TikTok, Instagram, Facebook, X or Vimeo address.",
      );
    } finally {
      setAdding(false);
    }
  }

  async function remove(id: string) {
    setRemoving(id);
    setError("");
    try {
      await api.deleteVideo(id);
      setVideos((prev) => prev.filter((v) => v.id !== id));
      setConfirming("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not remove that video");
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
          <h1 className="text-[16px] font-extrabold">Videos</h1>
        </div>
      </header>

      <div className="px-3.5 pt-3 md:mx-auto md:max-w-[620px] md:px-6">
        <section className="rounded-2xl bg-white p-4">
          <p className="text-[13px] font-extrabold">Add a video link</p>
          <p className="mt-1 text-[10.5px] leading-snug text-ink/55">
            Paste a YouTube, TikTok, Instagram, Facebook, X or Vimeo address. Only the link is saved — the video stays
            on its platform, no file is uploaded.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
            className="mt-3 space-y-2"
          >
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.tiktok.com/@user/video/1234…"
              inputMode="url"
              autoComplete="off"
              className="h-11 w-full rounded-xl bg-[#F5F5F6] px-3 text-[12px] outline-none placeholder:text-ink/35"
            />
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (optional)"
              maxLength={120}
              className="h-11 w-full rounded-xl bg-[#F5F5F6] px-3 text-[12px] outline-none placeholder:text-ink/35"
            />
            <button
              type="submit"
              disabled={adding || !url.trim()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[12.5px] font-bold text-white disabled:opacity-50"
            >
              {adding ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" strokeWidth={2.4} />}
              {adding ? "Saving…" : "Add video"}
            </button>
          </form>

          {error && (
            <p role="alert" className="mt-2 text-[10.5px] font-medium text-red-600">
              {error}
            </p>
          )}
        </section>

        <section className="mt-4 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[13px] font-extrabold">Saved videos</h2>
            <span className="text-[10px] font-semibold text-ink/45">{videos.length}</span>
          </div>

          {listLoading ? (
            <p className="flex items-center gap-2 rounded-2xl bg-white px-4 py-5 text-[11px] text-ink/50">
              <Loader2 className="size-3.5 animate-spin" /> Loading videos…
            </p>
          ) : videos.length === 0 ? (
            <p className="rounded-2xl bg-white px-4 py-8 text-center text-[11px] text-ink/50">
              No videos yet. Paste a link above and it appears here.
            </p>
          ) : (
            videos.map((video) => {
              const src = embedSrc(video);
              return (
                <article key={video.id} className="overflow-hidden rounded-2xl bg-white">
                  <div className="relative aspect-video w-full bg-ink/90">
                    {src ? (
                      <iframe
                        src={src}
                        title={video.title}
                        loading="lazy"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="absolute inset-0 h-full w-full"
                      />
                    ) : (
                      <a
                        href={video.url}
                        target="_blank"
                        rel="noreferrer"
                        className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white"
                      >
                        <Play className="size-8" />
                        <span className="text-[11px] font-bold">Open on {platformNames[video.platform] ?? "the site"}</span>
                      </a>
                    )}
                  </div>

                  <div className="flex items-start gap-2 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-extrabold">{video.title}</p>
                      <p className="mt-0.5 truncate text-[10px] text-ink/45">
                        {platformNames[video.platform] ?? video.platform} · {video.url}
                      </p>
                    </div>
                    <a
                      href={video.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Open the video on its platform"
                      className="grid size-8 shrink-0 place-items-center rounded-full text-ink/50 hover:bg-black/5"
                    >
                      <ExternalLink className="size-4" />
                    </a>
                    {confirming === video.id ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirming("")}
                          disabled={removing === video.id}
                          className="h-8 rounded-full border border-ink/20 px-3 text-[10px] font-bold"
                        >
                          Keep
                        </button>
                        <button
                          type="button"
                          onClick={() => void remove(video.id)}
                          disabled={removing === video.id}
                          className="inline-flex h-8 items-center gap-1 rounded-full bg-red-600 px-3 text-[10px] font-bold text-white disabled:opacity-60"
                        >
                          {removing === video.id ? <Loader2 className="size-3 animate-spin" /> : null}
                          Delete
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirming(video.id)}
                        aria-label={`Delete ${video.title}`}
                        className="grid size-8 shrink-0 place-items-center rounded-full text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="size-4" strokeWidth={2.2} />
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </section>
      </div>
    </main>
  );
}
