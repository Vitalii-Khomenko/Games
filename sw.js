// Service worker for the installed app (built by scripts/build.mjs; do not edit). Same-origin files only.
const CACHE = 'games-f1bf4dcd02f6';
const FILES = [
  "./",
  "./index.html",
  "./apps/blockfall.html",
  "./apps/bricks.html",
  "./apps/checkers.html",
  "./apps/chess.html",
  "./apps/chess-timer.html",
  "./apps/colonies.html",
  "./apps/crossnumber.html",
  "./apps/dots.html",
  "./apps/durak.html",
  "./apps/fifteen.html",
  "./apps/freecell.html",
  "./apps/kakuro.html",
  "./apps/lights.html",
  "./apps/mahjong.html",
  "./apps/merge.html",
  "./apps/mines.html",
  "./apps/nonogram.html",
  "./apps/orbs.html",
  "./apps/sea-battle.html",
  "./apps/snake.html",
  "./apps/solitaire.html",
  "./apps/spider.html",
  "./apps/sudoku.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('games-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html')))
  );
});
