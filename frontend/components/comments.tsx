"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  BadgeCheck,
  Flag,
  Loader2,
  MessageCircle,
  MessageSquare,
  Pencil,
  Reply,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { initials, timeAgo, waLink } from "@/lib/format";
import { shareUrl } from "@/lib/share";
import { confirmGlass } from "@/lib/glass-dialog";
import type { CommentItem } from "@/lib/types";

const MAX_LENGTH = 1000;
const PAGE_SIZE = 10;
// The administrator adds guest comments by hand, so the guest gets a direct
// WhatsApp line instead of a dead end.
const SUPPORT_WHATSAPP = "250792098874";

interface Props {
  vehicleId: string;
  initialCount?: number;
  onCountChange?: (count: number) => void;
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function CommentsSection({ vehicleId, initialCount = 0, onCountChange }: Props) {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [items, setItems] = useState<CommentItem[]>([]);
  const [count, setCount] = useState(initialCount);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [authPrompt, setAuthPrompt] = useState(false);
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState("");
  const [posting, setPosting] = useState(false);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; name: string; body: string } | null>(null);
  const [reportFor, setReportFor] = useState<CommentItem | null>(null);
  const [reportReason, setReportReason] = useState("Spam or misleading");
  	const [reporting, setReporting] = useState(false);
	const [busyId, setBusyId] = useState("");
	const onCountChangeRef = useRef(onCountChange);

	useEffect(() => {
		onCountChangeRef.current = onCountChange;
	}, [onCountChange]);

	const syncCount = useCallback((value: number) => {
		const next = Math.max(0, value);
		setCount(next);
		onCountChangeRef.current?.(next);
	}, []);

