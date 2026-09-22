/* align — offline shell.
   Caches the app itself. Journal data lives in IndexedDB and is never touched here. */
const CACHE = "align-v15";
const FILES = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon-180.png",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// the app itself: ask the network first so a deploy shows up on a normal reload.
// no signal, or too slow: fall back to the cached copy so it still opens offline.
function appFirst(req) {
  const net = fetch(req.url, { cache: "no-cache" }).then(res => {
    if (res && res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put("./index.html", copy));
      return res;
    }
    return caches.match("./index.html").then(hit => hit || res);   // server error: keep the app
  });
  const slow = new Promise(r => setTimeout(r, 3000)).then(() => caches.match("./index.html"));
  return Promise.race([net, slow])
    .then(res => res || net)
    .catch(() => caches.match("./index.html"));
}

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  const isApp = e.request.mode === "navigate" ||
    (url.origin === self.location.origin && /\/(index\.html)?$/.test(url.pathname));
  if (isApp) { e.respondWith(appFirst(e.request)); return; }

  // everything else (icons, manifest): cache first
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return fetch(e.request)
        .then(res => {
          if (res && res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => caches.match("./index.html"));
    })
  );
});
