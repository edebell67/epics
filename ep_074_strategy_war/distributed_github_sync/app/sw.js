/*
 * epics/ep_074_strategy_war/distributed_github_sync/app/sw.js — Offline PWA Service Worker for GitHub-Backed Distributed Strategy Wars.
 *
 * VERSION HISTORY
 * v1.0.4 · 2026-12-30 11:10 · Bumped CACHE_NAME to sw-distributed-v4 and switched app shell to network-first with offline cache fallback so deploys show up on the first refresh.
 * v1.0.3 · 2026-12-30 03:13 · Bumped CACHE_NAME to sw-distributed-v3 so installed PWAs immediately pick up Option B prizes, tiered attack fees, translucent expiring shields, persistent Player X (You), and Top Standings Performance Curves.
 * v1.0.2 · 2026-12-27 04:50 · Bumped CACHE_NAME to sw-distributed-v2 so existing browser tabs & installed PWAs immediately pick up the live State Gist default feed.
 * v1.0.1 · 2026-12-24 · Merged Claude's fix: state cached under a query-free key so ?_t= polling no longer stores a new copy each poll.
 * v1.0.0 · 2026-12-24 13:47 · Initial version: caches app shell for Home Screen offline launch; network-first with cache fallback for state_latest.json.
 */

const CACHE_NAME = 'sw-distributed-v4';
const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './vendor/three.min.js',
  './replay_engine.js',
  './radar_views.js',
  './solar_arena_3d.js',
  './coach_narrative.js',
  './distributed_sync_client.js',
  './app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  if (url.pathname.includes('state_latest.json') || url.pathname.includes('receipts_latest.json')) {
    event.respondWith(
      fetch(event.request)
        .then((resp) => {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(url.origin + url.pathname, clone));
          return resp;
        })
        .catch(() => caches.match(url.origin + url.pathname))
    );
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((resp) => {
        if (resp && resp.ok) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        }
        return resp;
      })
      .catch(() => caches.match(event.request))
  );
});