  const load = useCallback(
    async (nextPage: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const { data, meta } = await api.comments(vehicleId, nextPage, PAGE_SIZE);
        setItems((prev) => (append ? [...prev, ...data.items] : data.items));
        setPage(nextPage);
        setTotalPages(meta?.totalPages ?? 1);
        syncCount(data.count);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Could not load comments. Is the API running?");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [vehicleId, syncCount],
  );

  useEffect(() => {
    void load(1, false);
  }, [load]);

  function requireAuth(): boolean {
    if (user) return true;
    setAuthPrompt(true);
    setError("Only the administrator can comment. Message us on WhatsApp and we will add it.");
    return false;
  }

  async function postComment() {
    if (!requireAuth()) return;
    setAuthPrompt(false);
    const body = draft.trim();
    if (!body) {
      setError("Write a comment before posting.");
      return;
    }
    if (body.length > MAX_LENGTH) {
      setError(`Comments must be ${MAX_LENGTH} characters or fewer.`);
      return;
    }
    setPosting(true);
    setError("");
    setNotice("");
    try {
      const { data } = await api.addComment(vehicleId, body);
      setItems((prev) => [data, ...prev]);
      setDraft("");
      syncCount(count + 1);
      setNotice("Your comment is live.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not post the comment.");
    } finally {
      setPosting(false);
    }
  }

  async function submitReply() {
    if (!replyTo) return;
    const body = replyTo.body.trim();
    if (!body) {
      setError("Write a reply before sending it.");
      return;
    }
    setBusyId(replyTo.id);
    setError("");
    setNotice("");
    try {
      const { data } = await api.replyToComment(replyTo.id, body);
      const topId = data.parentId ?? replyTo.id;
      setItems((prev) =>
        prev.map((c) => (c.id === topId ? { ...c, replies: [...(c.replies ?? []), data] } : c)),
      );
      setReplyTo(null);
      syncCount(count + 1);
      setNotice("Reply posted.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not post the reply.");
    } finally {
      setBusyId("");
    }
  }

  async function saveEdit() {
    if (!editing) return;
    const body = editing.body.trim();
    if (!body) {
      setError("A comment cannot be empty.");
      return;
    }
    setSavingEdit(true);
    setError("");
    setNotice("");
    try {
      const { data } = await api.updateComment(editing.id, body);
      setItems((prev) =>
        prev.map((c) => {
          if (c.id === data.id) return { ...c, body: data.body, updatedAt: data.updatedAt };
          if (c.replies?.some((r) => r.id === data.id)) {
            return {
              ...c,
              replies: c.replies.map((r) => (r.id === data.id ? { ...r, body: data.body, updatedAt: data.updatedAt } : r)),
            };
          }
          return c;
        }),
      );
      setEditing(null);
      setNotice("Comment updated.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update the comment.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function removeComment(comment: CommentItem, isReply: boolean) {
    if (!(await confirmGlass({ title: "Delete this comment?", message: "This cannot be undone.", confirmLabel: "Delete" }))) return;
    setBusyId(comment.id);
    setError("");
    setNotice("");
    try {
      const { data } = await api.deleteComment(comment.id);
      const removed = Math.max(1, data?.deleted ?? 1);
      setItems((prev) =>
        isReply
          ? prev.map((c) => ({ ...c, replies: (c.replies ?? []).filter((r) => r.id !== comment.id) }))
          : prev.filter((c) => c.id !== comment.id),
      );
      syncCount(count - removed);
      setNotice(isReply ? "Reply deleted." : "Comment deleted.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete the comment.");
    } finally {
      setBusyId("");
    }
  }

  async function submitReport() {
    if (!reportFor) return;
    setReporting(true);
    setError("");
    try {
      await api.reportComment(reportFor.id, reportReason.trim() || "Inappropriate content");
      setReportFor(null);
      setNotice("Report sent to the moderators.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send the report.");
    } finally {
      setReporting(false);
    }
  }

  function renderComment(comment: CommentItem, isReply: boolean) {
    const mine = user?.id === comment.userId;
    const canModerate = user?.role === "admin";
    const busy = busyId === comment.id;
    const edited =
      comment.updatedAt && new Date(comment.updatedAt).getTime() - new Date(comment.createdAt).getTime() > 1000;
    const isEditing = editing?.id === comment.id;

    return (
      <div key={comment.id} className={isReply ? "flex items-start gap-2" : "flex items-start gap-2.5"}>
        <span
          className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#F1F1F2] font-bold ${
            isReply ? "size-7 text-[9px]" : "size-9 text-[10px]"
          }`}
        >
          {comment.author.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={comment.author.avatarUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            initials(comment.author.name)
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="flex min-w-0 items-center gap-1 truncate text-[11px] font-extrabold">
              <span className="truncate">{comment.author.name}</span>
              {comment.author.verified && <BadgeCheck className="size-3 shrink-0" strokeWidth={2.6} />}
            </p>
            <span className="shrink-0 text-[8.5px] text-ink/40" title={new Date(comment.createdAt).toLocaleString()}>
              {formatDate(comment.createdAt)} · {timeAgo(comment.createdAt)}
            </span>
          </div>

          {isEditing ? (
            <div className="mt-1.5">
              <textarea
                value={editing.body}
                onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                rows={3}
                maxLength={MAX_LENGTH}
                className="w-full rounded-lg border border-ink/15 bg-white p-2 text-[11px] outline-none"
                aria-label="Edit comment"
              />
              <div className="mt-1 flex justify-end gap-1.5">
                <button
                  onClick={() => setEditing(null)}
                  className="h-7 rounded-full border border-ink/20 px-3 text-[9.5px] font-bold"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void saveEdit()}
                  disabled={savingEdit || !editing.body.trim()}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-ink px-3 text-[9.5px] font-bold text-white disabled:opacity-50"
                >
                  {savingEdit ? <Loader2 className="size-3 animate-spin" /> : <Pencil className="size-3" />} Save
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-0.5 whitespace-pre-line break-words text-[11px] leading-snug text-ink/70">
              {comment.isDeleted ? <span className="italic text-ink/40">Comment deleted</span> : comment.body}
              {edited && !comment.isDeleted && <span className="ml-1 text-[8px] italic text-ink/35">(edited)</span>}
            </p>
          )}

          {!comment.isDeleted && !isEditing && (
            <div className="mt-1 flex items-center gap-3 text-[9px] font-semibold text-ink/50">
              {!isReply && (
                <button
                  onClick={() => {
                    if (!requireAuth()) return;
                    setReplyTo({ id: comment.id, name: comment.author.name, body: "" });
                    setEditing(null);
                  }}
                  className="inline-flex items-center gap-1 hover:text-ink"
                >
                  <Reply className="size-3" /> Reply
                </button>
              )}
              {mine && (
                <button
                  onClick={() => {
                    setEditing({ id: comment.id, body: comment.body });
                    setReplyTo(null);
                  }}
                  className="inline-flex items-center gap-1 hover:text-ink"
                >
                  <Pencil className="size-3" /> Edit
                </button>
              )}
              {(mine || canModerate) && (
                <button
                  onClick={() => void removeComment(comment, isReply)}
                  disabled={busy}
                  className="inline-flex items-center gap-1 text-red-500 hover:text-red-600 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />} Delete
                </button>
              )}
              {!mine && (
                <button
                  onClick={() => {
                    if (!requireAuth()) return;
                    setReportFor(comment);
                    setReportReason("Spam or misleading");
                  }}
                  className="inline-flex items-center gap-1 hover:text-ink"
                >
                  <Flag className="size-3" /> Report
                </button>
              )}
            </div>
          )}

          {replyTo?.id === comment.id && (
            <div className="mt-2 rounded-xl bg-[#F5F5F6] p-2">
              <p className="text-[9.5px] font-semibold text-ink/55">Replying to {comment.author.name}</p>
              <textarea
                value={replyTo.body}
                onChange={(e) => setReplyTo({ ...replyTo, body: e.target.value })}
                rows={2}
                maxLength={MAX_LENGTH}
                placeholder="Write a reply…"
                className="mt-1 w-full rounded-lg bg-white p-2 text-[11px] outline-none"
                aria-label="Write a reply"
              />
              <div className="mt-1 flex justify-end gap-1.5">
                <button
                  onClick={() => setReplyTo(null)}
                  className="h-7 rounded-full border border-ink/20 px-3 text-[9.5px] font-bold"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void submitReply()}
                  disabled={busyId === comment.id || !replyTo.body.trim()}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-ink px-3 text-[9.5px] font-bold text-white disabled:opacity-50"
                >
                  {busyId === comment.id ? <Loader2 className="size-3 animate-spin" /> : <Send className="size-3" />} Reply
                </button>
              </div>
            </div>
          )}

          {!!comment.replies?.length && (
            <div className="mt-2 space-y-2.5 border-l-2 border-ink/10 pl-2.5">
              {comment.replies.map((reply) => renderComment(reply, true))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <section id="comments" className="mt-5 scroll-mt-4">
      <div className="rounded-2xl border border-ink/10 p-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[13px] font-extrabold">
            <MessageSquare className="size-4" /> Comments
          </h2>
          <span className="rounded-full bg-[#F1F1F2] px-2.5 py-0.5 text-[9.5px] font-bold">
            {count} {count === 1 ? "comment" : "comments"}
          </span>
        </div>

        <div className="mt-3">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={() => {
              if (!user) requireAuth();
            }}
            onClick={() => {
              if (!user) requireAuth();
            }}
            rows={2}
            maxLength={MAX_LENGTH}
            placeholder={user ? "Ask the seller a question or share your thoughts…" : "Log in to comment"}
            className="w-full rounded-xl bg-[#F5F5F6] p-2.5 text-[11.5px] outline-none placeholder:text-ink/45"
            aria-label="Write a comment"
          />
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[9px] text-ink/45">
              {draft.length}/{MAX_LENGTH}
            </span>
            <button
              onClick={() => void postComment()}
              disabled={posting || !draft.trim()}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-ink px-4 text-[10.5px] font-bold text-white disabled:opacity-40"
            >
              {posting ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
              Post comment
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-[10px] font-medium text-red-600">
            {error}
          </p>
        )}
        {authPrompt && !user && (
          <a
            href={waLink(
              SUPPORT_WHATSAPP,
              `Hello Kigali Car's Trade, I'd like to add a comment on a car listing on your website.\n\n${shareUrl(`/cars/${vehicleId}`)}`,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[#25D366] px-4 text-[11px] font-bold text-white transition active:scale-[0.99]"
          >
            <MessageCircle className="size-4" strokeWidth={2.2} /> Chat on WhatsApp
          </a>
        )}
        {notice && (
          <p aria-live="polite" className="mt-2 rounded-lg bg-green-50 px-2.5 py-1.5 text-[10px] font-medium text-green-700">
            {notice}
          </p>
        )}

        <div className="mt-4 space-y-4">
          {loading ? (
            <div className="space-y-3">
              {[0, 1].map((i) => (
                <div key={i} className="flex items-start gap-2.5">
                  <span className="size-9 animate-pulse rounded-full bg-black/10" />
                  <span className="flex-1 space-y-1.5">
                    <span className="block h-2.5 w-24 animate-pulse rounded bg-black/10" />
                    <span className="block h-2 w-full animate-pulse rounded bg-black/10" />
                  </span>
                </div>
              ))}
            </div>
          ) : items.length ? (
            items.map((comment) => renderComment(comment, false))
          ) : (
            <div className="rounded-xl bg-[#F5F5F6] px-3 py-6 text-center">
              <MessageSquare className="mx-auto size-6 text-ink/25" />
              <p className="mt-2 text-[11px] font-bold">No comments yet</p>
              <p className="mt-0.5 text-[10px] text-ink/50">Be the first to ask the seller a question.</p>
            </div>
          )}
        </div>

        {!loading && page < totalPages && (
          <button
            onClick={() => void load(page + 1, true)}
            disabled={loadingMore}
            className="mt-4 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-ink/20 text-[10.5px] font-bold disabled:opacity-50"
          >
            {loadingMore ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {loadingMore ? "Loading…" : "Load more comments"}
          </button>
        )}
      </div>

      {reportFor && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-black/50" onClick={() => setReportFor(null)}>
          <div
            className="w-full max-w-[460px] rounded-t-3xl bg-white p-5 pb-8 sm:mx-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-extrabold">Report comment</h3>
              <button
                aria-label="Close report dialog"
                onClick={() => setReportFor(null)}
                className="grid size-8 place-items-center rounded-full bg-black/5"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="mt-1 text-[10.5px] text-ink/55">
              Comment by {reportFor.author.name}. Moderators will review it.
            </p>
            <div className="mt-3 space-y-1">
              {["Spam or misleading", "Harassment or abuse", "Offensive content", "Scam or fraud", "Other"].map((reason) => (
                <button
                  key={reason}
                  onClick={() => setReportReason(reason)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[11px] font-medium ${
                    reportReason === reason ? "bg-[#F1F1F2] font-bold" : "hover:bg-black/[0.03]"
                  }`}
                >
                  {reason}
                  {reportReason === reason && <span className="size-1.5 rounded-full bg-ink" />}
                </button>
              ))}
            </div>
            <button
              onClick={() => void submitReport()}
              disabled={reporting}
              className="mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-ink text-[11.5px] font-bold text-white disabled:opacity-60"
            >
              {reporting ? <Loader2 className="size-3.5 animate-spin" /> : <Flag className="size-3.5" />} Send report
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
