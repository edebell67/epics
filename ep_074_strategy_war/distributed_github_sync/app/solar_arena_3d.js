/*
 * epics/ep_074_strategy_war/gemini_ep058_replay/solar_arena_3d.js — Persistent Three.js r128 3D Solar System Arena (ported from claude_solar_arena_prototype/index.html) shared 1:1 by Desktop & Mobile.
 *
 * VERSION HISTORY
 * v1.1.0 · 2026-12-23 22:47 · Added 60fps animated 2D Flat Radar renderer (_drawFlat2D) on hudCanvas so Flat mode has continuous orbital motion, live rotating radar sweep, 5m pot countdown arc, pulsing armed rings, sequential hit/swap/shield FX, +/- zoom, and click/tap-to-target (synced 1:1 on Desktop & Mobile).
 * v1.0.0 · 2026-12-22 · Initial version: Sun=Winner's Pot + 5m countdown ring, Ranks 1-10 Planets, Ranks 11-1000 InstancedMesh asteroid belts (Top 10/100/500), continuous orbital motion, armed coral glow, 3 shield arcs, slow elliptical hit-bump (~10s with coral trail), drag-to-orbit, +/- zoom, tap-to-target, sequential event queue (show(evt)), 3D/Flat toggle, WebGL fallback, and prefers-reduced-motion support.
 */

