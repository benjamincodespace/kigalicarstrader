"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Check, Loader2, Lock, Music4, Plus, Trash2 } from "lucide-react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useSiteSettings } from "@/lib/site-settings";

const MAX_LINKS = 8;

/**
 * The admin side of the photo story's music. Every link saved here is streamed
 * (never downloaded) and the story picks a different one each time it opens.
 */
export function AdminStoryMusic() {
  const { user, loading } = useAuth();
  const { settings, save } = useSiteSettings();
  const [links, setLinks] = useState<string[]>(settings.storyMusic ?? []);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setLinks(settings.storyMusic ?? []);
  }, [settings]);

  function setLink(index: number, value: string) {
    setLinks((prev) => prev.map((link, i) => (i === index ? value : link)));
  }

  async function submit() {
    setBusy(true);
    setNote("");
    setFailed(false);
    try {
      const cleaned = links.map((link) => link.trim()).filter(Boolean);
      await save({ ...settings, storyMusic: cleaned });
      setLinks(cleaned);
      setNote(
        cleaned.length === 0
          ? "Saved. With no links the story plays the built-in track."
          : `Saved. ${cleaned.length === 1 ? "This track plays" : "These tracks rotate"} in the photo story.`,
      );
    } catch (err) {
      setFailed(true);
      setNote(err instanceof ApiError ? err.message : "Could not save. Is the API running?");
    } finally {
      setBusy(false);
    }
  }

  if (!loading && (!user || user.role !== "admin")) {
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
          <h1 className="text-[16px] font-extrabold">Story music</h1>
        </div>
      </header>

      <div className="px-3.5 pt-3 md:mx-auto md:max-w-[1120px] md:px-6 md:pt-6">
        <section className="rounded-2xl bg-white p-4">
          <div className="flex items-center gap-2">
            <Music4 className="size-4" />
            <div>
              <h2 className="text-[13px] font-extrabold leading-none">Music links</h2>
              <p className="mt-1 text-[9.5px] text-ink/50">
                One track plays while a visitor views a car&apos;s photo story; the next story plays another one.
              </p>
            </div>
          </div>

          <div className="mt-3 space-y-2">
            {links.length === 0 && (
              <p className="rounded-xl bg-[#F5F5F6] px-3 py-3 text-[10.5px] text-ink/55">
                No links yet — the story plays the built-in track. Add a link below to use your own music.
              </p>
            )}
            {links.map((link, index) => (
              <div key={index} className="flex items-center gap-1.5">
                <input
                  value={link}
                  onChange={(e) => setLink(index, e.target.value)}
                  placeholder="https://cdn.pixabay.com/audio/…/audio_….mp3"
                  inputMode="url"
                  autoComplete="off"
                  aria-label={`Music link ${index + 1}`}
                  className="h-10 min-w-0 flex-1 rounded-full border border-ink/15 px-3.5 text-[11px] outline-none placeholder:text-ink/40"
                />
                <button
                  type="button"
                  onClick={() => setLinks((prev) => prev.filter((_, i) => i !== index))}
                  aria-label={`Delete music link ${index + 1}`}
                  className="grid size-9 shrink-0 place-items-center rounded-full border border-red-200 text-red-600"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setLinks((prev) => [...prev, ""])}
            disabled={links.length >= MAX_LINKS}
            className="mt-2 inline-flex h-8 items-center gap-1 rounded-full border border-ink/20 px-3 text-[10px] font-bold disabled:opacity-40"
          >
            <Plus className="size-3" /> Add music link
          </button>

          <div className="mt-3 rounded-xl bg-[#F5F5F6] p-3">
            <p className="text-[10px] font-bold">Where to copy the link</p>
            <p className="mt-1 text-[10px] leading-snug text-ink/60">
              Open a track on Pixabay, press play, then copy the audio address that ends in <code>.mp3</code> (for
              example <code>https://cdn.pixabay.com/audio/2025/01/09/audio_717ba964c0.mp3</code>). The page address
              itself does not play.
            </p>
            <a
              href="https://pixabay.com/music/"
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-ink underline"
            >
              Open Pixabay music <ArrowUpRight className="size-3" />
            </a>
          </div>

          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy}
            className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[12.5px] font-bold text-white disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" strokeWidth={3} />} Save
            music links
          </button>
          {note && (
            <p className={`mt-2 text-center text-[10.5px] font-medium ${failed ? "text-red-600" : "text-emerald-600"}`}>
              {note}
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
