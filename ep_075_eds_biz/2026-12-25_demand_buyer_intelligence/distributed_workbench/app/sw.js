/*
 * epics/ep_075_eds_biz/2026-12-25_demand_buyer_intelligence/distributed_workbench/app/sw.js — Minimal shell-only Service Worker for EP075 Distributed Workbench (explicitly NEVER caches encrypted or decrypted state payloads).
 *
 * VERSION HISTORY
 * v1.2.0 · 2026-12-27 · Bumped cache to ep075-shell-v4 for Encrypted GitHub Gist default transport release.
 * v1.1.0 · 2026-12-27 · Added style.css to static shell cache and bumped cache to ep075-shell-v3 for Tech Principle UI parity release.
 * v1.0.1 · 2026-12-27 · Added app.js to static shell cache list alongside CSP extraction.
 * v1.0.0 · 2026-12-27 · Initial version: caches static app shell only; bypasses cache for all .enc.json and GitHub API requests to preserve strict privacy and erasure guarantees.
 */
const CACHE = 'ep075-shell-v4';
const SHELL = ['./index.html', './style.css', './app.js', './distributed_sync_client.js', './manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('fetch', e => {
  const url = e.request.url;
  if (url.includes('.enc.json') || url.includes('api.github.com')) {
    return; // Never cache encrypted snapshots or private API traffic
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
