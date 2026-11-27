/**
 * Session persistence helpers.
 *
 * The API sets an httpOnly session cookie, which stays the primary mechanism.
 * Some environments drop that cookie (third-party-cookie blocking in an
 * embedded preview, strict privacy modes, a proxy that strips Set-Cookie), so
 * the login response's bearer token is kept as a fallback and sent alongside
 * the cookie. The last known user is cached so a slow or briefly unavailable
 * API never looks like a signed-out account.
 */

const TOKEN_KEY = "kct.session.token";
const USER_KEY = "kct.session.user";

export const SESSION_TOKEN_KEY = TOKEN_KEY;

type Listener = () => void;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((listener) => listener());
}

/** Subscribes to local sign-in/sign-out changes. Returns an unsubscribe fn. */
export function onSessionChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSessionToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* storage may be unavailable; the cookie still works */
  }
  emit();
}

export function clearSessionToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
  } catch {
    /* ignore */
  }
  emit();
}

export function cachedUser<T>(): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function cacheUser(user: unknown): void {
  if (typeof window === "undefined") return;
  try {
    if (user) window.localStorage.setItem(USER_KEY, JSON.stringify(user));
    else window.localStorage.removeItem(USER_KEY);
  } catch {
    /* ignore */
  }
}
