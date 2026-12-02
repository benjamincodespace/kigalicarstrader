"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useAuth } from "./auth";

export interface RealtimeEvent {
  type: "notification" | "error";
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
  const handlerRef = useRef(onEvent);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    handlerRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!user || !enabled) return;
    let closed = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let socket: WebSocket | null = null;

    async function connect() {
      try {
        const { data } = await api.wsTicket();
        if (closed) return;
        socket = new WebSocket(`${socketBase()}/api/v1/ws?ticket=${encodeURIComponent(data.ticket)}`);

        socket.onopen = () => {
          attempt = 0;
          setConnected(true);
        };
        socket.onmessage = (event) => {
          try {
            handlerRef.current(JSON.parse(event.data) as RealtimeEvent);
          } catch {
            /* ignore malformed frames */
          }
        };
        socket.onclose = () => {
          setConnected(false);
          if (!closed) {
            const delay = Math.min(1000 * 2 ** attempt, 15_000);
            attempt += 1;
            timer = setTimeout(connect, delay);
          }
        };
        socket.onerror = () => socket?.close();
      } catch {
        if (!closed) timer = setTimeout(connect, 5000);
      }
    }

    void connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      socket?.close();
      socket = null;
    };
  }, [user, enabled]);

  return { connected };
}
