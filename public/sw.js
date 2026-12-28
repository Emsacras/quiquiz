const CACHE = "quiquiz-shell-v57";
const PRECACHE = [
  "/",
  "/index.html",
  "/css/style.css",
  "/css/theme-cuicui.css",
  "/js/app.js",
  "/js/images.js",
  "/js/photo-search.js",
  "/js/country-outlines.js",
  "/js/quiz-play.js",
  "/js/quiz-page.js",
  "/js/test-page.js",
  "/js/carnet.js",
  "/js/diplome.js",
  "/js/daily-page.js",
  "/js/classement.js",
  "/js/variant-families.js",
  "/js/scores.js",
  "/js/onboarding.js",
  "/js/admin-mod.js",
  "/js/moderation-errors.js",
  "/js/report.js",
  "/js/learning.js",
  "/js/progress.js",
  "/js/achievement-logos.js",
  "/js/achievement-unlock.js",
  "/js/profile.js",
  "/js/duel.js",
  "/js/router.js",
  "/js/catalog-nav.js",
  "/js/search.js",
  "/js/validation.js",
  "/assets/favicon.png",
  "/assets/placeholder.svg",
  "/assets/mascot/cui-cui.webp",
  "/manifest.webmanifest",
  "/robots.txt",
  "/sitemap.xml",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() =>
      self.clients.claim(),
    ),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/data/") || url.pathname.startsWith("/auth/") || url.pathname === "/admin/session") {
    event.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }
  // JS/CSS : réseau d’abord pour ne jamais rester coincé sur un ancien app.js.
  if (url.pathname.startsWith("/js/") || url.pathname.startsWith("/css/") || url.pathname.startsWith("/admin")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok && url.origin === self.location.origin) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req)),
    );
    return;
  }
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok && url.origin === self.location.origin) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
