/*
 * epics/ep_074_strategy_war/distributed_github_sync/app/distributed_sync_client.js — Disconnected JSON State Ingestor & GitHub Gist Action Outbox client (zero direct DB connection, zero Cloudflare).
 *
 * VERSION HISTORY
 * v1.2.0 · 2026-12-27 04:50 · Default stateUrl now points to the live read-only State Gist feed (auto-migrating saved '../data/state_latest.json' configs) with automatic offline fallback to '../data/state_latest.json'.
 * v1.1.0 · 2026-12-24 15:37 · Switched to GitHub Gist transport (State Gist raw URL + atomic Inbox Gist comments with Gist-only token + HMAC Player Token in localStorage), added getSyncMode() for honest VIEW-ONLY vs LIVE GIST status badges, and removed Cloudflare/repo-contents PAT paths.
 * v1.0.0 · 2026-12-24 13:47 · Initial version: polls data/state_latest.json on configurable cadence, caches last snapshot in localStorage, queues Action JSON envelopes, and reconciles receipts[].
 */

(function (global) {
  'use strict';

  const CFG_KEY = 'sw_dist_sync_cfg_v2';
  const CACHE_KEY = 'sw_dist_last_state_v1';
  const OUTBOX_KEY = 'sw_dist_outbox_v1';
  const SEEN_RECEIPTS_KEY = 'sw_dist_seen_receipts_v1';

  const LIVE_STATE_GIST_URL = 'https://gist.githubusercontent.com/edebell67/1bbee22eb30ceb36d6943d7cba29109c/raw/state_latest.json';
  const STATIC_FALLBACK_URL = '../data/state_latest.json';

  const DEFAULT_SYNC_CFG = {
    stateUrl: LIVE_STATE_GIST_URL,
    inboxGistId: '',
    gistToken: '',
    playerToken: '',
    localInboxUrl: '',
    pollIntervalSec: 120,
    playerId: 0
  };

  function makeActionId() {
    const ts = new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15) + 'Z';
    const rnd = Math.random().toString(16).slice(2, 10);
    return `act_${ts}_${rnd}`;
  }

  class DistributedSyncClient {
    constructor(overrides = {}) {
      const saved = this._loadCfg();
      // Auto-migrate legacy frozen default '../data/state_latest.json' to live State Gist feed
      if (saved && saved.stateUrl === STATIC_FALLBACK_URL) {
        saved.stateUrl = LIVE_STATE_GIST_URL;
        this._saveJson(CFG_KEY, saved);
      }
      this.cfg = { ...DEFAULT_SYNC_CFG, ...saved, ...overrides };
      this.outbox = this._loadJson(OUTBOX_KEY, []);
      this.seenReceipts = new Set(this._loadJson(SEEN_RECEIPTS_KEY, []));
      this.lastSyncAt = null;
      this.lastSeq = null;
      this.lastSessionId = null;
    }

    _loadJson(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    }

    _saveJson(key, val) {
      try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
    }

    _loadCfg() {
      return this._loadJson(CFG_KEY, {});
    }

    saveConfig(partial) {
      this.cfg = { ...this.cfg, ...partial };
      this._saveJson(CFG_KEY, this.cfg);
      return this.cfg;
    }

    hasWriteTransport() {
      const hasGist = Boolean((this.cfg.inboxGistId || '').trim() && (this.cfg.gistToken || '').trim());
      const hasLocal = Boolean((this.cfg.localInboxUrl || '').trim());
      return hasGist || hasLocal;
    }

    hasExternalStateFeed() {
      const url = (this.cfg.stateUrl || '').trim();
      return /^https?:\/\//i.test(url);
    }

    /**
     * Honest UI sync mode (#8):
     * - 'live_gist': write transport configured (Gist or local test inbox)
     * - 'live_readonly': external live State Gist URL configured, no write transport
     * - 'view_only': bundled static snapshot (../data/state_latest.json), no write transport
     */
    getSyncMode(state = null) {
      if (state && state.view_only_snapshot && !this.hasWriteTransport()) return 'view_only';
      if (this.hasWriteTransport()) return 'live_gist';
      if (this.hasExternalStateFeed()) return 'live_readonly';
      return 'view_only';
    }

    getCachedState() {
      return this._loadJson(CACHE_KEY, null);
    }

    getPendingOutbox() {
      return this.outbox.filter((a) => a.status === 'queued' || a.status === 'submitted');
    }

    async fetchLatestState() {
      const base = (this.cfg.stateUrl || LIVE_STATE_GIST_URL).trim();
      const sep = base.includes('?') ? '&' : '?';
      const url = `${base}${sep}_t=${Date.now()}`;
      try {
        const resp = await fetch(url, { cache: 'no-store' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const state = await resp.json();
        this.lastSyncAt = new Date().toISOString();
        this.lastSeq = state.seq ?? null;
        this.lastSessionId = state.session_id || null;
        this._saveJson(CACHE_KEY, state);
        const newReceipts = this.reconcileReceipts(state.receipts || []);
        await this.flushQueuedOutbox();
        return { ok: true, state, newReceipts, fromCache: false };
      } catch (err) {
        const cached = this.getCachedState();
        if (cached) return { ok: true, state: cached, newReceipts: [], fromCache: true, error: err.message };
        // Final fallback to bundled static snapshot if offline on first visit
        if (base !== STATIC_FALLBACK_URL) {
          try {
            const fbResp = await fetch(STATIC_FALLBACK_URL, { cache: 'no-store' });
            if (fbResp.ok) {
              const fbState = await fbResp.json();
              return { ok: true, state: fbState, newReceipts: [], fromCache: true, error: err.message };
            }
          } catch {}
        }
        return { ok: false, state: null, newReceipts: [], fromCache: true, error: err.message };
      }
    }

    reconcileReceipts(receipts) {
      if (!Array.isArray(receipts) || !receipts.length) return [];
      const fresh = [];
      const byId = new Map();
      receipts.forEach((r) => { if (r && r.action_id) byId.set(r.action_id, r); });

      let changed = false;
      this.outbox = this.outbox.map((item) => {
        const r = byId.get(item.action_id);
        if (r && item.status !== 'confirmed') {
          changed = true;
          if (!this.seenReceipts.has(r.action_id)) {
            this.seenReceipts.add(r.action_id);
            fresh.push(r);
          }
          return { ...item, status: 'confirmed', receipt: r };
        }
        return item;
      }).slice(0, 60);

      if (changed) {
        this._saveJson(OUTBOX_KEY, this.outbox);
        this._saveJson(SEEN_RECEIPTS_KEY, [...this.seenReceipts].slice(-200));
      }
      return fresh;
    }

    async submitAction({ type, payload = {}, expectedPrice = null }) {
      const envelope = {
        action_id: makeActionId(),
        player_id: Number(this.cfg.playerId || 0),
        player_token: (this.cfg.playerToken || '').trim(),
        session_id: this.lastSessionId || '',
        base_seq: this.lastSeq,
        client_ts: new Date().toISOString(),
        expected_price: expectedPrice,
        type,
        payload
      };

      const record = { ...envelope, status: 'queued', transport: 'local' };
      this.outbox.unshift(record);
      this.outbox = this.outbox.slice(0, 60);
      this._saveJson(OUTBOX_KEY, this.outbox);

      const sent = await this._deliverEnvelope(envelope);
      if (sent.ok) {
        record.status = 'submitted';
        record.transport = sent.transport;
        this._saveJson(OUTBOX_KEY, this.outbox);
        return { ok: true, submitted: true, transport: sent.transport, action: record };
      }
      return { ok: true, submitted: false, queuedOffline: true, error: sent.error, action: record };
    }

    async flushQueuedOutbox() {
      let sentCount = 0;
      for (const item of this.outbox) {
        if (item.status !== 'queued') continue;
        const env = {
          action_id: item.action_id,
          player_id: item.player_id,
          player_token: item.player_token || (this.cfg.playerToken || '').trim(),
          session_id: item.session_id,
          base_seq: item.base_seq,
          client_ts: item.client_ts,
          expected_price: item.expected_price,
          type: item.type,
          payload: item.payload
        };
        const res = await this._deliverEnvelope(env);
        if (res.ok) {
          item.status = 'submitted';
          item.transport = res.transport;
          sentCount += 1;
        }
      }
      if (sentCount > 0) this._saveJson(OUTBOX_KEY, this.outbox);
      return sentCount;
    }

    async _deliverEnvelope(envelope) {
      // 1. GitHub Inbox Gist Comments API (atomic, append-only, GitHub server-stamped created_at; Gist-only token cannot touch edebell67/epics)
      if ((this.cfg.inboxGistId || '').trim() && (this.cfg.gistToken || '').trim()) {
        try {
          const gid = this.cfg.inboxGistId.trim();
          const apiUrl = `https://api.github.com/gists/${encodeURIComponent(gid)}/comments`;
          const resp = await fetch(apiUrl, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${this.cfg.gistToken.trim()}`,
              'Accept': 'application/vnd.github+json',
              'X-GitHub-Api-Version': '2022-11-28',
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ body: JSON.stringify(envelope) })
          });
          if (!resp.ok) throw new Error(`GitHub Gist HTTP ${resp.status}`);
          return { ok: true, transport: 'github_gist' };
        } catch (err) {
          return { ok: false, error: err.message };
        }
      }

      // 2. Local E2E test inbox endpoint (only when explicitly configured for local testing)
      if ((this.cfg.localInboxUrl || '').trim()) {
        try {
          const resp = await fetch(this.cfg.localInboxUrl.trim(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(envelope)
          });
          if (!resp.ok) throw new Error(`Local inbox HTTP ${resp.status}`);
          return { ok: true, transport: 'local_inbox' };
        } catch (err) {
          return { ok: false, error: err.message };
        }
      }

      return { ok: false, error: 'View-only mode — configure Inbox Gist ID + Gist-only token in Sync Setup to submit actions' };
    }
  }

  global.DistributedSyncClient = DistributedSyncClient;
})(window);
