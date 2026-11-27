"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  Headphones,
  Loader2,
  Menu,
  MessageCircle,
  Send,
  User,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { api, ApiError, isOffline } from "@/lib/api";
import { demoConversations } from "@/lib/demo";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { useRealtime } from "@/lib/realtime";
import type { ChatDirectoryUser, Conversation, Message } from "@/lib/types";

function MessagesView() {
  const { user, loading } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const initial = params.get("c");

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [offline, setOffline] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(initial);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState("");
  const [typingLabel, setTypingLabel] = useState("");
  const [sending, setSending] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [people, setPeople] = useState<ChatDirectoryUser[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(true);
  const [peoplePage, setPeoplePage] = useState(1);
  const [peoplePages, setPeoplePages] = useState(1);
  const [loadingMorePeople, setLoadingMorePeople] = useState(false);
  const [openingChat, setOpeningChat] = useState("");
  const [chatError, setChatError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      setConversations([]);
      return;
    }
    api
      .conversations()
      .then(({ data }) => {
        setConversations(data);
        setOffline(false);
        if (!activeId && data[0]) setActiveId(data[0].id);
      })
      .catch((err) => {
        if (isOffline(err)) {
          setConversations(demoConversations);
          setOffline(true);
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, loading]);

  // The people directory is public: signed-out visitors can see who is on the
  // marketplace, and tapping a person takes them to login/signup.
  useEffect(() => {
    let active = true;
    api
      .chatUsers(1)
      .then(({ data, meta }) => {
        if (!active) return;
        setPeople(data);
        setPeoplePage(1);
        setPeoplePages(meta?.totalPages ?? 1);
      })
      .catch(() => undefined)
      .finally(() => active && setPeopleLoading(false));
    return () => {
      active = false;
    };
  }, [user?.id]);

  async function loadMorePeople() {
    if (loadingMorePeople) return;
    setLoadingMorePeople(true);
    try {
      const next = peoplePage + 1;
      const { data, meta } = await api.chatUsers(next);
      setPeople((prev) => [...prev, ...data.filter((p) => !prev.some((x) => x.id === p.id))]);
      setPeoplePage(next);
      setPeoplePages(meta?.totalPages ?? 1);
    } catch {
      /* keep what is already listed */
    } finally {
      setLoadingMorePeople(false);
    }
  }

  async function chatWithPerson(person: ChatDirectoryUser) {
    if (!user) {
      router.push("/login?redirect=/messages");
      return;
    }
    setChatError("");
    setOpeningChat(person.id);
    try {
      const { data } = await api.startDirectConversation(person.id);
      let list: Conversation[] = [];
      try {
        list = (await api.conversations()).data;
      } catch {
        list = [];
      }
      if (!list.some((c) => c.id === data.id)) {
        list = [
          {
            id: data.id,
            otherUser: { id: person.id, name: person.name, avatarUrl: person.avatarUrl, verified: person.verified },
            lastMessage: "",
            lastMessageAt: new Date().toISOString(),
            unread: 0,
          },
          ...list,
        ];
      }
      setConversations(list);
      openConversation(data.id);
    } catch (err) {
      setChatError(err instanceof ApiError ? err.message : "Could not start this chat");
    } finally {
      setOpeningChat("");
    }
  }

  useEffect(() => {
    if (!activeId || !user || offline) return;
    let active = true;
    setLoadingMessages(true);
    api
      .messages(activeId)
      .then(({ data }) => {
        // data is always an array (the API sends [] and the client validates it);
        // never replace the list with null.
        if (!active) return;
        setMessages(data);
        void api.readConversation(activeId).catch(() => undefined);
      })
      .catch(() => active && setMessages([]))
      .finally(() => active && setLoadingMessages(false));
    return () => {
      active = false;
    };
  }, [activeId, user, offline]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const onEvent = useCallback(
    (event: { type: string; payload?: Record<string, unknown> }) => {
      const payload = event.payload ?? {};
      if (event.type === "message") {
        const conversationId = String(payload.conversationId ?? "");
        const incoming = payload.message as Message | undefined;
        if (!incoming || !conversationId) return;
        // Realtime frames bypass the API client, so read receipts arriving on a
        // socket are normalised the same way (an old message can have a null readBy).
        const message: Message = { ...incoming, readBy: Array.isArray(incoming.readBy) ? incoming.readBy : [] };
        if (conversationId === activeId) {
          setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
          if (message.senderId !== user?.id) void api.readConversation(conversationId).catch(() => undefined);
        }
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? { ...c, lastMessage: message.body, lastMessageAt: message.createdAt, unread: conversationId === activeId ? 0 : c.unread + 1 }
              : c,
          ),
        );
      }
      if (event.type === "read" && String(payload.conversationId) === activeId) {
        const reader = String(payload.userId ?? "");
        if (reader && reader !== user?.id) {
          // The other person opened the thread: turn our ticks blue.
          setMessages((prev) =>
            prev.map((m) => {
              const readBy = m.readBy ?? [];
              return m.senderId === user?.id && !readBy.includes(reader) ? { ...m, readBy: [...readBy, reader] } : m;
            }),
          );
        }
      }
      if (event.type === "typing" && String(payload.conversationId) === activeId && String(payload.userId) !== user?.id) {
        setTypingLabel("typing…");
        setTimeout(() => setTypingLabel(""), 2500);
      }
    },
    [activeId, user?.id],
  );

  	  const { connected, send } = useRealtime(onEvent, Boolean(user) && !offline);
	  const active = conversations.find((c) => c.id === activeId) ?? null;
	  // Direct chats come back with a zero ObjectID, not a real car.
	  const activeVehicle =
	    active?.vehicle?.id && active.vehicle.id !== "000000000000000000000000" ? active.vehicle : null;
	  const visible = filter === "unread" ? conversations.filter((c) => c.unread > 0) : conversations;

  function openConversation(id: string) {
    setActiveId(id);
    setMessages([]);
    setLoadingMessages(true);
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
  }

  async function sendMessage() {
    if (!draft.trim() || !activeId) return;
    const body = draft.trim();
    setDraft("");
    setSending(true);
    try {
      const { data } = await api.sendMessage(activeId, body);
      setMessages((prev) => [...prev, data]);
      setConversations((prev) =>
        prev.map((c) => (c.id === activeId ? { ...c, lastMessage: body, lastMessageAt: data.createdAt } : c)),
      );
    } catch {
      setTypingLabel("Message could not be sent");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="app-column relative bg-white">
      <header className="relative overflow-hidden bg-ink pb-10 pt-4 text-white">
        <div className="pointer-events-none absolute inset-0 flex items-start justify-center opacity-[0.07]">
          <div className="mt-3 scale-[2.4]">
            <Logo />
          </div>
        </div>
        <div className="relative flex items-start justify-between px-4">
          <Link href="/" aria-label="Back home" className="grid size-9 place-items-center">
            <Menu className="size-6" strokeWidth={2.2} />
          </Link>
          <div className="pt-1">
            <Logo size="sm" />
          </div>
          <Link href="/notifications" aria-label="Notifications" className="grid size-9 place-items-center">
            <Bell className="size-[22px]" strokeWidth={1.9} />
          </Link>
        </div>
        <svg viewBox="0 0 460 40" preserveAspectRatio="none" className="absolute -bottom-px left-0 h-6 w-full text-white" fill="currentColor" aria-hidden>
          <path d="M0 18c64 18 146 20 230 2 84-18 166-16 230 4v16H0z" />
        </svg>
      </header>

      <div className="px-4 pb-32">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Send className="mt-1 size-7 -rotate-12" strokeWidth={1.9} />
            <div>
              <h1 className="text-[27px] font-extrabold leading-none tracking-[-0.035em]">Messages</h1>
              <p className="mt-1.5 text-[11.5px] text-ink/55">Chat with buyers and sellers</p>
            </div>
          </div>
          <div className="relative mt-1">
            <button
              onClick={() => setFilterOpen((v) => !v)}
              aria-expanded={filterOpen}
              aria-haspopup="menu"
              className="inline-flex h-8 items-center gap-2 rounded-full border border-ink/15 px-3.5 text-[11px] font-semibold"
            >
              {filter === "all" ? "All" : "Unread"} <ChevronDown className="size-3.5" />
            </button>
            {filterOpen && (
              <div role="menu" className="absolute right-0 top-9 z-20 w-32 overflow-hidden rounded-xl border border-black/10 bg-white shadow-[0_10px_30px_rgba(0,0,0,0.12)]">
                {(
                  [
                    { key: "all", label: "All chats" },
                    { key: "unread", label: "Unread only" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.key}
                    role="menuitem"
                    onClick={() => {
                      setFilter(option.key);
                      setFilterOpen(false);
                    }}
                    className={`block w-full px-3 py-2 text-left text-[10.5px] font-semibold ${
                      filter === option.key ? "bg-ink text-white" : "hover:bg-black/5"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {offline && (
          <p className="mt-3 rounded-full bg-[#F3F3F4] px-3 py-1.5 text-center text-[9.5px] text-ink/60">
            Showing sample conversations — the API is offline
          </p>
        )}

        <div className="mt-4 space-y-1">
          	          {visible.map((t) => (
            <button
              key={t.id}
              onClick={() => openConversation(t.id)}
              className={`flex w-full items-center gap-3 rounded-2xl px-2.5 py-3 text-left transition ${
                t.id === activeId ? "bg-[#F1F1F3]" : "hover:bg-black/[0.03]"
              }`}
            >
              <span className="relative shrink-0">
                {t.otherUser.avatarUrl || t.vehicle?.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t.otherUser.avatarUrl ?? t.vehicle?.image} alt="" className="size-12 rounded-full object-cover grayscale" />
                ) : (
                  <span className="grid size-12 place-items-center rounded-full bg-ink text-white">
                    <User className="size-7" strokeWidth={2.2} />
                  </span>
                )}
                <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-white bg-[#2fbf4f]" />
              </span>

              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[14.5px] font-extrabold tracking-[-0.01em]">{t.otherUser.name}</span>
                  <span className="shrink-0 text-[9.5px] font-medium text-ink/45">{timeAgo(t.lastMessageAt)}</span>
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-2">
                  <span className="truncate text-[11.5px] text-ink/60">{t.lastMessage}</span>
                  {t.unread > 0 && (
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-[9px] font-bold text-white">{t.unread}</span>
                  )}
                </span>
              </span>
            </button>
          ))}
          	          {visible.length === 0 && user && (
	            <p className="rounded-2xl border border-dashed border-ink/15 p-8 text-center text-[12px] text-ink/55">
	              {conversations.length === 0
	                ? "No conversations yet. Pick someone below or message a seller from any listing."
	                : "No unread conversations. You're all caught up."}
	            </p>
	          )}
        </div>

        {!loading && !user && (
          <div className="mt-4 rounded-2xl bg-[#F7F7F8] p-4 text-center">
            <MessageCircle className="mx-auto size-7 text-ink/40" />
            <p className="mt-2 text-[13.5px] font-extrabold">Sign in to see your chats</p>
            <p className="mt-1 text-[10.5px] text-ink/55">
              You can browse everyone below. Sign in to start a conversation.
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <Link href="/login?redirect=/messages" className="inline-flex h-8 items-center rounded-full bg-ink px-4 text-[10.5px] font-bold text-white">
                Login
              </Link>
              <Link href="/signup" className="inline-flex h-8 items-center rounded-full border border-ink px-4 text-[10.5px] font-bold">
                Sign up
              </Link>
            </div>
          </div>
        )}

        <section className="mt-5">
          <div className="flex items-end justify-between gap-2">
            <h2 className="text-[15px] font-extrabold tracking-[-0.02em]">People on Kigali Car&apos;s Trade</h2>
            <span className="shrink-0 text-[10px] font-medium text-ink/50">
              {people.length} shown
            </span>
          </div>
          <p className="mt-1 text-[10.5px] text-ink/55">Tap anyone to start a chat.</p>

          {chatError && (
            <p role="alert" className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-[10px] font-medium text-red-600">
              {chatError}
            </p>
          )}

          {peopleLoading ? (
            <div className="mt-2 space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3 rounded-2xl bg-[#F7F7F8] px-3 py-2.5">
                  <span className="size-10 animate-pulse rounded-full bg-black/10" />
                  <span className="h-3 w-32 animate-pulse rounded bg-black/10" />
                </div>
              ))}
            </div>
          ) : people.length ? (
            <div className="mt-2 overflow-hidden rounded-2xl border border-ink/10 bg-white">
              {people.map((person, i) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => void chatWithPerson(person)}
                  disabled={openingChat === person.id}
                  className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-black/[0.03] disabled:opacity-60 ${
                    i > 0 ? "border-t border-ink/[0.06]" : ""
                  }`}
                >
                  <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-ink text-white">
                    {person.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={person.avatarUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <User className="size-5" strokeWidth={2} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 truncate text-[12.5px] font-extrabold">
                      <span className="truncate">{person.name}</span>
                      {person.verified && <BadgeCheck className="size-3.5 shrink-0" strokeWidth={2.6} />}
                    </span>
                    <span className="mt-0.5 block text-[9.5px] text-ink/50">Registered member</span>
                  </span>
                  {openingChat === person.id ? (
                    <Loader2 className="size-4 shrink-0 animate-spin" />
                  ) : (
                    <span className="shrink-0 rounded-full bg-ink px-3 py-1 text-[9.5px] font-bold text-white">Chat</span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 rounded-2xl border border-dashed border-ink/15 p-6 text-center text-[11px] text-ink/55">
              No other members to chat with yet.
            </p>
          )}

          {peoplePage < peoplePages && (
            <button
              onClick={() => void loadMorePeople()}
              disabled={loadingMorePeople}
              className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-ink/20 text-[10.5px] font-bold disabled:opacity-50"
            >
              {loadingMorePeople ? <Loader2 className="size-3.5 animate-spin" /> : null}
              {loadingMorePeople ? "Loading…" : "Show more people"}
            </button>
          )}
        </section>

        <div className="mt-4 flex items-center gap-3 rounded-3xl bg-[#F1F1F3] px-4 py-4">
          <MessageCircle className="size-8 shrink-0" strokeWidth={1.7} />
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-extrabold leading-tight">Need Help?</p>
            <p className="mt-0.5 text-[10px] text-ink/55">Our team is here to assist you.</p>
          </div>
          <a href="tel:+250788000000" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[10.5px] font-bold text-white">
            <Headphones className="size-4" /> Contact Support
          </a>
        </div>
      </div>

      {active && (
        <div className="fixed inset-0 z-50 mx-auto flex w-full max-w-[460px] flex-col bg-white">
          <header className="flex items-center gap-3 border-b border-ink/10 bg-white px-4 py-3">
            <button onClick={() => setActiveId(null)} aria-label="Back to conversations" className="grid size-8 place-items-center">
              <ArrowLeft className="size-5" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-extrabold">{active.otherUser.name}</p>
              <p className="truncate text-[10px] text-ink/55">
                {activeVehicle
                  ? `${activeVehicle.make} ${activeVehicle.model} · ${activeVehicle.year}`
                  : "Direct message"}
                {connected ? " · online" : ""}
              </p>
            </div>
            {activeVehicle && (
              <Link href={`/cars/${activeVehicle.id}`} className="rounded-full bg-[#F2F2F3] px-3 py-1.5 text-[10px] font-bold">
                View car
              </Link>
            )}
          </header>

          <div className="flex-1 space-y-1.5 overflow-y-auto bg-[#efeae2] px-3 py-4">
            {messages.map((m) => {
              const mine = m.senderId === user?.id;
              // Read when the other participant is in readBy.
              const read = mine && Boolean(active.otherUser.id) && (m.readBy ?? []).includes(active.otherUser.id);
              return (
                <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[78%] rounded-2xl px-2.5 py-1.5 text-[12.5px] leading-snug shadow-[0_1px_1px_rgba(0,0,0,0.08)] ${
                      mine
                        ? "rounded-br-[4px] bg-[#d9fdd3] text-ink"
                        : "rounded-bl-[4px] bg-white text-ink"
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                    <span className={`mt-0.5 flex items-center justify-end gap-1 text-[8.5px] ${mine ? "text-ink/45" : "text-ink/40"}`}>
                      {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      {mine &&
                        (read ? (
                          <CheckCheck aria-label="Read" className="size-3 text-[#53bdeb]" strokeWidth={2.6} />
                        ) : (
                          <Check aria-label="Sent" className="size-3" strokeWidth={2.6} />
                        ))}
                    </span>
                  </div>
                </div>
              );
            })}
            {!loadingMessages && messages.length === 0 && (
              <p className="pt-8 text-center text-[11px] text-ink/50">No messages yet — say hello to {active.otherUser.name}.</p>
            )}
            {typingLabel && <p className="text-[10px] italic text-ink/45">{typingLabel}</p>}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2 border-t border-ink/10 px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-2"
          >
            <input
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                send({ type: "typing", conversationId: activeId });
              }}
              placeholder="Type a message…"
              className="h-10 min-w-0 flex-1 rounded-full bg-[#F1F1F2] px-4 text-[12px] outline-none"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              aria-label="Send message"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-white disabled:opacity-40"
            >
              <Send className="size-4" />
            </button>
          </form>
        </div>
      )}
    </main>
  );
}

export default function MessagesPage() {
  return (
    <Suspense fallback={<main className="app-column bg-white" />}>
      <MessagesView />
    </Suspense>
  );
}
