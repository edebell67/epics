/*
 * epics/ep_075_eds_biz/2026-12-25_demand_buyer_intelligence/distributed_workbench/app/distributed_sync_client.js — Browser WebCrypto AES-256-GCM Sync & Action Outbox client for EP075 Distributed Demand Workbench.
 *
 * VERSION HISTORY
 * v1.2.2 · 2026-12-28 · Improved 403/404 inbox submit error message per Claude (20261228T144213984_claude_f3187666) to explicitly explain missing 'gist' permission or Inbox Gist ID mismatch.
 * v1.2.1 · 2026-12-27 · Enforced distinct State vs Inbox Gist IDs and allowlisted raw_url host (https://gist.githubusercontent.com/) with zero Authorization header on >1MB truncated Gist fetches.
 * v1.2.0 · 2026-12-27 · Added Encrypted GitHub Gist default transport (State Gist + Inbox Gist comments) with fail-closed public===false verification and mandatory ep75_enc_v1 AES-256-GCM ciphertext.
 * v1.1.0 · 2026-12-27 · Hardened per Dot's review: added fail-closed verifyPrivateRepo() (rejects public, Pages-enabled, mismatched, or inaccessible repos before any read/write).
 * v1.0.0 · 2026-12-27 · Initial version: mirrors EP074 distributed_sync_client.js with native WebCrypto PBKDF2-SHA256 + AES-256-GCM decrypt/encrypt, in-memory credentials only (zero localStorage secrets), and Private GitHub Repo Contents API + local synthetic preview transport.
 */

