/* Kigali Car's Trade service worker — app shell, visited pages, offline fallback. */
// Bumped whenever these rules change: activating deletes every cache that is
// not this one, so an installed copy never runs a mix of two versions. Bump it
// in every release too: an unchanged sw.js never updates, and then the "New
// version ready" bar cannot appear.
const CACHE = "kct-pwa-v8";
// Public reads that may be shown from storage: the car list and the small
// pieces every page needs. Prices are still checked against the network first;
// the stored copy is only used when the API is asleep or slow.
const PUBLIC_API = ["/api/v1/vehicles", "/api/v1/site/settings", "/api/v1/announcements", "/api/v1/videos"];
// How long a public read may wait for the API before the stored copy is shown.
const API_WAIT_MS = 3500;
// Photos are large; only keep the ones that do not eat a phone's storage.
const MEDIA_MAX_BYTES = 2_000_000;
const OFFLINE_URL = "/offline";
const PRECACHE = [
  "/",
  "/cars",
  "/sell",
  "/messages",
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/images/kigali-logo.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

/**
 * A copy of a response that the Cache API will accept.
 *
 * `cache.put()` rejects anything carrying `Cache-Control: no-store`, and that is
 * exactly what Next.js sends for a server-rendered page — so the app shell was
 * never stored and an installed copy had nothing to open offline. The bytes are
 * copied into a response without the caching headers, which is safe here because
 * the cache is ours and is versioned by CACHE.
 */
async function storable(response) {
  if (!response || !response.ok || response.type === "opaque" || response.type === "opaqueredirect") {
    return null;
  }
  const headers = new Headers(response.headers);
  headers.delete("cache-control");
  headers.delete("expires");
  headers.delete("pragma");
  headers.delete("set-cookie");
  try {
    // clone() keeps the original untouched for whoever asked for it.
    return new Response(await response.clone().blob(), {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return null;
  }
}

async function store(cache, key, response) {
  const copy = await storable(response);
  if (copy) {
    try {
      await cache.put(key, copy);
    } catch {
      /* a quota error or an unstoreable response: the network copy still works */
    }
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // One by one, so a single failure cannot abort the install.
      await Promise.all(
        PRECACHE.map(async (url) => {
          try {
            const response = await fetch(url, { cache: "reload" });
            await store(cache, url, response);
          } catch {
            /* offline at install time: retry on the next visit */
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

function isAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname === "/favicon.ico"
  );
}

/**
 * A client-side navigation asks for the page's data rather than its HTML: an RSC
 * request, tagged in the header and with a cache-busting `_rsc` parameter. It is
 * stored under the same address without that parameter, so moving between pages
 * inside the app still works after the signal drops, instead of leaving the
 * router with a failed fetch.
 */
function isPageData(request, url) {
  return (
    request.headers.get("RSC") === "1" ||
    request.headers.get("Next-Router-Prefetch") === "1" ||
    url.searchParams.has("_rsc")
  );
}

function dataKey(url) {
  const key = new URL(url.toString());
  key.searchParams.delete("_rsc");
  // A namespace of its own: without the prefix, the payload for /cars
  // overwrites the cached HTML of /cars, and an offline navigation then renders
  // the router's raw flight data instead of the page.
  key.pathname = "/__rsc" + key.pathname;
  return key.toString();
}

// Pages: the network first, then what was stored for that address, then the
// offline page. A page the visitor opened stays available without a connection.
async function networkFirstPage(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await store(cache, request, response);
    return response;
  } catch {
    return (
      (await cache.match(request)) ||
      (await cache.match(request, { ignoreSearch: true })) ||
      (await cache.match(OFFLINE_URL)) ||
      (await cache.match("/")) ||
      new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })
    );
  }
}

async function networkFirstData(request, url) {
  const cache = await caches.open(CACHE);
  const key = dataKey(url);
  try {
    const response = await fetch(request);
    if (response.ok) await store(cache, key, response);
    return response;
  } catch {
    return (await cache.match(key)) || new Response("Offline", { status: 503 });
  }
}

/** A public read: the network first, but never for long. */
function isPublicApi(url) {
  return PUBLIC_API.some((path) => url.pathname === path || url.pathname.startsWith(path + "/"));
}

async function networkFirstApi(request) {
  const cache = await caches.open(CACHE);
  // Exact match: page 2 must never answer with the cars stored for page 1.
  const cached = await cache.match(request);
  const network = fetch(request)
    .then(async (response) => {
      if (response.ok) await store(cache, request, response);
      return response;
    })
    .catch(() => null);

  if (!cached) {
    const fresh = await network;
    if (fresh) return fresh;
    return new Response(JSON.stringify({ success: false, error: { code: "offline", message: "No connection" } }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }

  // The fresh copy keeps downloading in the background and is stored for the
  // next visit, even when the stored copy is the one shown now.
  const fresh = await Promise.race([
    network,
    new Promise((resolve) => setTimeout(() => resolve(null), API_WAIT_MS)),
  ]);
  return fresh || cached;
}

/** A listing photo: the stored copy answers at once, the network refreshes it. */
async function cacheFirstMedia(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) {
    fetch(request)
      .then((response) => store(cache, request, response))
      .catch(() => undefined);
    return cached;
  }
  try {
    const response = await fetch(request);
    const size = Number(response.headers.get("content-length") || 0);
    if (response.ok && size <= MEDIA_MAX_BYTES) await store(cache, request, response);
    return response;
  } catch {
    return new Response("", { status: 504 });
  }
}

// Chunks, icons and photos: the cached copy answers at once and is refreshed in
// the background. Hashed build chunks never change, so a stale copy is never
// possible for them.
async function cacheFirstAsset(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) {
    fetch(request)
      .then((response) => store(cache, request, response))
      .catch(() => undefined);
    return cached;
  }
  try {
    const response = await fetch(request);
    if (response.ok) await store(cache, request, response);
    return response;
  } catch {
    return new Response("", { status: 504 });
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Other API traffic is never stored: a session, a price or a count must stay
  // live. Only the public reads below and listing photos use the cache.
  if (url.pathname.startsWith("/api/")) {
    if (url.pathname.startsWith("/api/v1/media/")) {
      event.respondWith(cacheFirstMedia(request));
      return;
    }
    if (isPublicApi(url)) {
      event.respondWith(networkFirstApi(request));
      return;
    }
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
    return;
  }

  if (isPageData(request, url)) {
    event.respondWith(networkFirstData(request, url));
    return;
  }

  if (isAsset(url)) {
    event.respondWith(cacheFirstAsset(request));
  }
});
