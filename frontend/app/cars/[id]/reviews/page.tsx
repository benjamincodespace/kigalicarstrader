"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Loader2, MessageSquare, Star } from "lucide-react";
import { CommentsSection } from "@/components/comments";
import { GlassSelect } from "@/components/glass-select";
import { api, ApiError } from "@/lib/api";
import { demoVehicleDetail } from "@/lib/demo";
import { useAuth } from "@/lib/auth";
import { initials, timeAgo } from "@/lib/format";
import type { RatingSummary, ReviewItem, VehicleDetail } from "@/lib/types";

type SortKey = "newest" | "oldest" | "highest" | "lowest";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "newest", label: "Most recent" },
  { key: "oldest", label: "Oldest" },
  { key: "highest", label: "Highest rated" },
  { key: "lowest", label: "Lowest rated" },
];

export default function ReviewsPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [detail, setDetail] = useState<VehicleDetail | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [summary, setSummary] = useState<RatingSummary>({ average: 0, count: 0 });
  const [rating, setRating] = useState(5);
  const [reviewBody, setReviewBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageOk, setMessageOk] = useState(false);
  const [offline, setOffline] = useState(false);
  const [sort, setSort] = useState<SortKey>("newest");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .vehicle(id)
      	      .then(({ data }) => {
	        if (!active) return null;
	        setDetail(data);
	        setSummary(data.rating);
	        return api.reviews(data.seller.id);
	      })
	      .then((result) => {
	        if (!active || !result) return;
	        setReviews(result.data.items);
	        setSummary(result.data.summary);
	      })
      .catch(() => {
        if (!active) return;
        const demo = demoVehicleDetail(id);
        if (demo) setDetail(demo);
        setOffline(true);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [id]);

  const distribution = useMemo(() => {
    return [5, 4, 3, 2, 1].map((stars) => {
      const count = reviews.filter((r) => r.rating === stars).length;
      return { stars, count, pct: reviews.length ? Math.round((count / reviews.length) * 100) : 0 };
    });
  }, [reviews]);

  const sorted = useMemo(() => {
    const copy = [...reviews];
    switch (sort) {
      case "oldest":
        return copy.reverse();
      case "highest":
        return copy.sort((a, b) => b.rating - a.rating);
      case "lowest":
        return copy.sort((a, b) => a.rating - b.rating);
      default:
        return copy;
    }
  }, [reviews, sort]);

  async function submitReview() {
    if (!user) {
      window.location.href = `/login?redirect=${encodeURIComponent(`/cars/${id}/reviews`)}`;
      return;
    }
    if (!detail) return;
    setBusy(true);
    setMessage("");
    try {
      await api.addReview(detail.seller.id, rating, reviewBody);
      setReviewBody("");
      const { data } = await api.reviews(detail.seller.id);
      setReviews(data.items);
      setSummary(data.summary);
      setMessage("Review submitted");
      setMessageOk(true);
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not submit the review");
      setMessageOk(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-white px-4 py-4">
        <Link href={`/cars/${id}`} aria-label="Back to listing" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[15px] font-extrabold">Comments &amp; Reviews</h1>
        <GlassSelect
          value={sort}
          onChange={(v) => setSort(v as SortKey)}
          ariaLabel="Sort reviews"
          align="right"
          options={SORTS.map((s) => ({ value: s.key, label: s.label }))}
          className="max-w-[120px] rounded-full border border-white/70 bg-white/60 px-2 py-1 text-[9.5px] font-semibold backdrop-blur-xl"
          menuClassName="min-w-[140px]"
        />
      </header>

      <div className="px-3.5 pt-3 md:mx-auto md:max-w-[900px] md:px-6 md:pt-5">
        {offline && (
          <p className="mb-3 rounded-full bg-white px-3 py-1.5 text-center text-[9.5px] text-ink/60">
            Showing showroom examples — the API is offline
          </p>
        )}

        <div className="rounded-2xl bg-white p-4">
          <div className="flex items-center gap-4">
            <div className="text-center">
              <p className="text-[26px] font-extrabold leading-none">{summary.average.toFixed(1)}</p>
              <p className="mt-1 flex justify-center gap-0.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star key={i} className={`size-2.5 ${i < Math.round(summary.average) ? "fill-ink" : "text-ink/20"}`} />
                ))}
              </p>
              <p className="mt-1 text-[8.5px] text-ink/50">
                ({summary.count} {summary.count === 1 ? "review" : "reviews"})
              </p>
            </div>
            <div className="flex-1 space-y-1">
              {distribution.map((row) => (
                <div key={row.stars} className="flex items-center gap-2">
                  <span className="w-2 text-[8px] text-ink/50">{row.stars}</span>
                  <Star className="size-2.5 fill-ink" />
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EDEDEF]">
                    <span className="block h-full rounded-full bg-ink" style={{ width: `${row.pct}%` }} />
                  </span>
                  <span className="w-6 text-right text-[8px] text-ink/50">{row.pct}%</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 rounded-xl bg-[#F5F5F6] p-3">
            <p className="text-[11px] font-bold">Add a Review</p>
            <div className="mt-1.5 flex gap-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <button key={i} onClick={() => setRating(i + 1)} aria-label={`${i + 1} stars`} aria-pressed={rating === i + 1}>
                  <Star className={`size-5 ${i < rating ? "fill-ink" : "text-ink/25"}`} />
                </button>
              ))}
            </div>
            <textarea
              value={reviewBody}
              onChange={(e) => setReviewBody(e.target.value)}
              placeholder="Share your experience…"
              rows={2}
              maxLength={1000}
              className="mt-2 w-full rounded-lg bg-white p-2 text-[11px] outline-none"
            />
            <button
              onClick={() => void submitReview()}
              disabled={busy || (!user && loading)}
              className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-full bg-ink text-[10.5px] font-bold text-white disabled:opacity-60"
            >
              {busy ? <Loader2 className="size-3 animate-spin" /> : <MessageSquare className="size-3" />} Submit Review
            </button>
            {!user && <p className="mt-1.5 text-center text-[9px] text-ink/45">You&apos;ll be asked to log in.</p>}
          </div>
          {message && (
            <p className={`mt-2 text-center text-[10px] font-medium ${messageOk ? "text-green-700" : "text-red-600"}`} role="status">
              {message}
            </p>
          )}
        </div>

        <div className="mt-3 space-y-2 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
          {sorted.map((r) => (
            <div key={r.id} className="flex items-start gap-3 rounded-2xl bg-white p-3">
              <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-[#F1F1F2] text-[10px] font-bold">
                {r.reviewer.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.reviewer.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  initials(r.reviewer.name)
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="truncate text-[11.5px] font-extrabold">{r.reviewer.name}</p>
                  <span className="shrink-0 text-[8.5px] text-ink/40" title={new Date(r.createdAt).toLocaleString()}>
                    {timeAgo(r.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 flex gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} className={`size-2.5 ${i < r.rating ? "fill-ink" : "text-ink/20"}`} />
                  ))}
                </p>
                {r.body && <p className="mt-1 text-[10.5px] text-ink/65">{r.body}</p>}
              </div>
            </div>
          ))}
          {reviews.length === 0 && !loading && (
            <p className="rounded-2xl bg-white p-6 text-center text-[11px] text-ink/50">No reviews yet — be the first.</p>
          )}
        </div>

        <CommentsSection vehicleId={String(id)} initialCount={detail?.vehicle.commentsCount ?? 0} />
      </div>
    </main>
  );
}
