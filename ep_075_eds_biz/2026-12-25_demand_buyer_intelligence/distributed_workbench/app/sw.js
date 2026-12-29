/*
 * epics/ep_075_eds_biz/2026-12-25_demand_buyer_intelligence/distributed_workbench/app/sw.js — Minimal shell-only Service Worker for EP075 Distributed Workbench (explicitly NEVER caches encrypted or decrypted state payloads).
 *
 * VERSION HISTORY
 * v1.6.0 · 2026-12-28 · Bumped cache to ep075-shell-v13 for v1.10.0 Competition / Alternatives pre-proposal gate UI.
 * v1.5.1 · 2026-12-28 · Bumped cache to ep075-shell-v12 for v1.9.1 clearer inbox 403/404 token error message.
 * v1.5.0 · 2026-12-28 · Bumped cache to ep075-shell-v11 for v1.9.0 durable suppression register, 3-state contactPermission, and append-only replyHistory release.
 * v1.4.1 · 2026-12-28 · Bumped cache to ep075-shell-v10 for v1.8.0 Muse contact-management & durable opt-out suppression release.
 * v1.4.0 · 2026-12-28 · Bumped cache to ep075-shell-v9 for v1.7.0 exact local enum/field/filter/urgent-bar parity release.
 * v1.3.0 · 2026-12-28 · Bumped cache to ep075-shell-v8 for v1.6.0 full 6-tab local parity + Capture a signal modal release.
 * v1.2.3 · 2026-12-28 · Bumped cache to ep075-shell-v7 for v1.5.0 rule-parent CBAM products + exact <head> CSP fix.
 * v1.2.2 · 2026-12-28 · Bumped cache to ep075-shell-v6 for v1.4.2 sandbox_runner form-submit & Lock DOM teardown release.
 * v1.2.1 · 2026-12-27 · Bumped cache to ep075-shell-v5, added ./sandbox_runner.html to shell cache, and bypassed gist.githubusercontent.com from SW caching.
 * v1.2.0 · 2026-12-27 · Bumped cache to ep075-shell-v4 for Encrypted GitHub Gist default transport release.
 * v1.1.0 · 2026-12-27 · Added style.css to static shell cache and bumped cache to ep075-shell-v3 for Tech Principle UI parity release.
 * v1.0.1 · 2026-12-27 · Added app.js to static shell cache list alongside CSP extraction.
 * v1.0.0 · 2026-12-27 · Initial version: caches static app shell only; bypasses cache for all .enc.json and GitHub API requests to preserve strict privacy and erasure guarantees.
 */
const CACHE = 'ep075-shell-v13';
const SHELL = ['./index.html', './style.css', './app.js', './distributed_sync_client.js', './manifest.webmanifest', './sandbox_runner.html'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('fetch', e => {
  const url = e.request.url;
  if (url.includes('.enc.json') || url.includes('api.github.com') || url.includes('gist.githubusercontent.com')) {
    return; // Never cache encrypted snapshots or private API traffic
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
