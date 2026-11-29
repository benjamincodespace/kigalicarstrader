"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Bell,
  Car,
  Check,
  CheckCheck,
  Flag,
  Heart,
  Info,
  Loader2,
  Lock,
  MessageCircle,
  Star,
  Trash2,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useRealtime } from "@/lib/realtime";
import { formatRwf, timeAgo } from "@/lib/format";
import type { NotificationItem } from "@/lib/types";

const iconFor = (type: string) => {
  switch (type) {
    case "message":
      return MessageCircle;
    case "favorite":
    case "price_drop":
      return Heart;
    case "comment":
    case "reply":
      return MessageCircle;
    case "review":
      return Star;
    case "report":
    case "comment_removed":
      return Flag;
    case "new_vehicle":
    case "saved_search":
    case "listing_expiring":
      return Car;
    case "account_verified":
    case "security":
      return Lock;
    case "listing_active":
    case "listing_sold":
      return Check;
    default:
      return Info;
  }
};

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

function groupOf(value: string): "Today" | "Yesterday" | "Earlier" {
  const date = new Date(value);
  const today = startOfDay(new Date());
  const day = startOfDay(date);
  if (day === today) return "Today";
  if (day === today - 86_400_000) return "Yesterday";
  return "Earlier";
}

export default function NotificationsPage() {
  const { user, loading, refreshUnread } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async (nextPage: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoadingItems(true);
    setError("");
    try {
      const { data, meta } = await api.notifications();
      // The list endpoint returns the newest page; for page > 1 we ask again with the page query.
      const result =
        nextPage === 1
          ? { data, meta }
          : await fetch(`/api/v1/notifications?page=${nextPage}`, { credentials: "include" })
              .then((r) => r.json())
              .then((body) => ({ data: body.data as typeof data, meta: body.meta as typeof meta }));
      setItems((prev) => (append ? [...prev, ...result.data.items] : result.data.items));
      setPage(nextPage);
      setTotalPages(result.meta?.totalPages ?? 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load notifications. Is the API running?");
    } finally {
      setLoadingItems(false);
      setLoadingMore(false);
    }
  }, []);

  	  useEffect(() => {
	    if (!user) {
	      if (!loading) setLoadingItems(false);
	      return;
	    }
	    void load(1, false);
	  }, [user, loading, load]);

	  // Refresh the centre live when the server pushes a new notification.
	  useRealtime(
	    useCallback(
	      (event) => {
	        if (event.type !== "notification") return;
	        void load(1, false);
	        void refreshUnread();
	      },
	      [load, refreshUnread],
	    ),
	    Boolean(user),
	  );

  const filtered = useMemo(
    () => (tab === "unread" ? items.filter((n) => !n.read) : items),
    [items, tab],
  );

  const groups = useMemo(() => {
    const order: ("Today" | "Yesterday" | "Earlier")[] = ["Today", "Yesterday", "Earlier"];
    return order
      .map((label) => ({ label, items: filtered.filter((n) => groupOf(n.createdAt) === label) }))
      .filter((g) => g.items.length > 0);
  }, [filtered]);

  function destination(item: NotificationItem): string {
    if (item.conversationId) return `/messages?c=${item.conversationId}`;
    if (item.vehicleId) return item.commentId ? `/cars/${item.vehicleId}#comments` : `/cars/${item.vehicleId}`;
    if (item.type === "account_verified" || item.type === "security") return "/account/edit";
    return "/account";
  }

  async function open(item: NotificationItem) {
    if (!item.read) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
      await api.readNotification(item.id).catch(() => undefined);
      void refreshUnread();
    }
    router.push(destination(item));
  }

  async function remove(item: NotificationItem, e: React.MouseEvent) {
    e.stopPropagation();
    setBusyId(item.id);
    setError("");
    try {
      await api.deleteNotification(item.id);
      setItems((prev) => prev.filter((n) => n.id !== item.id));
      void refreshUnread();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete the notification");
    } finally {
      setBusyId("");
    }
  }

  async function markAll() {
    const previous = items;
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await api.readAllNotifications();
      void refreshUnread();
    } catch {
      setItems(previous);
      setError("Could not mark everything as read");
    }
  }

  if (!loading && !user) {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <Bell className="size-10" />
        <h1 className="mt-4 text-2xl font-extrabold">Sign in for notifications</h1>
        <p className="mt-2 text-sm text-ink/60">Get updates about your listings, messages and saved searches.</p>
        <Link href="/login?redirect=/notifications" className="mt-5 rounded-full bg-ink px-6 py-2.5 text-sm font-bold text-white">
          Login
        </Link>
      </main>
    );
  }

  const unreadCount = items.filter((n) => !n.read).length;

  return (
    <main className="app-column bg-[#F4F4F5] pb-24">
      <header className="flex items-center gap-3 bg-ink px-4 py-4 text-white">
        <Link href="/" aria-label="Back" className="grid size-8 place-items-center">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="flex-1 text-center text-[16px] font-extrabold tracking-[-0.02em]">
          Notifications{unreadCount > 0 ? ` (${unreadCount})` : ""}
        </h1>
        <button onClick={() => void markAll()} aria-label="Mark all as read" className="grid size-8 place-items-center" title="Mark all as read">
          <CheckCheck className="size-5" />
        </button>
      </header>

      <div className="px-3.5 pt-4 md:mx-auto md:max-w-[920px] md:px-6 md:pt-6">
        <div className="grid grid-cols-2 gap-1 rounded-full bg-white p-1">
          {(
            [
              { key: "all", label: "All" },
              { key: "unread", label: "Unread" },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`h-8 rounded-full text-[11px] font-bold ${tab === t.key ? "bg-ink text-white" : "text-ink/60"}`}
            >
              {t.label}
              {t.key === "unread" && unreadCount > 0 ? ` · ${unreadCount}` : ""}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-center text-[10px] font-medium text-red-600">
            {error}
          </p>
        )}

        {loadingItems ? (
          <div className="mt-3 space-y-2 md:grid md:grid-cols-2 md:gap-2.5 md:space-y-0">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-white" />
            ))}
          </div>
        ) : groups.length ? (
          <div className="mt-3 space-y-4">
            {groups.map((group) => (
              <section key={group.label}>
                <p className="mb-1.5 px-1 text-[10px] font-extrabold uppercase tracking-wide text-ink/45">{group.label}</p>
                <div className="space-y-1.5 md:grid md:grid-cols-2 md:gap-2.5 md:space-y-0">
                  {group.items.map((n) => {
                    const Icon = iconFor(n.type);
                    return (
                      <div key={n.id} className="relative">
                        <button
                          onClick={() => void open(n)}
                          className={`flex w-full items-start gap-3 rounded-2xl p-3 pr-10 text-left transition ${
                            n.read ? "bg-white/70" : "bg-white"
                          }`}
                        >
                          {n.vehicle?.image ? (
                            <span className="relative shrink-0">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={n.vehicle.image} alt="" className="size-12 rounded-xl object-cover" />
                              <span className="absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full border-2 border-white bg-ink text-white">
                                <Icon className="size-3" />
                              </span>
                            </span>
                          ) : (
                            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#F1F1F2]">
                              <Icon className="size-4" strokeWidth={2.2} />
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-[12px] font-extrabold">{n.title}</span>
                              <span className="shrink-0 text-[8.5px] text-ink/40" title={new Date(n.createdAt).toLocaleString()}>
                                {timeAgo(n.createdAt)}
                              </span>
                            </span>
                            {n.body && <span className="mt-0.5 line-clamp-2 block text-[10px] leading-snug text-ink/55">{n.body}</span>}
                            {n.vehicle && (
                              <span className="mt-1 flex items-center gap-1.5 text-[9px] font-semibold text-ink/70">
                                <Car className="size-3" />
                                <span className="truncate">
                                  {n.vehicle.year} {n.vehicle.make} {n.vehicle.model}
                                </span>
                                <span className="text-ink/40">·</span>
                                {formatRwf(n.vehicle.priceRwf)}
                              </span>
                            )}
                          </span>
                          {!n.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-[#2f7cf6]" aria-label="Unread" />}
                        </button>
                        <button
                          onClick={(e) => void remove(n, e)}
                          disabled={busyId === n.id}
                          aria-label={`Delete notification: ${n.title}`}
                          className="absolute right-2.5 top-2.5 grid size-6 place-items-center rounded-full text-ink/35 hover:bg-black/5 hover:text-ink disabled:opacity-50"
                        >
                          {busyId === n.id ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
            {page < totalPages && (
              <button
                onClick={() => void load(page + 1, true)}
                disabled={loadingMore}
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-full border border-ink/20 bg-white text-[10.5px] font-bold disabled:opacity-50"
              >
                {loadingMore && <Loader2 className="size-3.5 animate-spin" />}
                {loadingMore ? "Loading…" : "Load older notifications"}
              </button>
            )}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl bg-white p-10 text-center">
            <Bell className="mx-auto size-9 text-ink/20" />
            <p className="mt-3 text-[13px] font-extrabold">{tab === "unread" ? "You're all caught up" : "No notifications yet"}</p>
            <p className="mt-1 text-[10.5px] text-ink/50">
              {tab === "unread"
                ? "New activity will appear here."
                : "Save a search or publish a listing to start receiving updates."}
            </p>
            <Link href="/cars" className="mt-4 inline-block rounded-full bg-ink px-5 py-2 text-[11px] font-bold text-white">
              Browse cars
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
