/*
 * epics/ep_074_strategy_war/gemini_ep058_replay/radar_views.js — Shared high-craft visual renderers for the Concentric Radar Arena, Scoring/Loaded Swap Market Scatter Chart, 4-Card Tactical Action Console, and Day-So-Far Dual Histogram (used 1:1 by Desktop & Mobile).
 *
 * VERSION HISTORY
 * v1.0.0 · 2026-12-22 · Initial version: concentric radar arena (Top 10/100/500 rings + glowing Winner's Pot + interactive filter pills), Scoring vs. Loaded swap market scatter plot, 4-card plain-English tactical console with projected rank impact, and coral/amber dual histogram timeline.
 */

(function (global) {
  'use strict';

  const fmt = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const fmtInt = (n) => Math.round(Number(n)).toLocaleString('en-US');

  function hash01(seed) {
    let x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  /**
   * 1. Concentric Radar Battle Arena (scales cleanly from 4 to 100,000 players)
   */
  function renderRadarArena(svgEl, engine, opts = {}) {
    if (!svgEl || !engine) return new Map();
    const compact = Boolean(opts.compact);
    const W = compact ? 360 : 600;
    const H = compact ? 290 : 350;
    const cx = W / 2;
    const cy = H / 2;
    const maxR = Math.min(W, H) * 0.44;
    const filters = opts.filters || { hits: true, shields: true, swaps: true, armed: true };
    const aimedTargetId = opts.aimedTargetId ?? null;
    const coords = new Map();

    const board = engine.getLeaderboard();
    const totalN = engine.serverLiveSync ? engine.serverPlayersTotal : engine.players.length;
    const me = Number(engine.activePlayerId ?? 0);
    const you = engine.players[me];

    const rPot = compact ? 30 : 38;
    const rTop10 = maxR * 0.44;
    const rTop100 = maxR * 0.72;
    const rTop500 = maxR * 0.96;

    // Background concentric rings
    let html = `
      <defs>
        <radialGradient id="radarBgGrad" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stop-color="#113c3b"/>
          <stop offset="65%" stop-color="#0a2427"/>
          <stop offset="100%" stop-color="#071419"/>
        </radialGradient>
        <radialGradient id="potGlowGrad" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stop-color="#ffe066"/>
          <stop offset="70%" stop-color="#f5b800"/>
          <stop offset="100%" stop-color="#d48a00"/>
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="${W}" height="${H}" rx="12" fill="url(#radarBgGrad)"/>
      <circle cx="${cx}" cy="${cy}" r="${rTop500.toFixed(1)}" fill="none" stroke="rgba(120,210,200,0.14)" stroke-dasharray="3 4"/>
      <circle cx="${cx}" cy="${cy}" r="${rTop100.toFixed(1)}" fill="none" stroke="rgba(120,210,200,0.20)" stroke-dasharray="3 4"/>
      <circle cx="${cx}" cy="${cy}" r="${rTop10.toFixed(1)}" fill="none" stroke="rgba(120,210,200,0.26)"/>
      <text x="${cx}" y="${(cy - rTop500 + 11).toFixed(1)}" text-anchor="middle" fill="rgba(170,220,215,0.55)" font-size="9">Top ${Math.min(500, totalN)}</text>
      <text x="${(cx + rTop100 * 0.65).toFixed(1)}" y="${(cy - rTop100 * 0.52).toFixed(1)}" fill="rgba(170,220,215,0.55)" font-size="9">Top ${Math.min(100, totalN)}</text>
      <text x="${(cx - rTop10 * 0.85).toFixed(1)}" y="${(cy + rTop10 * 0.65).toFixed(1)}" fill="rgba(170,220,215,0.55)" font-size="9">Top ${Math.min(10, totalN)}</text>
    `;

    // Ambient crowd dots for large fields (sampled cleanly up to 180 dots for 60fps)
    const crowdDots = Math.min(180, Math.max(0, totalN - 10));
    for (let i = 0; i < crowdDots; i++) {
      const u = hash01(i + 17);
      const ang = hash01(i * 3 + 5) * Math.PI * 2;
      const rad = rTop10 + (rTop500 - rTop10) * Math.sqrt(u);
      const dx = cx + rad * Math.cos(ang);
      const dy = cy + rad * Math.sin(ang);
      const isArmedDot = filters.armed && (i % 9 === 0);
      html += `<circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="${isArmedDot ? 2.4 : 1.5}" fill="${isArmedDot ? '#ff5c5c' : 'rgba(140,215,210,0.34)'}"/>`;
    }

    // Place Top 8 players on inner ring + You on rank-proportional ring
    const topNodes = board.slice(0, Math.min(8, board.length));
    const showList = [...topNodes];
    if (you && !showList.some((p) => p.id === me)) showList.push(you);

    showList.forEach((p, idx) => {
      const isYou = p.id === me;
      let rad = rTop10 * 0.94;
      let ang = -Math.PI / 2 + (idx / Math.max(1, topNodes.length)) * Math.PI * 2;
      if (isYou && p.rank > 8) {
        const frac = Math.min(1, p.rank / Math.max(10, Math.min(totalN, 120)));
        rad = rTop10 + (rTop100 - rTop10) * Math.max(0.25, frac);
        ang = 0.08;
      }
      const nx = cx + rad * Math.cos(ang);
      const ny = cy + rad * Math.sin(ang);
      coords.set(p.id, { x: nx, y: ny });
    });

    // Draw recent hit arcs if Hits filter active
    if (filters.hits && engine.recentHits && engine.recentHits.length) {
      engine.recentHits.slice(-4).forEach((hit) => {
        const a = coords.get(hit.attacker);
        const b = coords.get(hit.target);
        if (!a || !b) return;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2 - 20;
        html += `
          <path d="M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}"
                fill="none" stroke="#ff5c5c" stroke-width="2" stroke-dasharray="4 3" opacity="0.85"/>
          <text x="${b.x.toFixed(1)}" y="${(b.y - 16).toFixed(1)}" text-anchor="middle" fill="#ff7373" font-size="10" font-weight="800">−${Math.round(hit.damage)}</text>
        `;
      });
    }

    // Draw player nodes
    showList.forEach((p) => {
      const pos = coords.get(p.id);
      if (!pos) return;
      const isYou = p.id === me;
      const isAimed = aimedTargetId === p.id;
      const occ = engine.occupiedSlots(p.id);
      const slots = engine.config.slots || 3;
      const hasLoaded = engine.playerHoldings(p.id).some((h) => engine.isLoaded(h));
      const nr = isYou ? (compact ? 14 : 16) : (p.rank <= 3 ? (compact ? 12 : 14) : (compact ? 10 : 12));
      const fill = isYou ? '#114d52' : '#0d3138';
      const stroke = isAimed ? '#ff5c5c' : (isYou ? '#4ee0ff' : (occ >= slots ? '#35e296' : '#5bd4c8'));
      const shortLbl = isYou ? `You ${fmtInt(p.score)}` : `${p.name} ${fmtInt(p.score)}`;

      html += `
        <g class="radar-node ${isYou ? 'is-you' : ''}" data-pid="${p.id}" style="cursor:${isYou ? 'default' : 'pointer'}">
          ${isAimed ? `<circle cx="${pos.x.toFixed(1)}" cy="${pos.y.toFixed(1)}" r="${nr + 5}" fill="none" stroke="#ff5c5c" stroke-width="2" stroke-dasharray="3 2"/>` : ''}
          ${filters.armed && hasLoaded ? `<circle cx="${(pos.x + nr * 0.72).toFixed(1)}" cy="${(pos.y - nr * 0.72).toFixed(1)}" r="3.2" fill="#ff5c5c"/>` : ''}
          <circle cx="${pos.x.toFixed(1)}" cy="${pos.y.toFixed(1)}" r="${nr}" fill="${fill}" stroke="${stroke}" stroke-width="${isYou || isAimed ? 2.4 : 1.6}"/>
          <text x="${pos.x.toFixed(1)}" y="${(pos.y + 3.5).toFixed(1)}" text-anchor="middle" fill="#f0f8ff" font-size="${compact ? 9 : 10.5}" font-weight="800">${p.rank}</text>
          <text x="${pos.x.toFixed(1)}" y="${(pos.y + nr + 11).toFixed(1)}" text-anchor="middle" fill="${isYou ? '#ceff49' : '#c6e8e4'}" font-size="${compact ? 8.5 : 9.5}" font-weight="${isYou ? 800 : 600}">${shortLbl}</text>
        </g>
      `;
    });

    // Center Winner's Pot Orb
    html += `
      <circle cx="${cx}" cy="${cy}" r="${rPot + 6}" fill="rgba(255, 200, 40, 0.16)"/>
      <circle cx="${cx}" cy="${cy}" r="${rPot}" fill="url(#potGlowGrad)"/>
      <text x="${cx}" y="${cy - 1}" text-anchor="middle" fill="#181204" font-size="${compact ? 12.5 : 15}" font-weight="900">${fmtInt(engine.pot)}</text>
      <text x="${cx}" y="${cy + 11}" text-anchor="middle" fill="#3a2804" font-size="${compact ? 7.5 : 8.5}" font-weight="800">winner's pot</text>
    `;

    svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svgEl.innerHTML = html;
    return coords;
  }

  /**
   * 2. Scoring vs. Loaded Swap Market Scatter Chart
   */
  function renderSwapMarketScatter(svgEl, subEl, engine, opts = {}) {
    if (!svgEl || !engine) return;
    const compact = Boolean(opts.compact);
    const W = compact ? 340 : 420;
    const H = compact ? 235 : 310;
    const padL = 12, padR = 12, padT = 22, padB = 26;
    const minAtk = Number(engine.config.minAttack || 50);

    const dnaList = engine.dnaStates || [];
    const me = Number(engine.activePlayerId ?? 0);
    const yourHoldings = engine.playerHoldings(me);
    const yourByDna = new Map();
    yourHoldings.forEach((h) => yourByDna.set(h.dna, h));

    // Unique products for x-axis columns
    const prods = [...new Set(dnaList.map((d) => (d.product || 'fx').toLowerCase()))].slice(0, 10);
    if (!prods.length) prods.push('forex');

    // Compute delta for every DNA + loaded stats
    let maxPos = 150;
    let maxNeg = 150;
    let loadedCount = 0;
    let deepestShot = 0;
    const points = dnaList.map((ds, i) => {
      const cur = ds.intrinsicHistory[ds.intrinsicHistory.length - 1];
      const delta = Math.round(cur - ds.openingIntrinsic);
      if (delta > maxPos) maxPos = delta;
      if (-delta > maxNeg) maxNeg = -delta;
      if (delta <= -minAtk) {
        loadedCount += 1;
        if (Math.abs(delta) > deepestShot) deepestShot = Math.abs(delta);
      }
      const pIdx = Math.max(0, prods.indexOf((ds.product || 'fx').toLowerCase()));
      const colW = (W - padL - padR) / prods.length;
      const jitter = (hash01(i + 3) - 0.5) * (colW * 0.65);
      return {
        ds, delta,
        x: padL + (pIdx + 0.5) * colW + jitter,
        yours: yourByDna.get(ds.dna) || null
      };
    });

    if (subEl) {
      subEl.textContent = loadedCount > 0
        ? `${loadedCount} loaded shots ready in market. Deepest hits for −${Math.round(deepestShot)}.`
        : `No strategies at −${minAtk} or worse yet — watching live intraday moves.`;
    }

    const spanTop = Math.max(120, maxPos * 1.15);
    const spanBot = Math.max(minAtk + 80, maxNeg * 1.15);
    const plotH = H - padT - padB;
    const zeroY = padT + plotH * (spanTop / (spanTop + spanBot));
    const yAt = (d) => zeroY - (d / (spanTop + spanBot)) * plotH;
    const loadedLineY = yAt(-minAtk);

    let html = `
      <rect x="0" y="0" width="${W}" height="${Math.max(0, loadedLineY).toFixed(1)}" fill="#0e3c38"/>
      <rect x="0" y="${loadedLineY.toFixed(1)}" width="${W}" height="${Math.max(0, H - loadedLineY).toFixed(1)}" fill="#5a1d1f"/>
      <line x1="0" y1="${zeroY.toFixed(1)}" x2="${W}" y2="${zeroY.toFixed(1)}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
      <line x1="0" y1="${loadedLineY.toFixed(1)}" x2="${W}" y2="${loadedLineY.toFixed(1)}" stroke="rgba(255,115,115,0.55)" stroke-dasharray="4 3"/>
      <text x="10" y="15" fill="#9de3d8" font-size="10" font-weight="800">Scoring: earns points while you hold it</text>
      <text x="10" y="${H - 30}" fill="#ff9e9e" font-size="10" font-weight="800">Loaded: ${minAtk} down or worse, ready to fire</text>
    `;

    // Product column labels along bottom
    const colW = (W - padL - padR) / prods.length;
    prods.forEach((pr, idx) => {
      const lx = padL + (idx + 0.5) * colW;
      html += `<text x="${lx.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#a8c2c5" font-size="8.5" font-weight="700">${pr.slice(0, 6)}</text>`;
    });

    // Plot all strategy stems & dots
    const labels = [];
    points.forEach((pt) => {
      const py = Math.max(padT + 4, Math.min(H - padB - 4, yAt(pt.delta)));
      const isLoaded = pt.delta <= -minAtk;
      const isYours = Boolean(pt.yours);
      const isShield = Boolean(pt.yours && pt.yours.spent);
      const dotCol = isShield ? '#4ee0ff' : (isYours ? '#ffffff' : (isLoaded ? '#ff7b7b' : 'rgba(210,245,240,0.75)'));
      const r = isYours ? 4.2 : 2.2;

      html += `
        <line x1="${pt.x.toFixed(1)}" y1="${zeroY.toFixed(1)}" x2="${pt.x.toFixed(1)}" y2="${py.toFixed(1)}"
              stroke="${isLoaded ? 'rgba(255,140,140,0.32)' : 'rgba(140,230,215,0.25)'}" stroke-width="${isYours ? 1.5 : 0.9}"/>
        <circle cx="${pt.x.toFixed(1)}" cy="${py.toFixed(1)}" r="${r}" fill="${dotCol}" ${isShield ? 'stroke="#0b1f22" stroke-width="1.2"' : ''}/>
      `;
      if (isYours) {
        const tag = isShield ? `your shield ${pt.delta >= 0 ? '+' : ''}${pt.delta}` : `yours ${pt.delta >= 0 ? '+' : ''}${pt.delta}`;
        labels.push({ x: pt.x, y: py, tag, color: isShield ? '#4ee0ff' : '#ceff49' });
      }
    });

    labels.forEach((lb) => {
      const tx = Math.max(46, Math.min(W - 46, lb.x));
      const ty = lb.y < zeroY ? Math.max(padT + 14, lb.y - 7) : Math.min(H - padB - 10, lb.y + 13);
      html += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" fill="${lb.color}" font-size="9.5" font-weight="800">${lb.tag}</text>`;
    });

    svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svgEl.innerHTML = html;
  }

  /**
   * 3. 4-Card Tactical Action Console (Attack / Buy Shield / Sell Shield / Swap)
   */
  function renderTacticalConsole(statusEl, cardsEl, engine, aimedTargetId, callbacks = {}) {
    if (!statusEl || !cardsEl || !engine) return null;
    const opts = engine.getTacticalOptions(aimedTargetId);
    if (!opts) return null;

    const { you, behindLeader, remAtk, open, maxMarketShot, attackOpt, buyOpt, sellOpt, swapOpt } = opts;
    statusEl.innerHTML = `
      <strong>You are #${you.rank} with ${fmtInt(you.score)}</strong>
      <span class="tac-sub">${fmtInt(behindLeader)} behind the leader · ${remAtk} attacks left · ${open} open slot${open === 1 ? '' : 's'}${open > 0 && maxMarketShot > 0 ? `: up to ${Math.round(maxMarketShot)} at risk` : ''}. Tap any player in the arena to target them.</span>
    `;

    cardsEl.innerHTML = `
      <div class="tac-card">
        <h3>${attackOpt.title}</h3>
        <p>${attackOpt.desc}</p>
        <button class="tac-btn coral" data-tac="attack" type="button" ${attackOpt.available ? '' : 'disabled'}>${attackOpt.cta}</button>
      </div>
      <div class="tac-card">
        <h3>${buyOpt.title}</h3>
        <p>${buyOpt.desc}</p>
        <button class="tac-btn teal" data-tac="buy" type="button" ${buyOpt.available ? '' : 'disabled'}>${buyOpt.cta}</button>
      </div>
      <div class="tac-card">
        <h3>${sellOpt.title}</h3>
        <p>${sellOpt.desc}</p>
        <button class="tac-btn emerald" data-tac="sell" type="button" ${sellOpt.available ? '' : 'disabled'}>${sellOpt.cta}</button>
      </div>
      <div class="tac-card">
        <h3>${swapOpt.title}</h3>
        <p>${swapOpt.desc}</p>
        <button class="tac-btn amber" data-tac="swap" type="button" ${swapOpt.available ? '' : 'disabled'}>${swapOpt.cta}</button>
      </div>
    `;

    cardsEl.querySelectorAll('button[data-tac]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.tac;
        if (kind === 'attack' && attackOpt.available && callbacks.onAttack) callbacks.onAttack(attackOpt.holdingId, attackOpt.targetId);
        else if (kind === 'buy' && buyOpt.available && callbacks.onBuyShield) callbacks.onBuyShield(buyOpt.holdingId);
        else if (kind === 'sell' && sellOpt.available && callbacks.onSellShield) callbacks.onSellShield(sellOpt.holdingId);
        else if (kind === 'swap' && swapOpt.available && callbacks.onSwap) callbacks.onSwap(swapOpt.offerId);
      });
    });

    return opts;
  }

  /**
   * 4. "The day so far" Dual-Histogram Timeline (Coral Hits above, Yellow Swaps/Sales below)
   */
  function renderDayHistogram(svgEl, engine) {
    if (!svgEl || !engine) return;
    const W = 900, H = 74, midY = 36;
    const totalBars = Math.max(1, engine.totalBars());
    const hist = engine.timelineHistogram || [];
    const byBar = new Map();
    let maxH = 1, maxS = 1;
    hist.forEach((b) => {
      byBar.set(b.bar, b);
      if (b.hits > maxH) maxH = b.hits;
      if (b.swaps > maxS) maxS = b.swaps;
    });

    const curX = Math.min(W - 4, Math.max(6, (engine.barIndex / Math.max(1, totalBars - 1)) * (W - 12) + 6));
    const barW = Math.max(2, Math.min(8, (W - 16) / Math.max(20, totalBars) - 1));

    let html = `
      <rect x="0" y="0" width="${W}" height="${H}" rx="8" fill="#091f22"/>
      <line x1="6" y1="${midY}" x2="${W - 6}" y2="${midY}" stroke="rgba(160,215,215,0.28)" stroke-width="1"/>
    `;

    for (let i = 0; i <= engine.barIndex; i++) {
      const entry = byBar.get(i);
      if (!entry) continue;
      const x = 6 + (i / Math.max(1, totalBars - 1)) * (W - 12);
      if (entry.hits > 0) {
        const hh = Math.max(3, (entry.hits / maxH) * 26);
        html += `<rect x="${(x - barW / 2).toFixed(1)}" y="${(midY - hh).toFixed(1)}" width="${barW.toFixed(1)}" height="${hh.toFixed(1)}" fill="#ff6b6b" rx="1"/>`;
      }
      if (entry.swaps > 0) {
        const sh = Math.max(3, (entry.swaps / maxS) * 22);
        html += `<rect x="${(x - barW / 2).toFixed(1)}" y="${(midY + 1).toFixed(1)}" width="${barW.toFixed(1)}" height="${sh.toFixed(1)}" fill="#f5c542" rx="1"/>`;
      }
    }

    html += `
      <line x1="${curX.toFixed(1)}" y1="4" x2="${curX.toFixed(1)}" y2="${H - 12}" stroke="#ffffff" stroke-width="1.4" opacity="0.85"/>
      <text x="${Math.min(W - 36, Math.max(24, curX)).toFixed(1)}" y="${H - 2}" text-anchor="middle" fill="#e6f5f5" font-size="9" font-weight="800">${engine.currentTimeLabel()}</text>
      <text x="${W - 8}" y="${H - 2}" text-anchor="end" fill="#7aa6a8" font-size="9">Final bell</text>
    `;

    svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svgEl.innerHTML = html;
  }

  global.RadarViews = {
    renderRadarArena,
    renderSwapMarketScatter,
    renderTacticalConsole,
    renderDayHistogram
  };
})(window);
