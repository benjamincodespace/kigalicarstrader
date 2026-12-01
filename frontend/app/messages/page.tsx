"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Bell, Headphones, Menu, MessageCircle, Plus, Send, User } from "lucide-react";
import { GlassSelect } from "@/components/glass-select";
import { NewChatSheet, type ChatPerson } from "@/components/new-chat";
import { Logo } from "@/components/logo";
import { api, isOffline } from "@/lib/api";
import { demoConversations } from "@/lib/demo";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { prefetchVehicle } from "@/lib/prefetch";
import { useRealtime } from "@/lib/realtime";
import type { Conversation, Message } from "@/lib/types";

function MessagesView() {
  const { user, loading, refreshUnread } = useAuth();
  const params = useSearchParams();
  const initial = params.get("c");

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [offline, setOffline] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(initial);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [typingLabel, setTypingLabel] = useState("");
  const [sending, setSending] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [presence, setPresence] = useState<Record<string, boolean>>({});
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastTypingRef = useRef(0);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      setConversations(demoConversations);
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

  useEffect(() => {
    if (!activeId || !user || offline) return;
    api
      .messages(activeId)
      .then(({ data }) => {
        setMessages(data);
        void api
          .readConversation(activeId)
          .then(() => refreshUnread())
          .catch(() => undefined);
      })
      .catch(() => setMessages([]));
  }, [activeId, user, offline, refreshUnread]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const onEvent = useCallback(
    (event: { type: string; payload?: Record<string, unknown> }) => {
      const payload = event.payload ?? {};
      if (event.type === "message") {
        const conversationId = String(payload.conversationId ?? "");
        const message = payload.message as Message | undefined;
        if (!message) return;
        if (conversationId === activeId) {
          setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
          if (message.senderId !== user?.id) {
            void api
              .readConversation(conversationId)
              .then(() => refreshUnread())
              .catch(() => undefined);
          }
        }
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? { ...c, lastMessage: message.body, lastMessageAt: message.createdAt, unread: conversationId === activeId ? 0 : c.unread + 1 }
              : c,
          ),
        );
      }
      if (event.type === "presence") {
        const who = String(payload.userId ?? "");
        if (who) setPresence((prev) => ({ ...prev, [who]: Boolean(payload.online) }));
      }
      if (event.type === "typing" && String(payload.conversationId) === activeId && String(payload.userId) !== user?.id) {
        setTypingLabel("typing…");
        setTimeout(() => setTypingLabel(""), 2500);
      }
    },
    [activeId, user?.id, refreshUnread],
  );

  	  const { connected, send } = useRealtime(onEvent, Boolean(user) && !offline);
	  const active = conversations.find((c) => c.id === activeId) ?? null;
	  const visible = filter === "unread" ? conversations.filter((c) => c.unread > 0) : conversations;

  function openConversation(id: string) {
    setActiveId(id);
    setMessages([]);
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
  }

  // Opens the thread for a member from the directory, creating it on first pick.
  async function startChat(person: ChatPerson) {
    if (starting) return;
    setNewChatOpen(false);
    setStarting(true);
    setNotice("");
    try {
      // Direct chats come first; APIs without them still accept a listing.
      const attempts: { userId?: string; vehicleId?: string }[] = [{ userId: person.id }];
      if (person.vehicleId) attempts.push({ vehicleId: person.vehicleId });
      let conversationId: string | null = null;
      for (const input of attempts) {
        try {
          const { data } = await api.startConversation(input);
          conversationId = data.id;
          break;
        } catch {
          /* try the next way of starting this thread */
        }
      }
      if (!conversationId) {
        setNotice(`Could not start a chat with ${person.name}.`);
        return;
      }
      const refreshed = await api.conversations().catch(() => null);
      const list = refreshed?.data ?? conversations;
      const known = list.some((c) => c.id === conversationId);
      setConversations(
        known
          ? list
          : [
              {
                id: conversationId,
                otherUser: { id: person.id, name: person.name, avatarUrl: person.avatarUrl, verified: Boolean(person.verified) },
                lastMessage: "",
                lastMessageAt: new Date().toISOString(),
                unread: 0,
              },
              ...list,
            ],
      );
      openConversation(conversationId);
    } finally {
      setStarting(false);
    }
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

  if (!loading && !user) {
    return (
      <main className="app-column flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <MessageCircle className="size-10" />
        <h1 className="mt-4 text-2xl font-extrabold">Sign in to see your messages</h1>
        <p className="mt-2 text-sm text-ink/60">Chat with buyers and sellers in real time.</p>
        <Link href="/login?redirect=/messages" className="mt-5 rounded-full bg-ink px-6 py-2.5 text-sm font-bold text-white">
          Login
        </Link>
      </main>
    );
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

      <div className="px-4 pb-32 md:mx-auto md:max-w-[760px] md:px-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Send className="mt-1 size-7 -rotate-12" strokeWidth={1.9} />
            <div>
              <h1 className="text-[27px] font-extrabold leading-none tracking-[-0.035em]">Messages</h1>
              <p className="mt-1.5 text-[11.5px] text-ink/55">Chat with buyers and sellers</p>
            </div>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <button
              onClick={() => setNewChatOpen(true)}
              disabled={starting}
              aria-label="Start a new chat"
              className="grid size-8 place-items-center rounded-full border border-ink/15 bg-white/60 backdrop-blur-xl transition active:scale-95 disabled:opacity-50"
            >
              <Plus className="size-4" strokeWidth={2.4} />
            </button>
            <GlassSelect
              value={filter}
              onChange={(v) => setFilter(v as "all" | "unread")}
              options={[
                { value: "all", label: "All chats" },
                { value: "unread", label: "Unread only" },
              ]}
              ariaLabel="Filter conversations"
              align="right"
              className="h-8 rounded-full border border-ink/15 bg-white/60 px-3.5 text-[11px] font-semibold backdrop-blur-xl"
            />
          </div>
        </div>

        {notice && (
          <p className="mt-3 rounded-full bg-[#F3F3F4] px-3 py-1.5 text-center text-[9.5px] text-ink/70">{notice}</p>
        )}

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
                  <img src={t.otherUser.avatarUrl ?? t.vehicle?.image} alt="" className="size-12 rounded-full object-cover" />
                ) : (
                  <span className="grid size-12 place-items-center rounded-full bg-ink text-white">
                    <User className="size-7" strokeWidth={2.2} />
                  </span>
                )}
                {presence[t.otherUser.id] && (
                  <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-white bg-[#2fbf4f]" />
                )}
              </span>

              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[14.5px] font-extrabold tracking-[-0.01em]">{t.otherUser.name}</span>
                  <span className="shrink-0 text-[9.5px] font-medium text-ink/45">{timeAgo(t.lastMessageAt)}</span>
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-2">
                  <span className="truncate text-[11.5px] text-ink/60">{t.lastMessage || "Say hello 👋"}</span>
                  {t.unread > 0 && (
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-[9px] font-bold text-white">{t.unread}</span>
                  )}
                </span>
              </span>
            </button>
          ))}
          	          {visible.length === 0 && (
	            <p className="rounded-2xl border border-dashed border-ink/15 p-8 text-center text-[12px] text-ink/55">
	              {conversations.length === 0
	                ? "No conversations yet. Tap + to chat with anyone on Kigali Car's Trade."
	                : "No unread conversations. You're all caught up."}
	            </p>
	          )}
        </div>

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
        <div className="fixed inset-0 z-50 mx-auto flex w-full max-w-[460px] flex-col bg-white md:max-w-[760px] md:border-x md:border-black/10 md:shadow-2xl">
          <header className="flex items-center gap-3 border-b border-ink/10 bg-white px-4 py-3">
            <button onClick={() => setActiveId(null)} aria-label="Back to conversations" className="grid size-8 place-items-center">
              <ArrowLeft className="size-5" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-extrabold">{active.otherUser.name}</p>
              <p className="truncate text-[10px] text-ink/55">
                {active.vehicle?.make
                  ? `${active.vehicle.make} ${active.vehicle.model}${active.vehicle.year ? ` · ${active.vehicle.year}` : ""}`
                  : "Direct message"}
                {connected && presence[active.otherUser.id] ? " · online" : ""}
              </p>
            </div>
            {active.vehicle && (
              <Link
                href={`/cars/${active.vehicle.id}`}
                onPointerDown={() => void prefetchVehicle(active.vehicle!.id)}
                className="rounded-full bg-[#F2F2F3] px-3 py-1.5 text-[10px] font-bold"
              >
                View car
              </Link>
            )}
          </header>

          <div className="flex-1 space-y-2 overflow-y-auto bg-[#FAFAFA] px-4 py-4">
            {messages.map((m) => {
              const mine = m.senderId === user?.id;
              return (
                <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <p
                    className={`max-w-[75%] rounded-2xl px-3 py-2 text-[12px] leading-snug ${
                      mine ? "rounded-br-sm bg-ink text-white" : "rounded-bl-sm bg-white text-ink shadow-sm"
                    }`}
                  >
                    {m.body}
                    <span className={`ml-2 align-bottom text-[8px] ${mine ? "text-white/60" : "text-ink/40"}`}>
                      {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </p>
                </div>
              );
            })}
            {messages.length === 0 && (
              <p className="pt-8 text-center text-[11px] text-ink/45">No messages yet — say hello to {active.otherUser.name}.</p>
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
                // One typing frame every couple of seconds is enough; sending
                // one per keystroke floods the socket and the peer.
                const now = Date.now();
                if (now - lastTypingRef.current > 2000) {
                  lastTypingRef.current = now;
                  send({ type: "typing", conversationId: activeId });
                }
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

      <NewChatSheet open={newChatOpen} onClose={() => setNewChatOpen(false)} onPick={startChat} meId={user?.id} />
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
