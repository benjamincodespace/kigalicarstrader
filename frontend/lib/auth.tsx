"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { socketBase } from "./realtime";
import {
  cacheUser,
  cachedUser,
  clearSessionToken,
  getSessionToken,
  onSessionChange,
  SESSION_TOKEN_KEY,
  setSessionToken,
} from "./session";
import type { PublicUser } from "./types";

interface AuthState {
  user: PublicUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  signIn: (phone: string, password: string) => Promise<PublicUser>;
  signUp: (name: string, phone: string, password: string) => Promise<PublicUser>;
  signOut: () => Promise<void>;
  unread: { messages: number; notifications: number };
  refreshUnread: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState({ messages: 0, notifications: 0 });
  const userRef = useRef<PublicUser | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.me();
      setUser(data);
      cacheUser(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // The server rejected both the cookie and the stored token.
        setUser(null);
        cacheUser(null);
        clearSessionToken();
      } else {
        // A network or server hiccup must not look like a signed-out account.
        setUser((prev) => prev ?? cachedUser<PublicUser>());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshUnread = useCallback(async () => {
    try {
      const { data } = await api.unread();
      setUnread(data);
    } catch {
      setUnread({ messages: 0, notifications: 0 });
    }
  }, []);

  // Restore the last known account immediately, then revalidate with the API.
  useEffect(() => {
    if (getSessionToken()) {
      const cached = cachedUser<PublicUser>();
      if (cached) setUser(cached);
    }
    void refresh();
  }, [refresh]);

  // Any cleared session (expired token, 401 from an action, logout) drops the
  // in-memory account so the UI and the server agree.
  useEffect(
    () =>
      onSessionChange(() => {
        if (!getSessionToken()) setUser(null);
      }),
    [],
  );

  // Keep tabs in sync: a sign-in or sign-out in one tab applies to the others.
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== SESSION_TOKEN_KEY) return;
      if (!event.newValue) {
        setUser(null);
        return;
      }
      void refresh();
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refresh]);

  // Revalidate when the tab regains focus so an expired session is discovered
  // before the user attempts an action.
  useEffect(() => {
    function revalidate() {
      if (document.visibilityState === "visible" && (userRef.current || getSessionToken())) void refresh();
    }
    window.addEventListener("focus", revalidate);
    document.addEventListener("visibilitychange", revalidate);
    return () => {
      window.removeEventListener("focus", revalidate);
      document.removeEventListener("visibilitychange", revalidate);
    };
  }, [refresh]);

  useEffect(() => {
    if (user) void refreshUnread();
  }, [user, refreshUnread]);

  // One authenticated socket keeps the header badges live. Notifications are
  // persisted server-side first, so a reconnect replays the stored unread count.
  // Keyed on the account id so a profile refresh does not restart the socket.
  useEffect(() => {
    if (!user?.id) return;
    let closed = false;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;

    async function connect() {
      try {
        const { data } = await api.wsTicket();
        if (closed) return;
        socket = new WebSocket(`${socketBase()}/api/v1/ws?ticket=${encodeURIComponent(data.ticket)}`);
        socket.onopen = () => {
          attempt = 0;
        };
        socket.onmessage = (event) => {
          try {
            const frame = JSON.parse(event.data) as { type?: string };
            if (frame.type === "notification") {
              setUnread((prev) => ({ ...prev, notifications: prev.notifications + 1 }));
            }
            if (frame.type === "message") {
              setUnread((prev) => ({ ...prev, messages: prev.messages + 1 }));
            }
          } catch {
            /* ignore malformed frames */
          }
        };
        socket.onclose = () => {
          if (closed) return;
          retry = setTimeout(connect, Math.min(1000 * 2 ** attempt, 15_000));
          attempt += 1;
        };
        // Let the close event drive the retry: closing a socket that is still
        // CONNECTING aborts the handshake and reports "closed before the
        // connection was established" instead of the handshake's status.
        socket.onerror = () => {
          if (socket?.readyState === WebSocket.OPEN) socket.close();
        };
      } catch {
        if (!closed) retry = setTimeout(connect, 5000);
      }
    }

    void connect();
    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      socket?.close();
      socket = null;
    };
  }, [user?.id]);

  const signIn = useCallback(async (phone: string, password: string) => {
    const { data } = await api.login({ phone, password });
    setSessionToken(data.token);
    cacheUser(data.user);
    setUser(data.user);
    void refreshUnread();
    return data.user;
  }, [refreshUnread]);

  const signUp = useCallback(async (name: string, phone: string, password: string) => {
    const { data } = await api.signup({ name, phone, password });
    setSessionToken(data.token);
    cacheUser(data.user);
    setUser(data.user);
    void refreshUnread();
    return data.user;
  }, [refreshUnread]);

  const signOut = useCallback(async () => {
    await api.logout().catch(() => undefined);
    clearSessionToken();
    cacheUser(null);
    setUser(null);
    setUnread({ messages: 0, notifications: 0 });
  }, []);

  const value = useMemo(
    () => ({ user, loading, refresh, signIn, signUp, signOut, unread, refreshUnread }),
    [user, loading, refresh, signIn, signUp, signOut, unread, refreshUnread],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
