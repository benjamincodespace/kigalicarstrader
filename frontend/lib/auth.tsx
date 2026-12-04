"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiError } from "./api";
import { socketBase } from "./realtime";
import { cacheUser, cachedUser, clearSessionToken, setSessionToken } from "./session";
import type { PublicUser } from "./types";

interface AuthState {
  user: PublicUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  signIn: (phone: string, password: string) => Promise<PublicUser>;
  signUp: (name: string, phone: string, password: string) => Promise<PublicUser>;
  registerAdmin: (name: string, phone: string, password: string, superKey: string) => Promise<PublicUser>;
  signOut: () => Promise<void>;
  unread: { notifications: number };
  refreshUnread: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState({ notifications: 0 });

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.me();
      // Only administrators hold a session now: drop anything else.
      if (data.role !== "admin") {
        clearSessionToken();
        setUser(null);
        void api.logout().catch(() => undefined);
        return;
      }
      setUser(data);
      cacheUser(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // Both the cookie and the stored fallback token are unusable now.
        clearSessionToken();
        setUser(null);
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
      setUnread({ notifications: 0 });
    }
  }, []);

  useEffect(() => {
    // Show the last known account immediately (avoids flashing the signed-out
    // UI on a slow API); /users/me confirms or clears it right after.
    const cached = cachedUser<PublicUser>();
    if (cached?.role === "admin") setUser(cached);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (user) void refreshUnread();
  }, [user, refreshUnread]);

  // One authenticated socket keeps the header badges live. Notifications are
  // persisted server-side first, so a reconnect replays the stored unread count.
  useEffect(() => {
    if (!user) return;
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
              setUnread((prev) => ({ notifications: prev.notifications + 1 }));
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
        socket.onerror = () => socket?.close();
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
  }, [user]);

  const signIn = useCallback(async (phone: string, password: string) => {
    const { data } = await api.login({ phone, password });
    if (data.token) setSessionToken(data.token);
    cacheUser(data.user);
    setUser(data.user);
    void refreshUnread();
    return data.user;
  }, [refreshUnread]);

  const signUp = useCallback(async (name: string, phone: string, password: string) => {
    const { data } = await api.signup({ name, phone, password });
    if (data.token) setSessionToken(data.token);
    cacheUser(data.user);
    setUser(data.user);
    void refreshUnread();
    return data.user;
  }, [refreshUnread]);

  const registerAdmin = useCallback(
    async (name: string, phone: string, password: string, superKey: string) => {
      const { data } = await api.registerAdmin({ name, phone, password, superKey });
      if (data.token) setSessionToken(data.token);
      cacheUser(data.user);
      setUser(data.user);
      void refreshUnread();
      return data.user;
    },
    [refreshUnread],
  );

  const signOut = useCallback(async () => {
    await api.logout().catch(() => undefined);
    clearSessionToken();
    setUser(null);
    setUnread({ notifications: 0 });
  }, []);

  const value = useMemo(
    () => ({ user, loading, refresh, signIn, signUp, registerAdmin, signOut, unread, refreshUnread }),
    [user, loading, refresh, signIn, signUp, registerAdmin, signOut, unread, refreshUnread],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
