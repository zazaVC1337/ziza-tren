/*
 * Service Worker приложения «Workout Tracker 5/3/1».
 * Стратегия: cache-first для собственной статики, навигационный fallback на index.html.
 * При выпуске новой версии увеличьте CACHE_VERSION: старый кэш удалится при активации.
 */

const CACHE_PREFIX = 'workout-531-shell-';
const CACHE_VERSION = 'v6';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

const APP_SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './js/constants.js',
  './js/program.js',
  './js/calc.js',
  './js/state.js',
  './js/progression.js',
  './js/exercise-form.js',
  './js/gestures.js',
  './js/settings.js',
  './js/backup.js',
  './js/render.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

// Абсолютные URL вычисляются от расположения sw.js, поэтому подкаталог GitHub Pages учитывается.
const SW_URL = self.location.href;
const SCOPE_URL = new URL('./', SW_URL);
const INDEX_URL = new URL('./index.html', SW_URL).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // cache: 'reload' заставляет обновить статику в HTTP-кэше, чтобы новая версия не собралась из старых файлов.
      const requests = APP_SHELL.map(
        (path) => new Request(new URL(path, SW_URL).href, { cache: 'reload' }),
      );
      await cache.addAll(requests);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // Удаляем только свои старые кэши: на origin GitHub Pages могут жить кэши других приложений.
      const staleKeys = keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME);
      await Promise.all(staleKeys.map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE_URL.href)) {
    return;
  }

  event.respondWith(handleRequest(request));
});

async function handleRequest(request) {
  // Сначала отдаём точное совпадение из кэша; сеть для статики используется только при промахе.
  const cached = await caches.match(request);
  if (cached) {
    return cached;
  }

  if (request.mode === 'navigate') {
    const cache = await caches.open(CACHE_NAME);
    const fallback = await cache.match(INDEX_URL);
    if (fallback) {
      return fallback;
    }
  }

  // Ответы, которых нет в перечне статических ресурсов, не кэшируем.
  return fetch(request);
}