(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const BUMP = 10000;
  const MAX_ROCKS = 1000;
  const C = {
    deep: '#02181c',
    ink: '#f0f8f7',
    dim: '#7eb7b5',
    hit: '#ff6a5c',
    shield: '#7ff0dc',
    swap: '#ffd04a'
  };

  const f0 = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');

  function seededHash(n) {
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  class SolarArena3D {
    constructor({ containerEl, glCanvas, hudCanvas, flatSvg, btn3d, btnFlat, btnZoomIn, btnZoomOut, onSelectPlayer, onModeChange }) {
      this.containerEl = containerEl;
      this.glCanvas = glCanvas;
      this.hudCanvas = hudCanvas;
      this.flatSvg = flatSvg;
      this.btn3d = btn3d;
      this.btnFlat = btnFlat;
      this.btnZoomIn = btnZoomIn;
      this.btnZoomOut = btnZoomOut;
      this.onSelectPlayer = onSelectPlayer || null;
      this.onModeChange = onModeChange || null;

      this.still = Boolean(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
      this.webglReady = false;
      this.on = false;
      this.paused = false;
      this.moved = false;

      this.pot = 1000;
      this.minAttack = 50;
      this.phase = 0;
      this.aimedTargetId = null;
      this.filters = { hits: true, shields: true, swaps: true, armed: true };

      this.playersMap = new Map(); // playerId -> node state
      this.roster = [];            // ordered array of node states (up to 1000)
      this.fx = [];
      this.pendingEvents = [];
      this.seenEventIds = new Set();
      this.lastPlayAt = 0;

      this.yaw = 0.5;
      this.tilt = null;
      this.zoom = 1;
      this.drag = null;
      this.W = 0;
      this.H = 0;
      this.was = performance.now();

      this._initThree();
      this._bindControls();

      let savedView = '3d';
      try { savedView = localStorage.getItem('sw_arena_view_v1') || '3d'; } catch {}
      this.setMode(savedView !== 'flat' && this.webglReady);

      const loop = (now) => {
        this._frame(now);
        this._raf = requestAnimationFrame(loop);
      };
      this._raf = requestAnimationFrame(loop);
    }

    _initThree() {
      const T = global.THREE;
      if (!T || !this.glCanvas) return;
      let rn;
      try {
        rn = new T.WebGLRenderer({ canvas: this.glCanvas, antialias: true, alpha: false });
      } catch {
        this.webglReady = false;
        return;
      }
      this.webglReady = true;
      rn.setClearColor('#02181c');
      const sc = new T.Scene();
      const cam = new T.PerspectiveCamera(35, 1, 0.1, 400);
      sc.add(new T.AmbientLight('#bfe6e4', 0.55));
      sc.add(new T.PointLight('#fff0c4', 1.05));
      const fillL = new T.DirectionalLight('#d8f4ff', 0.5);
      sc.add(fillL);

      const lam = (c, o) => new T.MeshLambertMaterial({ color: c, ...o });
      const bas = (c, o) => new T.MeshBasicMaterial({ color: c, ...o });
      const add = (g, m) => { const q = new T.Mesh(g, m); sc.add(q); return q; };
      const paint = (w, h, fn) => {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        fn(c.getContext('2d'), w, h);
        return new T.CanvasTexture(c);
      };
      const glowT = paint(128, 128, (g) => {
        const k = g.createRadialGradient(64, 64, 4, 64, 64, 64);
        k.addColorStop(0, 'rgba(255,255,255,1)');
        k.addColorStop(0.3, 'rgba(255,255,255,.42)');
        k.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = k;
        g.fillRect(0, 0, 128, 128);
      });
      const glow = (c, s, o) => {
        const q = new T.Sprite(new T.SpriteMaterial({
          map: glowT, color: c, transparent: true, opacity: o,
          blending: T.AdditiveBlending, depthWrite: false
        }));
        q.scale.set(s, s, 1);
        sc.add(q);
        return q;
      };

      const EDGE = [8.45, 10.6, 13.15];
      const RM = 15.7;
      const circle = (q, c, o) => {
        const v = [];
        for (let i = 0; i < 160; i++) v.push(new T.Vector3(Math.cos((i / 160) * TAU) * q, 0, Math.sin((i / 160) * TAU) * q));
        const l = new T.LineLoop(new T.BufferGeometry().setFromPoints(v), new T.LineBasicMaterial({ color: c, transparent: true, opacity: o }));
        sc.add(l);
        return l;
      };
      const orbits = Array.from({ length: 10 }, (_, k) => circle(1, '#7ff0dc', 0.42 - k * 0.02));
      EDGE.forEach((q) => {
        const m = add(new T.TorusGeometry(q, 0.025, 5, 150), bas('#8fd6cd', { transparent: true, opacity: 0.75 }));
        m.rotation.x = Math.PI / 2;
      });
      [[EDGE[2], RM, '#0a3a40'], [EDGE[1], EDGE[2], '#0d4a50'], [EDGE[0], EDGE[1], '#125e63']].forEach(([i, o, c]) => {
        const m = add(new T.RingGeometry(i, o, 120), bas(c, { side: T.DoubleSide, transparent: true, opacity: 0.42, depthWrite: false }));
        m.rotation.x = -Math.PI / 2;
        m.position.y = -0.35;
      });

      // Starfield
      {
        const v = [];
        for (let i = 0; i < 900; i++) {
          const a = seededHash(i * 3 + 1) * TAU;
          const z = seededHash(i * 3 + 2) * 2 - 1;
          const q = Math.sqrt(1 - z * z) * 150;
          v.push(Math.cos(a) * q, z * 150, Math.sin(a) * q);
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
        sc.add(new T.Points(g, new T.PointsMaterial({ color: '#cfeeea', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.65 })));
      }

      // Sun (Winner's Pot) + countdown ring
      const sunCols = ['#ffdf6b', '#ffb000', '#fff0a8', '#f59a00'];
      const sunT = paint(512, 256, (g, w, h) => {
        g.fillStyle = '#ffc629';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 420; i++) {
          g.fillStyle = sunCols[i % sunCols.length];
          g.globalAlpha = 0.22;
          const x = seededHash(i * 5 + 1) * w;
          const y = seededHash(i * 5 + 2) * h;
          const q = 5 + seededHash(i * 5 + 3) * 24;
          for (const d of [-w, 0, w]) {
            g.beginPath();
            g.ellipse(x + d, y, q * 1.5, q * 0.6, seededHash(i * 5 + 4) * 0.6, 0, TAU);
            g.fill();
          }
        }
      });
      const sun = add(new T.SphereGeometry(1, 36, 24), bas('#fff', { map: sunT }));
      const halo = glow('#ffb020', 9, 0.8);
      const halo2 = glow('#ffd97a', 4.6, 0.7);
      const rg = new T.RingGeometry(2.28, 2.42, 90, 1, 0, TAU);
      const ring = add(rg, bas('#ffd04a', { side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.rotation.z = Math.PI / 2;

      // Planet skins
      const SK = [
        ['#d9b98a', '#b98d58', '#f0dcb8'], ['#5a8fd0', '#3767a8', '#a9cdf0'],
        ['#a48bd6', '#7b61b3', '#cdbdf0'], ['#c2c9c6', '#8f9a97', '#e7ecea'],
        ['#cfa44e', '#9c7424', '#eccf8e'], ['#4fa7a0', '#2b7a76', '#9bd9d2'],
        ['#7fa1b5', '#547488', '#bcd3e0'], ['#b8a2c9', '#8b739e', '#dccde8']
      ];
      const skins = SK.map((c, n) => paint(256, 128, (g, w, h) => {
        g.fillStyle = c[0];
        g.fillRect(0, 0, w, h);
        if (n % 2 === 0) {
          for (let y = 0; y < h; y += 8) {
            g.fillStyle = c[(y + n) % c.length];
            g.globalAlpha = 0.6;
            g.fillRect(0, y, w, 4 + (y % 6));
          }
        } else {
          for (let i = 0; i < 60; i++) {
            g.fillStyle = c[i % c.length];
            g.globalAlpha = 0.5;
            const x = seededHash(i * 7 + n) * w;
            const y = seededHash(i * 7 + n + 3) * h;
            const q = 5 + seededHash(i * 7 + n + 5) * 16;
            for (const d of [-w, 0, w]) {
              g.beginPath();
              g.ellipse(x + d, y, q * 1.4, q * 0.7, 0, 0, TAU);
              g.fill();
            }
          }
        }
      }));
      const youT = paint(8, 8, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 8, 8); });

      const inst = (g, m, n) => {
        const q = new T.InstancedMesh(g, m, n);
        q.frustumCulled = false;
        q.setColorAt(0, new T.Color('#fff'));
        sc.add(q);
        return q;
      };
      const rocks = inst(new T.IcosahedronGeometry(1, 0), lam('#fff', { flatShading: true }), MAX_ROCKS);
      const ball = inst(new T.SphereGeometry(1, 8, 6), bas('#fff'), 2600);
      const cube = inst(new T.BoxGeometry(1, 1, 1), lam('#fff', { emissive: '#7a5c00' }), 160);
      const gem = inst(new T.OctahedronGeometry(1), lam('#fff', { emissive: '#2a8a7a' }), 120);
      const rim = inst(new T.TorusGeometry(1, 0.07, 5, 28).rotateX(Math.PI / 2), bas('#fff'), MAX_ROCKS + 80);

      const slotGeos = Array.from({ length: 3 }, (_, k) => {
        const g = new T.TorusGeometry(1.5, 0.12, 6, 18, TAU / 3 - 0.32);
        g.rotateZ(Math.PI / 2 + k * (TAU / 3) + 0.16);
        return g;
      });
      const globe = new T.SphereGeometry(1, 24, 18);
      const planets = Array.from({ length: 18 }, () => {
        const m = add(globe, lam('#fff', { map: youT }));
        const s = new T.Group();
        const hot = glow(C.hit, 3, 0);
        slotGeos.forEach((q) => s.add(new T.Mesh(q, bas(C.shield, { transparent: true }))));
        sc.add(s);
        return { m, s, hot };
      });
      const aim = add(new T.TorusGeometry(1.95, 0.09, 6, 4, TAU), bas(C.hit));
      const mark = add(new T.ConeGeometry(0.26, 0.6, 4), bas('#fff'));
      mark.rotation.x = Math.PI;

      this.three = {
        T, rn, sc, cam, fillL, orbits, EDGE, RM,
        sun, halo, halo2, rg, skins, youT,
        rocks, ball, cube, gem, rim, planets, aim, mark,
        M: new T.Matrix4(), Q: new T.Quaternion(), Q0: new T.Quaternion(),
        S3: new T.Vector3(), A: new T.Vector3(),
        UP: new T.Vector3(0.3, 0.9, 0.2).normalize(),
        c1: new T.Color()
      };
    }

    _bindControls() {
      if (this.btn3d) this.btn3d.addEventListener('click', () => this.setMode(true));
      if (this.btnFlat) this.btnFlat.addEventListener('click', () => this.setMode(false));
      if (this.btnZoomIn) this.btnZoomIn.addEventListener('click', () => { this.zoom = Math.max(0.8, Math.min(3.2, this.zoom * 1.25)); });
      if (this.btnZoomOut) this.btnZoomOut.addEventListener('click', () => { this.zoom = Math.max(0.8, Math.min(3.2, this.zoom * 0.8)); });

      const ar = this.hudCanvas;
      if (!ar) return;
      ar.addEventListener('pointerdown', (e) => {
        this.moved = false;
        if (this.on) this.drag = [e.clientX, e.clientY, this.yaw, this.tilt ?? (this.W > 620 ? 0.62 : 0.86)];
      });
      ar.addEventListener('pointermove', (e) => {
        if (!this.drag) return;
        const dx = e.clientX - this.drag[0];
        const dy = e.clientY - this.drag[1];
        if (!this.moved && Math.hypot(dx, dy) < 7) return;
        if (!this.moved) {
          this.moved = true;
          try { ar.setPointerCapture(e.pointerId); } catch {}
          ar.style.cursor = 'grabbing';
        }
        this.yaw = this.drag[2] - dx * 0.007;
        if (e.pointerType === 'mouse') this.tilt = Math.max(0.12, Math.min(1.5, this.drag[3] + dy * 0.005));
      });
      const endDrag = () => { this.drag = null; ar.style.cursor = 'grab'; };
      ar.addEventListener('pointerup', endDrag);
      ar.addEventListener('pointercancel', endDrag);

      ar.addEventListener('click', (e) => {
        if (!this.on || this.moved) return;
        const rect = ar.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        let best = null;
        let bestDist = 34;
        for (const p of this.roster) {
          if (p.id === (this.activePlayerId ?? 0)) continue;
          const d = Math.hypot((p.x || -999) - x, (p.y || -999) - y) - (p.rank <= 10 ? 12 : 0);
          if (d < bestDist) { bestDist = d; best = p; }
        }
        if (best && this.onSelectPlayer) this.onSelectPlayer(best.id);
      });
    }

    setMode(use3D) {
      this.on = Boolean(use3D && this.webglReady);
      this.flatCanvasActive = !this.on && Boolean(this.hudCanvas);
      if (this.glCanvas) this.glCanvas.hidden = !this.on;
      if (this.hudCanvas) this.hudCanvas.hidden = !(this.on || this.flatCanvasActive);
      if (this.flatSvg) {
        if (this.on || this.flatCanvasActive) this.flatSvg.setAttribute('hidden', '');
        else this.flatSvg.removeAttribute('hidden');
      }
      if (this.btn3d) { this.btn3d.classList.toggle('active', this.on); this.btn3d.disabled = !this.webglReady; }
      if (this.btnFlat) this.btnFlat.classList.toggle('active', !this.on);
      if (this.btnZoomIn) this.btnZoomIn.hidden = !(this.on || this.flatCanvasActive);
      if (this.btnZoomOut) this.btnZoomOut.hidden = !(this.on || this.flatCanvasActive);
      try { localStorage.setItem('sw_arena_view_v1', this.on ? '3d' : 'flat'); } catch {}
      if (this.onModeChange) this.onModeChange(this.on);
    }

    setFilters(filters) {
      if (filters) this.filters = { ...this.filters, ...filters };
    }

    updateState(engine, aimedTargetId = null, filters = null) {
      if (!engine) return;
      this.activePlayerId = Number(engine.activePlayerId ?? 0);
      const me = this.activePlayerId;
      this.pot = Number(engine.pot || 1000);
      this.minAttack = Number((engine.config && engine.config.minAttack) || 50);
      this.aimedTargetId = aimedTargetId;
      if (filters) this.filters = { ...this.filters, ...filters };

      const rawRoster = engine.getArenaRoster ? engine.getArenaRoster(MAX_ROCKS) : [];
      const nextRoster = [];
      for (let i = 0; i < rawRoster.length && i < MAX_ROCKS; i++) {
        const [id, rank, score, sh, arm, name, shRemRaw] = rawRoster[i];
        const shRem = Array.isArray(shRemRaw) ? shRemRaw : (engine.playerHoldings && engine.shieldRemainingMin ? engine.playerHoldings(id).filter((h) => h && h.spent).slice(0, 3).map((h) => engine.shieldRemainingMin(h)) : []);
        let node = this.playersMap.get(id);
        if (!node) {
          node = {
            id, rank, score, sh, arm, name, shRem,
            a: seededHash(id + 11) * TAU,
            rd: null, th: null, wx: 0, wy: 0, wz: 0, x: 0, y: 0,
            sz: 0, spin: 0, hitT: null, ec: 0, path: [], planet: rank <= 10 || id === me
          };
          this.playersMap.set(id, node);
        } else {
          node.rank = rank;
          node.score = score;
          node.sh = sh;
          node.arm = arm;
          node.name = name;
          node.shRem = shRem;
        }
        nextRoster.push(node);
      }
      nextRoster.sort((a, b) => a.rank - b.rank || a.id - b.id);
      this.roster = nextRoster;

      // Enqueue server live events deduplicated by monotonic id
      if (engine.serverLiveSync && Array.isArray(engine.serverEvents) && engine.serverEvents.length) {
        this.enqueueEvents(engine.serverEvents);
      }
    }

    enqueueEvents(events) {
      if (!Array.isArray(events)) return;
      for (const evt of events) {
        if (!evt) continue;
        if (evt.id !== undefined && evt.id !== null) {
          if (this.seenEventIds.has(evt.id)) continue;
          this.seenEventIds.add(evt.id);
          if (this.seenEventIds.size > 400) {
            const first = this.seenEventIds.values().next().value;
            this.seenEventIds.delete(first);
          }
        }
        this.pendingEvents.push(evt);
        if (this.pendingEvents.length > 18) this.pendingEvents.shift();
      }
    }

    /**
     * Compatible with Claude's StrategyWars.show(evt) contract (draws only; server owns scores).
     */
    show(evt) {
      if (!evt) return false;
      const fromId = evt.attackerId ?? evt.sellerId ?? evt.fromId;
      const toId = evt.targetId ?? evt.buyerId ?? evt.toId;
      const a = this.playersMap.get(fromId);
      const b = this.playersMap.get(toId);
      if (!a || !b) return false;
      const type = evt.type === 'sale' ? 'shield' : evt.type;
      const v = type === 'attack' ? -Math.abs(Number(evt.damage || 50)) : Math.abs(Number(evt.price || 0));
      const now = performance.now();
      const me = this.activePlayerId ?? 0;
      const big = (type === 'attack' && (b.rank <= 10 || -v >= 300)) || a.id === me || b.id === me;
      this.fx.push({
        type, from: a, to: b, v, t: now, big,
        dur: this.still ? 1 : (type === 'attack' ? 1000 : 1300),
        done: false
      });
      return true;
    }

    _bump(p, dmg, now) {
      const left = p.hitT != null ? p.ec * Math.exp(-(now - p.hitT) / 3800) : 0;
      p.ec = Math.min(2.6, left * 0.5 + 0.7 + dmg / 190);
      p.hitT = now;
      p.path = [];
      p.planet = p.rank <= 10 || p.id === (this.activePlayerId ?? 0) || (p.planet && left > 0);
    }

    _frame(now) {
      if (!this.on && !this.flatCanvasActive) return;

      // Play queued events one-by-one (~380ms spacing) instead of all at once
      if (this.pendingEvents.length && now - this.lastPlayAt >= 380) {
        const nextEvt = this.pendingEvents.shift();
        this.show(nextEvt);
        this.lastPlayAt = now;
      }

      // Advance countdown phase smoothly (5-min real cycle in Live Mode)
      this.phase = ((now / 1000) % 300) / 300;

      // Trigger elliptical hit-bump on impact (not on launch)
      for (const f of this.fx) {
        if (!f.done && now - f.t >= f.dur) {
          f.done = true;
          if (f.type === 'attack' && !this.still) this._bump(f.to, -f.v, now);
        }
      }
      this.fx = this.fx.filter((f) => now - f.t < f.dur + 1300);

      if (this.on && this.webglReady && this.three && this.roster.length) {
        this._draw3D(now);
      } else if (this.flatCanvasActive) {
        this._drawFlat2D(now);
      }
    }

    _drawFlat2D(now) {
      const ar = this.hudCanvas;
      if (!ar) return;
      const w = ar.clientWidth || 360;
      const h = ar.clientHeight || 300;
      if (w < 10 || h < 10) return;

      const dt = Math.min(0.1, (now - this.was) / 1000);
      this.was = now;
      const wide = w > 620;
      const dpr = Math.min(global.devicePixelRatio || 1, wide ? 2 : 1.75);
      if (ar.width !== (w * dpr | 0) || ar.height !== (h * dpr | 0)) {
        ar.width = w * dpr | 0;
        ar.height = h * dpr | 0;
      }
      const g = ar.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Deep radar backdrop
      const bg = g.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
      bg.addColorStop(0, '#0c272c');
      bg.addColorStop(0.65, '#07171c');
      bg.addColorStop(1, '#040d13');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = Math.min(w, h) * 0.45 * Math.max(0.75, Math.min(2.2, this.zoom * 0.85));
      const sunR = Math.max(22, Math.min(34, maxR * 0.19));

      // 2. Concentric orbital rings + radar crosshair + live rotating radar sweep
      const ringFracs = [
        { frac: 0.36, lbl: 'Top 10' },
        { frac: 0.64, lbl: 'Top 100' },
        { frac: 0.88, lbl: 'Top 500' },
        { frac: 1.0, lbl: '' }
      ];
      g.save();
      g.strokeStyle = 'rgba(78, 224, 255, 0.14)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(cx - maxR, cy); g.lineTo(cx + maxR, cy);
      g.moveTo(cx, cy - maxR); g.lineTo(cx, cy + maxR);
      g.stroke();

      for (const r of ringFracs) {
        const rad = maxR * r.frac;
        g.beginPath();
        g.arc(cx, cy, rad, 0, TAU);
        g.strokeStyle = r.frac === 0.36 ? 'rgba(206, 255, 73, 0.24)' : 'rgba(78, 224, 255, 0.16)';
        g.stroke();
        if (r.lbl) {
          g.fillStyle = 'rgba(155, 212, 220, 0.65)';
          g.font = '600 9px system-ui, sans-serif';
          g.textAlign = 'center';
          g.fillText(r.lbl, cx, cy + rad - 3);
        }
      }

      // Live rotating radar sweep sector
      if (!this.still) {
        const sweepA = (now * 0.00065) % TAU;
        for (let s = 0; s < 10; s++) {
          const a0 = sweepA - s * 0.045;
          const a1 = sweepA - (s + 1) * 0.045;
          g.beginPath();
          g.moveTo(cx, cy);
          g.arc(cx, cy, maxR, a1, a0);
          g.closePath();
          g.fillStyle = `rgba(78, 224, 255, ${(0.11 * (1 - s / 10)).toFixed(3)})`;
          g.fill();
        }
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(sweepA) * maxR, cy + Math.sin(sweepA) * maxR);
        g.strokeStyle = 'rgba(78, 224, 255, 0.48)';
        g.lineWidth = 1.4;
        g.stroke();
      }
      g.restore();

      // 3. Advance orbital positions & draw outer player field + Top 10 / You planets
      const total = Math.max(10, this.roster.length);
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
      const planets = [];
      for (let i = 0; i < this.roster.length; i++) {
        const p = this.roster[i];
        const isTop = p.rank <= 10 || p.id === (this.activePlayerId ?? 0);
        let frac;
        if (p.rank <= 10) {
          frac = 0.24 + ((p.rank - 1) / 9) * 0.16;
        } else if (p.rank <= 100) {
          frac = 0.42 + ((p.rank - 10) / 90) * 0.22;
        } else if (p.rank <= 500) {
          frac = 0.66 + ((p.rank - 100) / 400) * 0.22;
        } else {
          frac = 0.89 + (Math.min(p.rank, total) - 500) / Math.max(1, total - 500) * 0.11;
        }
        // Subtle outward bump if recently hit
        let bumpFrac = 0;
        if (p.hitT !== null) {
          const age = (now - p.hitT) / BUMP;
          if (age < 1) bumpFrac = Math.sin(age * Math.PI) * 0.12;
          else p.hitT = null;
        }
        const speed = (isTop ? 0.16 : 0.07) / (0.45 + frac);
        if (!this.still && !this.paused) p.a = (p.a + speed * dt) % TAU;
        const rad = Math.min(maxR * 1.04, maxR * (frac + bumpFrac));
        p.x = cx + Math.cos(p.a) * rad;
        p.y = cy + Math.sin(p.a) * rad;

        if (isTop) {
          planets.push(p);
        } else {
          const armed = p.arm <= -this.minAttack && this.filters.armed;
          g.beginPath();
          g.arc(p.x, p.y, armed ? 2.4 : 1.7, 0, TAU);
          g.fillStyle = armed ? 'rgba(255, 104, 104, 0.88)' : 'rgba(130, 210, 216, 0.48)';
          g.fill();
        }
      }

      // 4. Active FX beams & impact ripples (hits, shield sales, swaps)
      for (const f of this.fx) {
        const elapsed = now - f.t;
        const prog = Math.min(1, Math.max(0, elapsed / Math.max(1, f.dur)));
        const fade = elapsed > f.dur ? Math.max(0, 1 - (elapsed - f.dur) / 1300) : 1;
        const src = f.from != null ? this.playersMap.get(f.from) : null;
        const dst = f.to != null ? this.playersMap.get(f.to) : null;

        if (f.type === 'attack' && this.filters.hits && src && dst) {
          const bx = src.x + (dst.x - src.x) * prog;
          const by = src.y + (dst.y - src.y) * prog;
          g.save();
          g.strokeStyle = `rgba(255, 92, 108, ${(0.85 * fade).toFixed(3)})`;
          g.lineWidth = 2.2;
          g.beginPath();
          g.moveTo(src.x, src.y);
          g.lineTo(bx, by);
          g.stroke();
          if (prog >= 1) {
            const ringR = 8 + (1 - fade) * 26;
            g.beginPath();
            g.arc(dst.x, dst.y, ringR, 0, TAU);
            g.strokeStyle = `rgba(255, 92, 108, ${(0.9 * fade).toFixed(3)})`;
            g.lineWidth = 2;
            g.stroke();
            g.fillStyle = `rgba(255, 130, 130, ${fade.toFixed(3)})`;
            g.font = '800 11px system-ui, sans-serif';
            g.textAlign = 'center';
            g.fillText(`−${Math.round(Math.abs(f.v || 0))}`, dst.x, dst.y - 12 - (1 - fade) * 14);
          }
          g.restore();
        } else if (f.type === 'sell' && this.filters.shields && src) {
          const ringR = 6 + prog * 22;
          g.save();
          g.beginPath();
          g.arc(src.x, src.y, ringR, 0, TAU);
          g.strokeStyle = `rgba(78, 224, 255, ${(0.85 * fade).toFixed(3)})`;
          g.lineWidth = 2;
          g.stroke();
          g.restore();
        } else if (f.type === 'swap' && this.filters.swaps && src && dst) {
          g.save();
          g.strokeStyle = `rgba(245, 197, 66, ${(0.8 * fade).toFixed(3)})`;
          g.lineWidth = 1.8;
          g.setLineDash([4, 3]);
          g.beginPath();
          g.moveTo(src.x, src.y);
          g.lineTo(dst.x, dst.y);
          g.stroke();
          g.restore();
        }
      }

      // 5. Winner's Pot glowing Sun + 5-min countdown arc
      const sunGlow = g.createRadialGradient(cx, cy, sunR * 0.2, cx, cy, sunR * 1.9);
      sunGlow.addColorStop(0, 'rgba(255, 226, 120, 0.96)');
      sunGlow.addColorStop(0.55, 'rgba(245, 170, 50, 0.55)');
      sunGlow.addColorStop(1, 'rgba(245, 170, 50, 0)');
      g.fillStyle = sunGlow;
      g.beginPath();
      g.arc(cx, cy, sunR * 1.9, 0, TAU);
      g.fill();

      g.beginPath();
      g.arc(cx, cy, sunR, 0, TAU);
      g.fillStyle = '#f8c146';
      g.fill();

      // 5-minute countdown ring
      g.beginPath();
      g.arc(cx, cy, sunR + 5, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - this.phase));
      g.strokeStyle = '#ceff49';
      g.lineWidth = 2.4;
      g.stroke();

      g.fillStyle = '#071219';
      g.font = '800 11px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(Math.round(this.pot).toLocaleString('en-US'), cx, cy + 1);
      g.font = '700 7.5px system-ui, sans-serif';
      g.fillText('POT', cx, cy + 11);

      // 6. Top 10 Planets + You (shield arcs, armed pulse, aim crosshair, labels)
      const PLANET_COLORS = ['#ceff49', '#4ee0ff', '#a58bff', '#35e296', '#ffb84d', '#ff7eb6', '#5cb8ff', '#ffd65c', '#7df9c2', '#f472b6'];
      for (const p of planets) {
        const isYou = p.id === (this.activePlayerId ?? 0);
        const isAimed = this.aimedTargetId !== null && p.id === this.aimedTargetId;
        const armed = p.arm <= -this.minAttack && this.filters.armed;
        const r = isYou ? 9.5 : (p.rank === 1 ? 10 : 7.5);

        if (armed) {
          g.beginPath();
          g.arc(p.x, p.y, r + 4 + pulse * 4, 0, TAU);
          g.strokeStyle = `rgba(255, 92, 108, ${(0.4 + 0.45 * pulse).toFixed(3)})`;
          g.lineWidth = 1.6;
          g.stroke();
        }
        if (isAimed) {
          g.save();
          g.setLineDash([3, 3]);
          g.beginPath();
          g.arc(p.x, p.y, r + 7, 0, TAU);
          g.strokeStyle = '#4ee0ff';
          g.lineWidth = 2;
          g.stroke();
          g.restore();
        }

        // 3 aqua shield arcs (fades more transparent when <= 30 min from expiry)
        const sh = Math.max(0, Math.min(3, p.sh || 0));
        for (let s = 0; s < 3; s++) {
          const a0 = -Math.PI / 2 + s * (TAU / 3) + 0.16;
          const a1 = a0 + (TAU / 3) - 0.32;
          g.beginPath();
          g.arc(p.x, p.y, r + 3, a0, a1);
          if (s < sh) {
            const rem = (p.shRem && p.shRem[s] !== undefined && p.shRem[s] !== null) ? Number(p.shRem[s]) : null;
            const alpha = (rem !== null && rem <= 30) ? Math.max(0.22, Math.min(0.55, 0.22 + 0.33 * (Math.max(0, rem) / 30))) : 1;
            g.strokeStyle = `rgba(53, 226, 150, ${alpha.toFixed(2)})`;
          } else {
            g.strokeStyle = 'rgba(255, 255, 255, 0.15)';
          }
          g.lineWidth = 2;
          g.stroke();
        }

        g.beginPath();
        g.arc(p.x, p.y, r, 0, TAU);
        g.fillStyle = isYou ? '#ceff49' : PLANET_COLORS[(p.rank - 1) % PLANET_COLORS.length];
        g.fill();
        g.strokeStyle = '#07131a';
        g.lineWidth = 1.4;
        g.stroke();

        g.fillStyle = '#07131a';
        g.font = '800 8.5px system-ui, sans-serif';
        g.textAlign = 'center';
        g.fillText(String(p.rank), p.x, p.y + 3);

        g.fillStyle = isYou ? '#ceff49' : '#e6f5f5';
        g.font = isYou ? '800 10px system-ui, sans-serif' : '600 9.5px system-ui, sans-serif';
        const dispName = (isYou && p.id !== 0) ? `${p.name} (You)` : p.name;
        g.fillText(`${dispName} ${Math.round(p.score).toLocaleString('en-US')}`, p.x, p.y - r - 6);
      }
    }

    _draw3D(now) {
      const {
        T, rn, sc, cam, fillL, orbits, EDGE, RM,
        sun, halo, halo2, rg, skins, youT,
        rocks, ball, cube, gem, rim, planets, aim, mark,
        M, Q, Q0, S3, A, UP, c1
      } = this.three;

      const ar = this.hudCanvas;
      const w = ar.clientWidth || 360;
      const h = ar.clientHeight || 300;
      if (w < 10 || h < 10) return;

      const dt = Math.min(0.1, (now - this.was) / 1000);
      this.was = now;
      const wide = w > 620;
      const dpr = Math.min(global.devicePixelRatio || 1, wide ? 2 : 1.75);
      if (ar.width !== (w * dpr | 0) || ar.height !== (h * dpr | 0)) {
        ar.width = w * dpr | 0;
        ar.height = h * dpr | 0;
      }
      const g = ar.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);

      const asp = w / h;
      const tn = Math.tan((35 * Math.PI) / 360);
      if (this.W !== w || this.H !== h) {
        this.W = w;
        this.H = h;
        rn.setPixelRatio(dpr);
        rn.setSize(w, h, false);
        cam.aspect = asp;
        cam.updateProjectionMatrix();
      }

      const tl = this.tilt ?? (wide ? 0.62 : 0.86);
      const dist = Math.max((RM + 0.5) / (tn * asp), (wide ? 12 : 12.4) / tn) / this.zoom;
      const cy = wide ? -2.4 * Math.max(0, 1.8 - this.zoom) / 0.8 : 0;
      cam.position.set(Math.sin(this.yaw) * Math.cos(tl) * dist, cy + Math.sin(tl) * dist, Math.cos(this.yaw) * Math.cos(tl) * dist);
      cam.lookAt(0, cy, 0);
      cam.updateMatrixWorld();
      fillL.position.copy(cam.position);

      const order = this.roster;
      const leaderScore = order[0] ? order[0].score : 1000;
      const rank10Score = order[Math.min(9, order.length - 1)] ? order[Math.min(9, order.length - 1)].score : leaderScore - 1;
      const inner = (p) => 3 + 0.27 * (p.rank - 1) + 2.5 * (leaderScore - p.score) / Math.max(1, leaderScore - rank10Score);
      const rr = (k) => k <= 100 ? 8.9 + 1.25 * Math.sqrt(Math.max(0, k - 10) / 90)
        : k <= 500 ? 11 + 1.75 * Math.sqrt(Math.max(0, k - 100) / 400)
          : 13.5 + 2 * Math.sqrt(Math.max(0, k - 500) / 500);

      const put = (m, i, x, y, z, s, col, sy = s, q = Q0) => {
        M.compose(A.set(x, y, z), q, S3.set(s, sy, s));
        m.setMatrixAt(i, M);
        m.setColorAt(i, c1.set(col));
      };
      const scr = (x, y, z) => {
        A.set(x, y, z).project(cam);
        return { x: (A.x + 1) * w / 2, y: (1 - A.y) * h / 2 };
      };
      const arc = (a, b, u, k) => {
        const d = Math.hypot(b.wx - a.wx, b.wz - a.wz);
        return [a.wx + (b.wx - a.wx) * u, a.wy + (b.wy - a.wy) * u + 4 * u * (1 - u) * (0.9 + d * k), a.wz + (b.wz - a.wz) * u];
      };

      const topNames = wide ? 8 : 4;
      const hitAge = (p) => p.hitT == null ? 1e9 : now - p.hitT;
      const youNode = this.playersMap.get(0) || order[0];
      const targetNode = this.aimedTargetId != null ? this.playersMap.get(this.aimedTargetId) : null;

      const lab = order.slice(0, Math.min(10, order.length));
      for (const p of order) {
        if (p.planet && hitAge(p) < BUMP && !lab.includes(p) && lab.length < 16) lab.push(p);
      }
      if (youNode && !lab.includes(youNode)) lab.push(youNode);
      if (targetNode && !lab.includes(targetNode)) lab.push(targetNode);
      const isLab = new Set(lab);
      const run = this.still || this.paused ? 0 : dt;

      let nr = 0, nb = 0, nc = 0, ng = 0;
      const N = order.length;
      for (let i = 0; i < N; i++) {
        const p = order[i];
        const q = p.rank <= 10 ? inner(p) : rr(p.rank);
        const ha = hitAge(p);
        const hs = ha / 1000;
        const off = ha < BUMP ? p.ec * Math.exp(-hs / 3.8) * (1 - (hs * hs * hs) / 1000) : 0;
        const ease = ha < BUMP ? 0.12 + 2.7 * Math.pow(ha / BUMP, 3) : 2.8;

        p.rd = this.still || p.rd == null ? q : p.rd + (q - p.rd) * (1 - Math.exp(-dt * ease));
        const d = Math.max(2.7, p.rd + off * Math.sin(hs * 1.15));
        p.th = (p.th ?? p.a) + run * 0.2 * Math.pow(3 / d, 1.5) * (ha < BUMP ? 1 + 4.5 * Math.pow(1 - ha / BUMP, 2) : 1);
        p.wx = Math.cos(p.th) * d;
        p.wz = Math.sin(p.th) * d;
        const L = isLab.has(p);
        p.wy = (p.wy || 0) + ((d > 8.5 && !L ? Math.sin(i * 12.9) * 0.3 : 0) + off * 0.42 * Math.sin(hs * 0.9) - (p.wy || 0)) * 0.08;

        if (ha < BUMP && L && p.path && !this.paused) {
          const lastPt = p.path[p.path.length - 1];
          if (!lastPt || now - lastPt[3] > 70) p.path.push([p.wx, p.wy, p.wz, now]);
          if (p.path.length > 130) p.path.shift();
        }

        const armed = this.filters.armed && p.arm <= -this.minAttack;
        const k = armed ? Math.min(1, -p.arm / 350) : 0;
        const s = L ? 0.0001 : (armed ? 0.13 + k * 0.12 + (this.still ? 0 : Math.sin(now / 450 + i) * 0.018) : (p.rank <= 100 ? 0.17 : 0.115));
        Q.setFromAxisAngle(UP, i + now / (this.still ? 1e9 : 2600 + (i % 7) * 500));
        put(rocks, i, p.wx, p.wy, p.wz, s, armed ? C.hit : (i % 3 ? '#7fb5af' : '#a59c86'), s * (0.75 + (i % 5) * 0.1), Q);
        if (!L && p.sh >= 3 && p.rank <= 500 && nr < MAX_ROCKS + 70) {
          put(rim, nr++, p.wx, p.wy, p.wz, 0.27, C.shield);
        }
        const o = scr(p.wx, p.wy, p.wz);
        p.x = o.x;
        p.y = o.y;
      }

      for (let k = 0; k < 10; k++) {
        const pk = order[k];
        orbits[k].visible = Boolean(pk);
        if (pk) orbits[k].scale.setScalar(pk.rd || 3);
      }

      const me = this.activePlayerId ?? 0;
      const size = (p) => (p.rank <= 10 ? 0.5 - 0.017 * p.rank : 0.36) * (wide ? 1 : 1.3) * (p.id === me ? 1.1 : 1);
      planets.forEach((o, i) => {
        const p = lab[i];
        o.m.visible = o.s.visible = o.hot.visible = Boolean(p);
        if (!p) return;
        p.sz = this.still || !p.sz ? size(p) : p.sz + (size(p) - p.sz) * (1 - Math.exp(-dt * 0.7));
        const z = p.sz;
        const ha = hitAge(p);
        const tum = ha < BUMP && !this.still ? Math.pow(1 - ha / BUMP, 2) * p.ec : 0;
        p.spin = (p.spin || 0) + dt * tum * 3.2;
        const armed = this.filters.armed && p.arm <= -this.minAttack;
        const tx = p.id === me ? youT : skins[p.id % skins.length];
        if (o.m.material.map !== tx) { o.m.material.map = tx; o.m.material.needsUpdate = true; }
        o.m.material.color.set('#fff');
        o.m.position.set(p.wx, p.wy, p.wz);
        o.m.scale.setScalar(z);
        o.m.rotation.set(0.25 + p.spin, this.still ? 0 : now / 2600 + p.id, p.spin * 0.6);
        o.s.position.copy(o.m.position);
        o.s.quaternion.copy(cam.quaternion);
        o.s.scale.setScalar(z);
        o.hot.position.copy(o.m.position);
        o.hot.material.opacity = armed ? 0.55 + (this.still ? 0 : Math.sin(now / 400 + i) * 0.15) : 0;
        o.hot.scale.setScalar(z * (5 + Math.min(1, -p.arm / 350) * 3));
        o.s.children.forEach((m, k) => {
          const on = k < p.sh;
          const rem = (on && p.shRem && p.shRem[k] !== undefined && p.shRem[k] !== null) ? Number(p.shRem[k]) : null;
          const activeOpacity = (rem !== null && rem <= 30) ? Math.max(0.22, Math.min(0.55, 0.22 + 0.33 * (Math.max(0, rem) / 30))) : 1;
          m.material.color.set(on ? C.shield : '#3f7f7f');
          m.material.opacity = on ? activeOpacity : 0.45;
        });
      });

      if (youNode) {
        const mz = size(youNode);
        mark.position.set(youNode.wx, youNode.wy + mz * 2.6 + (this.still ? 0 : Math.sin(now / 300) * 0.08), youNode.wz);
        mark.visible = true;
      } else {
        mark.visible = false;
      }

      aim.visible = Boolean(targetNode);
      if (targetNode) {
        aim.position.set(targetNode.wx, targetNode.wy, targetNode.wz);
        aim.quaternion.copy(cam.quaternion);
        aim.rotateZ(this.still ? 0 : now / 900);
        aim.scale.setScalar(size(targetNode));
      }

      const fill = Math.min(1, this.pot / 9000);
      const sz = 1.35 + fill * 0.5 + (this.still ? 0 : Math.sin(now / 900) * 0.025);
      sun.scale.setScalar(sz);
      sun.rotation.y = this.still ? 0 : now / 9000;
      halo.scale.setScalar(sz * (5.6 + (this.still ? 0 : Math.sin(now / 1300) * 0.25)));
      halo2.scale.setScalar(sz * 3.1);
      rg.setDrawRange(0, Math.floor(90 * (1 - this.phase)) * 6);

      // Coral elliptical trails for bumped planets + in-flight comets/gems/cubes
      const nums = [];
      for (const p of lab) {
        if (hitAge(p) < BUMP && p.path && p.path.length) {
          const fade = 1 - hitAge(p) / BUMP;
          const pn = p.path.length;
          for (let k = 0; k < pn && nb < 1500; k++) {
            const e = p.path[k];
            put(ball, nb++, e[0], e[1], e[2], 0.045 + 0.1 * (k / pn) * fade, k / pn > 0.45 ? C.hit : '#a8554d');
          }
        }
      }

      for (const f of this.fx) {
        const allow = (f.type === 'attack' && this.filters.hits)
          || (f.type === 'shield' && this.filters.shields)
          || (f.type === 'swap' && this.filters.swaps);
        if (!allow) continue;
        const u = Math.min(1, (now - f.t) / f.dur);
        const a = f.from, b = f.to;
        const col = f.type === 'attack' ? C.hit : (f.type === 'shield' ? C.shield : C.swap);
        const age = now - f.t - f.dur;
        if (age < 0 || (this.still && age < 700)) {
          if (f.type === 'attack') {
            const z = Math.min(0.42, 0.14 - f.v / 1500);
            for (let k = 0; k < 30 && nb < 2500; k++) {
              const v = u - k * 0.013;
              if (v < 0) break;
              const q = arc(a, b, v, 0.2);
              put(ball, nb++, q[0], q[1], q[2], z * Math.pow(1 - k / 31, 1.3), k < 2 ? '#ffffff' : (k < 6 ? C.swap : col));
            }
            if (nr < MAX_ROCKS + 70) put(rim, nr++, b.wx, b.wy, b.wz, 1.7 - u, col);
          } else {
            for (let k = 1; k < 28 && nb < 2500; k++) {
              const q = arc(a, b, k / 28, 0.1);
              put(ball, nb++, q[0], q[1], q[2], 0.045, col);
            }
            const q = arc(a, b, u, 0.1);
            if (f.type === 'shield') {
              if (ng < 118) put(gem, ng++, q[0], q[1], q[2], 0.34, col, 0.46);
            } else if (nc < 156) {
              put(cube, nc++, q[0], q[1], q[2], 0.4, col);
              const o = arc(a, b, 1 - u, 0.1);
              put(cube, nc++, o[0], o[1], o[2], 0.4, col);
            }
          }
        }
        if (age >= 0) {
          const v = Math.min(1, age / 1300);
          if (f.type === 'attack') {
            if (nr < MAX_ROCKS + 76) put(rim, nr++, b.wx, b.wy, b.wz, 0.4 + v * (f.big ? 2.4 : 1.3), col, 0.4 + v);
            if (!this.still) {
              for (let k = 0; k < (f.big ? 28 : 12) && nb < 2560 && v < 0.85; k++) {
                const t = k * 2.4 + f.t;
                const e = ((k * 0.618) % 1) * 2 - 1;
                const q = Math.sqrt(Math.max(0, 1 - e * e));
                const X = 0.3 + v * (1 + ((k * 37) % 10) / 7) * (f.big ? 1.9 : 1.1);
                put(ball, nb++, b.wx + Math.cos(t) * q * X, b.wy + e * X, b.wz + Math.sin(t) * q * X, 0.11 * (1 - v), k % 3 ? col : C.swap);
              }
            }
            nums.push([b, '−' + f0(-f.v), col, f.big ? 30 : 18, v]);
          } else if (f.type === 'shield') {
            nums.push([a, '+' + f0(f.v), col, 16, v]);
          }
        }
      }

      [[rocks, N], [ball, nb], [cube, nc], [gem, ng], [rim, nr]].forEach(([m, count]) => {
        m.count = count;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      });

      rn.render(sc, cam);

      // 2D HUD overlay labels (collision-avoiding)
      const setFont = (px, wt = 700) => { g.font = `${wt} ${px}px "Segoe UI",system-ui,sans-serif`; };
      const drawTxt = (s, x, y, col, haloCol = '#02181c') => {
        g.textAlign = 'center';
        g.lineJoin = 'round';
        if (haloCol) { g.strokeStyle = haloCol; g.lineWidth = 3.5; g.strokeText(s, x, y); }
        g.fillStyle = col;
        g.fillText(s, x, y);
      };

      const boxes = [];
      const free = (x, y, ww, hh) => !boxes.some((b) => Math.abs(b[0] - x) < (b[2] + ww) / 2 && Math.abs(b[1] - y) < (b[3] + hh) / 2);
      const c0 = scr(0, 0, 0);
      const e0 = scr(Math.cos(this.yaw) * sz, 0, -Math.sin(this.yaw) * sz);
      const pr = Math.abs(e0.x - c0.x);
      const onSun = pr > 36;
      const py = onSun ? c0.y + 6 : c0.y - pr - 18;
      setFont(onSun ? Math.min(28, pr * 0.65) : 20, 800);
      drawTxt(f0(this.pot), c0.x, py, onSun ? '#3a2300' : C.swap, onSun ? null : '#02181c');
      setFont(11, 700);
      const ly = onSun ? c0.y + pr + 14 : py + 13;
      drawTxt("winner's pot", c0.x, ly, C.swap, '#02181c');
      boxes.push([c0.x, c0.y, pr * 2 + 12, pr * 2 + 6], [c0.x, onSun ? ly - 4 : py - 2, 84, onSun ? 16 : 36]);

      for (const p of lab) boxes.push([p.x, p.y, 14, 14]);
      const sortedLab = [...lab].sort((a, b) => (a.id !== me && a !== targetNode ? 1 : 0) - (b.id !== me && b !== targetNode ? 1 : 0) || a.rank - b.rank);
      for (const p of sortedLab) {
        if (p.rank > topNames && p.id !== me && p !== targetNode && !(p.planet && hitAge(p) < BUMP)) continue;
        const z = scr(p.wx + Math.cos(this.yaw) * size(p) * 1.7, p.wy, p.wz - Math.sin(this.yaw) * size(p) * 1.7);
        const pz = Math.abs(z.x - p.x);
        setFont(11, 700);
        const disp3d = (p.id === me && me !== 0) ? `${p.name} (You)` : p.name;
        const labelStr = `${disp3d} ${f0(p.score)}`;
        const ww = Math.max(g.measureText(labelStr).width, 24) + 6;
        const clampX = (v) => Math.max(ww / 2 + 4, Math.min(w - ww / 2 - 4, v));
        let lx = 0, ly2 = 0, best = 1e9;
        for (const [dx, dy] of [[0, pz + 18], [0, -pz - 22], [ww / 2 + pz + 4, 0], [-ww / 2 - pz - 4, 0], [44, pz + 24], [-44, pz + 24], [48, -pz - 28], [-48, -pz - 28]]) {
          const X = clampX(p.x + dx);
          const Y = p.y + dy;
          const cost = Math.abs(dx) * 0.7 + Math.abs(dy);
          if (cost < best && Y > 22 && Y < h - 22 && free(X, Y, ww, 30)) { best = cost; lx = X; ly2 = Y; }
        }
        if (best === 1e9) {
          if (p.id !== me && p !== targetNode) continue;
          lx = clampX(p.x);
          ly2 = Math.max(22, Math.min(h - 22, p.y + pz + 18));
        }
        boxes.push([lx, ly2, ww, 30]);
        setFont(14, 800);
        drawTxt(String(p.rank), lx, ly2, p.id === me ? C.ink : C.shield);
        setFont(11, 700);
        drawTxt(labelStr, lx, ly2 + 12, p.id === me ? '#ceff49' : C.ink);
      }

      setFont(11, 600);
      [['Top 500', EDGE[2]], ['Top 100', EDGE[1]], ['Top 10', EDGE[0]]].forEach(([lbl, q]) => {
        for (const o of [0, 0.3, -0.3, 0.6, -0.6]) {
          const a = this.yaw + o;
          const s = scr(Math.sin(a) * q, 0, Math.cos(a) * q);
          if (free(s.x, s.y, 52, 16)) {
            boxes.push([s.x, s.y, 52, 16]);
            drawTxt(lbl, s.x, s.y + 4, C.dim);
            break;
          }
        }
      });

      for (const [p, s, col, z, v] of nums) {
        setFont(z, 800);
        g.globalAlpha = Math.max(0, 1 - v * v);
        drawTxt(s, Math.max(30, Math.min(w - 30, p.x)), Math.max(z, p.y - 20 - v * 30), col);
        g.globalAlpha = 1;
      }
    }
  }

  global.SolarArena3D = SolarArena3D;
})(window);
