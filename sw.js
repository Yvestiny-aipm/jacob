const CACHE_VERSION = "pelvic-app-static-v19";
const IMAGE_CACHE_VERSION = "pelvic-app-images-v2";
const IMAGE_PATH_RE = /\.(svg|png|jpe?g|gif|webp)(\?.*)?$/i;
const STATIC_CACHE_PREFIX = "pelvic-app-static-v";
const IMAGE_OLD_VERSION = "pelvic-app-images-v1";

let CONTENT_DATA = null;
try {
  self.window = self;
  importScripts("./js/content-data.js");
  CONTENT_DATA = self.JACOB_CONTENT || null;
} catch (_error) {
  CONTENT_DATA = null;
}

async function loadContentData() {
  if (CONTENT_DATA) return CONTENT_DATA;
  try {
    const response = await fetch("./js/content-data.js", { cache: "no-cache" });
    if (!response.ok) return null;
    const text = await response.text();
    const start = text.indexOf("{");
    const end = text.lastIndexOf("};");
    if (start < 0 || end < 0) return null;
    CONTENT_DATA = JSON.parse(text.slice(start, end + 1));
    return CONTENT_DATA;
  } catch (_error) {
    return null;
  }
}

const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./sw.js",
  "./robots.txt",
  "./_headers",
  "./css/tokens.css",
  "./css/styles.css",
  "./css/content-layout.css",
  "./js/content-data.js",
  "./js/config.js",
  "./js/storage.js",
  "./js/timer.js",
  "./js/app.js",
  "./assets/fonts/Geist-Variable.woff2",
  "./assets/icons/icon.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/apple-touch-icon.png",
  "./assets/original/site/logo.svg",
  "./assets/original/site/logo_dark.svg",
  "./assets/original/site/author.png"
];

async function warmImageCacheInBackground() {
  const data = await loadContentData();
  if (!data || data.imageCache === "lazy") return;
  const images = new Set(Array.isArray(data.images) ? data.images : []);
  STATIC_ASSETS.filter((asset) => IMAGE_PATH_RE.test(asset)).forEach((asset) => {
    images.add(asset.replace(/^\.\//, ""));
    images.add(asset);
  });
  if (!images.size) return;
  const cache = await caches.open(IMAGE_CACHE_VERSION);
  for (const src of images) {
    if (typeof src !== "string" || !src) continue;
    try {
      const response = await fetch(src, { cache: "no-cache" });
      if (response && (response.ok || response.type === "opaque")) {
        await cache.put(src, response.clone());
      }
    } catch (_error) {
      // Ignore per-image caching failures.
    }
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const tasks = STATIC_ASSETS.map(async (asset) => {
      try {
        const response = await fetch(asset, { cache: "no-cache" });
        if (response.ok) {
          // Cloudflare Pages 308-redirects /index.html -> /. A redirected response
          // cannot be served to a navigation, so store a clean copy.
          const toCache = response.redirected
            ? new Response(await response.blob(), { status: 200, statusText: "OK", headers: response.headers })
            : response.clone();
          await cache.put(asset, toCache);
        }
      } catch (_error) {
        // Ignore one-off precache failures.
      }
    });
    await Promise.all(tasks);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => (key.startsWith(STATIC_CACHE_PREFIX) && key !== CACHE_VERSION) || key === IMAGE_OLD_VERSION)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
  event.waitUntil(
    warmImageCacheInBackground().catch(() => {
      // Keep activation resilient on image warming errors.
    })
  );
});

async function cacheFirstImage(request) {
  const imageCache = await caches.open(IMAGE_CACHE_VERSION);
  const staticCache = await caches.open(CACHE_VERSION);
  const fromImageCache = await imageCache.match(request, { ignoreSearch: true });
  if (fromImageCache) return fromImageCache;
  const fromStatic = await staticCache.match(request, { ignoreSearch: true });
  if (fromStatic) return fromStatic;

  try {
    const network = await fetch(request);
    if (network && (network.ok || network.type === "opaque") && request.url.startsWith(self.location.origin)) {
      await imageCache.put(request, network.clone());
    }
    return network;
  } catch (_error) {
    return Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  if (event.request["method"] !== "GET") return;
  const url = new URL(event.request.url);
  const isImageRequest = event.request.destination === "image" || IMAGE_PATH_RE.test(url.pathname);
  const isNavigationRequest = event.request.mode === "navigate";
  if (isImageRequest) {
    event.respondWith(cacheFirstImage(event.request));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(event.request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const network = await fetch(event.request);
      if (network && network.ok && event.request.url.startsWith(self.location.origin)) {
        cache.put(event.request, network.clone());
      }
      return network;
    } catch (_error) {
      if (isNavigationRequest) {
        const fallback = await cache.match("./index.html");
        return fallback || Response.error();
      }
      return Response.error();
    }
  })());
});