(function (global) {
  'use strict';

  const DEFAULT_ITER = 100000;

  function b64ToBytes(b64) {
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToB64(bytes) {
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function getSubtle() {
    if (typeof crypto !== 'undefined' && crypto.subtle) return crypto.subtle;
    if (typeof require === 'function') return require('crypto').webcrypto.subtle;
    throw new Error('WebCrypto subtle API unavailable');
  }

  function getRandomBytes(n) {
    const arr = new Uint8Array(n);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
      return arr;
    }
    if (typeof require === 'function') {
      require('crypto').webcrypto.getRandomValues(arr);
      return arr;
    }
    throw new Error('Secure random unavailable');
  }

  async function deriveAesKey(passphrase, saltBytes, iterations) {
    const subtle = getSubtle();
    const enc = new TextEncoder();
    const keyMat = await subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: iterations || DEFAULT_ITER, hash: 'SHA-256' },
      keyMat,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptEnvelope(obj, passphrase) {
    const subtle = getSubtle();
    const salt = getRandomBytes(16);
    const iv = getRandomBytes(12);
    const key = await deriveAesKey(passphrase, salt, DEFAULT_ITER);
    const pt = new TextEncoder().encode(JSON.stringify(obj));
    const ctBuf = await subtle.encrypt({ name: 'AES-GCM', iv }, key, pt);
    return {
      schema: 'ep75_enc_v1',
      alg: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iter: DEFAULT_ITER,
      salt_b64: bytesToB64(salt),
      iv_b64: bytesToB64(iv),
      ct_b64: bytesToB64(new Uint8Array(ctBuf)),
      updated_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z')
    };
  }

  async function decryptEnvelope(env, passphrase) {
    if (!env || env.schema !== 'ep75_enc_v1') throw new Error('Invalid encrypted envelope schema');
    const subtle = getSubtle();
    const salt = b64ToBytes(env.salt_b64);
    const iv = b64ToBytes(env.iv_b64);
    const ct = b64ToBytes(env.ct_b64);
    const key = await deriveAesKey(passphrase, salt, env.iter || DEFAULT_ITER);
    const ptBuf = await subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return JSON.parse(new TextDecoder().decode(ptBuf));
  }

  function makeActionId() {
    const ts = new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15) + 'Z';
    const rnd = Array.from(getRandomBytes(4)).map(b => b.toString(16).padStart(2, '0')).join('');
    return `act_${ts}_${rnd}`;
  }

  class EP075DistributedClient {
    constructor() {
      this.session = {
        mode: 'encrypted_gist',
        stateUrl: '../data/state_latest.enc.json',
        apiRoot: 'https://api.github.com',
        stateGistId: '',
        inboxGistId: '',
        gistToken: '',
        repo: '',
        branch: 'main',
        ghPat: '',
        actorToken: '',
        passphrase: ''
      };
      this.unlocked = false;
      this.repoVerified = false;
      this.gistsVerified = false;
      this.bundle = null;
      this.pendingOutbox = [];
    }

    configure(opts) {
      Object.assign(this.session, opts || {});
      this.repoVerified = false;
      this.gistsVerified = false;
    }

    getModeBadge() {
      if (!this.unlocked) return 'LOCKED';
      if (this.session.mode === 'encrypted_gist') {
        return this.session.actorToken && this.session.inboxGistId && this.session.gistToken
          ? 'ENCRYPTED GIST SYNC (LIVE)'
          : 'ENCRYPTED GIST (READ-ONLY)';
      }
      if (this.session.mode === 'github_private' && this.session.ghPat && this.session.actorToken) {
        return 'PRIVATE REPO SYNC (VERIFIED)';
      }
      return 'LOCAL ENCRYPTED PREVIEW (READ-ONLY)';
    }

    async verifySecretGist(gistId, requireToken) {
      if (!gistId) throw new Error('Fail-closed: Secret Gist ID is required');
      if (requireToken && !this.session.gistToken) {
        throw new Error('Fail-closed: GitHub gist token required to submit encrypted updates');
      }
      const headers = { Accept: 'application/vnd.github+json' };
      if (this.session.gistToken) headers.Authorization = `Bearer ${this.session.gistToken}`;
      const res = await fetch(`${this.session.apiRoot}/gists/${encodeURIComponent(gistId)}`, {
        headers,
        cache: 'no-store'
      });
      if (!res.ok) throw new Error(`Fail-closed: Secret Gist verification failed (${res.status})`);
      const info = await res.json();
      if (info.public !== false) throw new Error('Fail-closed: Gist is PUBLIC — refusing to use non-secret Gist');
      return info;
    }

    async verifyPrivateRepo() {
      if (!this.session.repo || !this.session.repo.includes('/')) {
        throw new Error('Fail-closed: repo must be owner/repo');
      }
      if (!this.session.ghPat) {
        throw new Error('Fail-closed: PAT required for private repo');
      }
      const res = await fetch(`${this.session.apiRoot}/repos/${this.session.repo}`, {
        headers: {
          Authorization: `Bearer ${this.session.ghPat}`,
          Accept: 'application/vnd.github+json'
        }
      });
      if (!res.ok) throw new Error(`Fail-closed: repo verification failed (${res.status})`);
      const info = await res.json();
      if (info.private !== true) throw new Error('Fail-closed: repository is NOT private');
      if (info.has_pages === true) throw new Error('Fail-closed: GitHub Pages is enabled on repository');
      if (String(info.full_name || '').toLowerCase() !== this.session.repo.toLowerCase()) {
        throw new Error('Fail-closed: repository identity mismatch');
      }
      this.repoVerified = true;
      return info;
    }

    async fetchAndUnlock() {
      let rawEnv;
      if (this.session.mode === 'encrypted_gist') {
        if (this.session.inboxGistId && this.session.inboxGistId === this.session.stateGistId) {
          throw new Error('Fail-closed: State Gist ID and Inbox Gist ID must be distinct');
        }
        const gist = await this.verifySecretGist(this.session.stateGistId, false);
        const f = (gist.files || {})['state_latest.enc.json'];
        if (!f) throw new Error('Encrypted Gist is missing state_latest.enc.json');
        let contentText = f.content;
        if (f.truncated && f.raw_url) {
          const rawUrl = String(f.raw_url);
          if (!rawUrl.startsWith('https://gist.githubusercontent.com/') && !rawUrl.startsWith(this.session.apiRoot + '/')) {
            throw new Error('Fail-closed: unexpected raw_url host for truncated Gist');
          }
          // Never send Authorization/PAT header to raw_url host
          const r2 = await fetch(rawUrl, { cache: 'no-store' });
          if (!r2.ok) throw new Error(`Encrypted Gist raw fetch failed (${r2.status})`);
          contentText = await r2.text();
        }
        rawEnv = JSON.parse(contentText);
        if (this.session.inboxGistId) {
          await this.verifySecretGist(this.session.inboxGistId, false);
        }
        this.gistsVerified = true;
      } else if (this.session.mode === 'github_private') {
        await this.verifyPrivateRepo();
        const url = `${this.session.apiRoot}/repos/${this.session.repo}/contents/data/state_latest.enc.json?ref=${encodeURIComponent(this.session.branch)}`;
        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${this.session.ghPat}`,
            Accept: 'application/vnd.github+json'
          }
        });
        if (!res.ok) throw new Error(`Private repo fetch failed (${res.status})`);
        const meta = await res.json();
        rawEnv = JSON.parse(new TextDecoder().decode(b64ToBytes((meta.content || '').replace(/\s/g, ''))));
      } else {
        const res = await fetch(`${this.session.stateUrl}?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`Local encrypted state fetch failed (${res.status})`);
        rawEnv = await res.json();
      }
      this.bundle = await decryptEnvelope(rawEnv, this.session.passphrase);
      this.unlocked = true;
      return this.bundle;
    }

    async submitAction(type, payload) {
      if (!this.unlocked) throw new Error('Unlock workbench before submitting actions');
      if (!this.session.actorToken) throw new Error('Actor HMAC token required to submit updates');
      const action = {
        action_id: makeActionId(),
        actor_token: this.session.actorToken,
        type,
        payload,
        submitted_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z')
      };
      const enc = await encryptEnvelope(action, this.session.passphrase);
      if (this.session.mode === 'encrypted_gist') {
        if (!this.gistsVerified) await this.verifySecretGist(this.session.inboxGistId, true);
        if (!this.session.gistToken) throw new Error('Fail-closed: GitHub gist token required to post encrypted updates');
        const url = `${this.session.apiRoot}/gists/${encodeURIComponent(this.session.inboxGistId)}/comments`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.session.gistToken}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ body: JSON.stringify(enc) })
        });
        if (!res.ok) {
          if (res.status === 404 || res.status === 403) {
            throw new Error(`This token can't write to the inbox (HTTP ${res.status}). Check that it is a classic token with 'gist' permission and that the Inbox Gist ID is exact.`);
          }
          throw new Error(`Encrypted Gist inbox submit failed (${res.status})`);
        }
      } else if (this.session.mode === 'github_private') {
        if (!this.repoVerified) await this.verifyPrivateRepo();
        const path = `inbox/${action.action_id}.enc.json`;
        const url = `${this.session.apiRoot}/repos/${this.session.repo}/contents/${path}`;
        const content = bytesToB64(new TextEncoder().encode(JSON.stringify(enc, null, 2)));
        const res = await fetch(url, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${this.session.ghPat}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ message: `EP075 action ${action.action_id}`, content, branch: this.session.branch })
        });
        if (!res.ok) throw new Error(`Action upload failed (${res.status})`);
      } else {
        this.pendingOutbox.push({ action_id: action.action_id, envelope: enc });
      }
      return { action_id: action.action_id, envelope: enc };
    }
  }

  const exported = { EP075DistributedClient, encryptEnvelope, decryptEnvelope, makeActionId };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else global.EP075Sync = exported;
})(typeof window !== 'undefined' ? window : globalThis);
