"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useAuth } from "./auth";

export interface RealtimeEvent {
  type: "message" | "typing" | "read" | "presence" | "notification" | "error";
  payload?: Record<string, unknown>;
}

export function socketBase(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) return process.env.NEXT_PUBLIC_WS_URL.replace(/\/$/, "");
  if (typeof window === "undefined") return "ws://localhost:8080";
  const protocol = window.location.protocol === "https:" ? "wss" : "ws";
  return `${protocol}://${window.location.hostname}:8080`;
}

/**
 * Opens an authenticated WebSocket using a short-lived ticket and reconnects
 * with exponential backoff. Events are delivered to the latest handler.
 */
export function useRealtime(onEvent: (event: RealtimeEvent) => void, enabled = true) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const handlerRef = useRef(onEvent);
  const socketRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    handlerRef.current = onEvent;
  }, [onEvent]);

  // Keyed on the account id, not the user object: a profile refresh replaces the
  // object with an equal copy and must not tear down a socket mid-handshake.
  useEffect(() => {
    if (!userId || !enabled) return;
    let closed = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function connect() {
      try {
        const { data } = await api.wsTicket();
        if (closed) return;
        const ws = new WebSocket(`${socketBase()}/api/v1/ws?ticket=${encodeURIComponent(data.ticket)}`);
        socketRef.current = ws;

        ws.onopen = () => {
          attempt = 0;
          setConnected(true);
        };
        ws.onmessage = (event) => {
          try {
            handlerRef.current(JSON.parse(event.data) as RealtimeEvent);
          } catch {
            /* ignore malformed frames */
          }
        };
        ws.onclose = () => {
          setConnected(false);
          if (!closed) {
            const delay = Math.min(1000 * 2 ** attempt, 15_000);
            attempt += 1;
            timer = setTimeout(connect, delay);
          }
        };
        // A rejected handshake (bad ticket, origin not allowed) fires error and
        // then close, which schedules the retry. Closing a CONNECTING socket here
        // aborts the handshake and reports "closed before the connection was
        // established", hiding the real status code.
        ws.onerror = () => {
          if (ws.readyState === WebSocket.OPEN) ws.close();
        };
      } catch {
        if (!closed) timer = setTimeout(connect, 5000);
      }
    }

    void connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [userId, enabled]);

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }, []);

  return { connected, send };
}
