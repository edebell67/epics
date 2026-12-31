/*
 * epics/ep_074_strategy_war/distributed_github_sync/app/app.js — Disconnected Distributed Strategy Wars PWA controller (Admin hard-locked OFF, zero direct DB/API connection).
 *
 * VERSION HISTORY
 * v1.2.0 · 2026-12-24 19:33 · Added Switchable Player Perspective (engine.setActivePlayer + Sync Setup dropdown + one-tap "Play as player" button in Player Log + header perspective badge); retains zero URL overrides and full escHtml() XSS protection.
 * v1.1.1 · 2026-12-24 19:08 · Security hardening per Claude deploy check: removed URL query overrides (?state=/?inboxGist=/?localInbox=/?playerToken=) and escaped all dynamic state text via escHtml() before innerHTML rendering.
 * v1.1.0 · 2026-12-24 15:38 · Honest VIEW-ONLY / LIVE GIST badge displaying snapshot published_at date/time (#8); supports GitHub Gist transport (zero Cloudflare).
 * v1.0.0 · 2026-12-24 13:48 · Initial version: periodically ingests data/state_latest.json via DistributedSyncClient, renders 3D Solar + 60fps Flat Radar Arena, queues Action JSON envelopes into Outbox, reconciles central receipts[], and registers sw.js PWA Service Worker.
 */

(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fmt = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const fmtSigned = (n) => (n > 0 ? `+${fmt(n)}` : fmt(n));
  const round2 = (n) => Math.round(n * 100) / 100;

  // Register offline PWA Service Worker over HTTP/HTTPS
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Transport settings are configured only via the Sync Setup sheet (localStorage) — never from URL query params.
  const syncClient = new window.DistributedSyncClient();
  const engine = new window.EP058ReplayEngine();

  let activeTab = 0;
  let aimedTargetId = null;
  let selectedHoldingId = null;
  let inspectedPlayerId = null;
  let ledgerSortBy = 'score';
  let plCurveVisible = true;
  const plVisibleSeries = { warsNet: true, totalScore: true, swapNet: true, moves: true };
  let lastPot = 1000;
  let toastTimer = null;
  let nextSyncAtMs = Date.now() + syncClient.cfg.pollIntervalSec * 1000;
  let pollTimer = null;
  let _renderRaf = null;
  const radarFilters = { hits: true, shields: true, swaps: true, armed: true };

  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
  }

  function defColor(occ, slots) {
    if (occ === 0) return '#ff5c8a';
    if (occ < slots) return '#ffb84d';
    return '#35e296';
  }

  const solarArena = window.SolarArena3D ? new window.SolarArena3D({
    containerEl: $('arenaWrap'),
    glCanvas: $('arenaGl'),
    hudCanvas: $('arenaHud'),
    flatSvg: $('arenaSvg'),
    btn3d: $('arena3dBtn'),
    btnFlat: $('arenaFlatBtn'),
    btnZoomIn: $('arenaZoomIn'),
    btnZoomOut: $('arenaZoomOut'),
    onSelectPlayer: (pid) => {
      const me = engine.getActivePlayerId();
      if (pid === me) return;
      if (engine.openSlots(pid) === 0) { showToast(`${engine.players[pid]?.name || 'Rival'} is 3/3 shielded`); return; }
      aimedTargetId = aimedTargetId === pid ? null : pid;
      renderAll(true);
      if (aimedTargetId !== null && engine.players[pid]) showToast(`Targeted ${engine.players[pid].name} (#${engine.players[pid].rank})`);
    }
  }) : null;

  const coachCtrl = window.CoachNarrative ? window.CoachNarrative.mountCoachBubble({
    btnEl: $('askMeBtn'),
    bubbleEl: $('askMeBubble'),
    closeEl: $('closeAskMeBtn'),
    tabsEl: $('askMeTabs'),
    bodyEl: $('askMeBody'),
    getState: () => ({ engine, aimedTargetId })
  }) : null;

  async function queueAction(type, payload, expectedPrice = null) {
    const res = await syncClient.submitAction({ type, payload, expectedPrice });
    if (res.submitted) {
      showToast(`Action queued to Central Repo (${res.transport}) — awaiting next batch`);
    } else {
      showToast(`Saved to local Outbox (${res.action.action_id}) — configure Sync Setup to deliver`);
    }
    renderOutbox();
    renderHeader();
  }

  function renderHeader() {
    const total = Math.max(1, engine.totalBars() - 1);
    $('clock').textContent = engine.currentTimeLabel();
    $('timeFill').style.width = `${Math.min(100, Math.round((engine.barIndex / total) * 100))}%`;
    $('potValue').textContent = engine.pot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const leader = engine.getLeaderInfo();
    $('potLeader').textContent = !leader.leaders.length ? 'Leader: —'
      : (leader.tied ? `Tied (${leader.leaders.length})` : `#1 ${leader.leaders[0].name} (${fmt(leader.score)})`);
    if (engine.getPrizeBreakdown) {
      const pr = engine.getPrizeBreakdown();
      if ($('prize2Val')) $('prize2Val').textContent = fmt(pr.secondPrize);
      if ($('prize3Val')) $('prize3Val').textContent = fmt(pr.thirdPrize);
      if ($('prizeRefundLbl')) {
        $('prizeRefundLbl').textContent = pr.refundNextPlacesCount > 0
          ? `#${pr.refundRankStart}–#${pr.refundRankEnd}: Fee Refund`
          : 'Fee Refunds: Off';
      }
    }
    if (engine.pot > lastPot) {
      $('potPill').classList.remove('bump');
      void $('potPill').offsetWidth;
      $('potPill').classList.add('bump');
    }
    lastPot = engine.pot;

    if ($('gameWindowBadge') && engine.getGameWindowStatus) {
      const gw = engine.getGameWindowStatus();
      const tzShort = gw.timezone === 'Europe/London' ? 'UK' : gw.timezone.split('/').pop().replace('_', ' ');
      $('gameWindowBadge').textContent = gw.open ? `${gw.startTime}–${gw.endTime} ${tzShort}` : `CLOSED · ${gw.startTime}–${gw.endTime}`;
      $('gameWindowBadge').className = gw.open ? 'mini-badge ok' : 'mini-badge offline';
    }

    const me = engine.getActivePlayerId();
    if ($('walletBadge') && engine.players && engine.players[me]) {
      const you = engine.players[me];
      const bal = Number(you.activityBalance ?? engine.config.startingActivityBudget ?? 50);
      const avail = engine.availableProfitTopUp ? engine.availableProfitTopUp(me) : 0;
      $('walletBadge').textContent = `⚡ ${bal.toFixed(1)}`;
      $('walletBadge').className = bal <= 0 ? 'mini-badge offline' : 'mini-badge ok';
      if ($('perspectiveBadge')) {
        $('perspectiveBadge').textContent = me === 0 ? '👁 You' : `👁 ${you.name} (You)`;
      }
      if ($('topUpWalletBtn')) {
        $('topUpWalletBtn').hidden = !(avail > 0);
        $('topUpWalletBtn').textContent = `+${Math.round(avail)}`;
      }
    }

    const act = engine.getActivityMetrics();
    $('actPlayers').textContent = act.players;
    $('actOutbox').textContent = syncClient.getPendingOutbox().length;
    $('actUp').textContent = act.climbers;
    $('actDown').textContent = act.fallers;
    const remSec = Math.max(0, Math.round((nextSyncAtMs - Date.now()) / 1000));
    $('actNextSync').textContent = `${remSec}s`;
  }

  function renderArenaTab() {
    const n = engine.serverLiveSync ? engine.serverPlayersTotal : engine.players.length;
    $('arenaTitle').textContent = `${solarArena && solarArena.on ? '3D SOLAR ARENA' : 'RADAR ARENA'} (${n})`;
    if (aimedTargetId !== null && engine.openSlots(aimedTargetId) === 0) aimedTargetId = null;

    if (solarArena) solarArena.updateState(engine, aimedTargetId, radarFilters);
    if (window.RadarViews) {
      window.RadarViews.renderTacticalConsole($('tacStatus'), $('tacCards'), engine, aimedTargetId, {
        onAttack: (hid, tid) => queueAction('attack', { holdingId: hid, targetId: tid }),
        onBuyShield: (hid) => {
          const h = engine.holdings[hid];
          const price = h ? engine.shieldPrice(h) : null;
          return queueAction('buy_shield', { holdingId: hid }, price);
        },
        onSellShield: (hid) => {
          const h = engine.holdings[hid];
          const price = h ? engine.shieldPrice(h) : null;
          return queueAction('sell_defence', { holdingId: hid }, price);
        },
        onSwap: (offerId) => {
          const me = engine.getActivePlayerId();
          const activeOffers = engine.getOffersForPlayer ? engine.getOffersForPlayer(me) : engine.offers;
          const off = activeOffers.find((o) => o.id === offerId);
          const payload = off ? { offerId, playerId: me, giveHoldingId: off.giveId, getHoldingId: off.getId } : { offerId };
          return queueAction('swap', payload, off ? off.cashDelta : null);
        }
      });
      window.RadarViews.renderSwapMarketScatter($('swapMarketSvg'), $('swapMarketSub'), engine, { compact: true });
      window.RadarViews.renderDayHistogram($('dayHistSvg'), engine);
    }

    const fireBar = $('mobileFireBar');
    if (fireBar && engine.getTacticalOptions) {
      const opts = engine.getTacticalOptions(aimedTargetId);
      const showFire = activeTab === 0 && opts && opts.attackOpt.available && aimedTargetId !== null;
      fireBar.hidden = !showFire;
      if (showFire) {
        const tgt = engine.players[opts.attackOpt.targetId];
        const dmg = Math.round(opts.attackOpt.damage);
        $('mobileFireText').textContent = `${tgt.name} (#${tgt.rank}) drops ~−${dmg}`;
        $('mobileFireBtn').textContent = `Queue Fire −${dmg}`;
        $('mobileFireBtn').onclick = () => queueAction('attack', { holdingId: opts.attackOpt.holdingId, targetId: tgt.id });
      }
    }

    $('newsTicker').textContent = engine.logs[0] ? `[${engine.logs[0].clock}] ${engine.logs[0].text}` : 'Synced distributed snapshot.';

    const me = engine.getActivePlayerId();
    const board = engine.getLeaderboard().slice(0, 6);
    if (engine.players[me] && !board.some((p) => p.id === me)) board.push(engine.players[me]);
    $('miniBoard').innerHTML = board.map((p) => {
      const occ = engine.occupiedSlots(p.id);
      const col = defColor(occ, engine.config.slots);
      return `
        <div class="board-row ${p.id === me ? 'mine' : ''}" data-inspect-player="${Number(p.id)}">
          <strong>#${Number(p.rank)} ${escHtml(p.name)}${p.id === me && me !== 0 ? ' (YOU)' : ''}</strong>
          <span class="tag" style="color:${col};background:rgba(255,255,255,0.06)">${occ}/${engine.config.slots}</span>
          <strong class="${p.score < 0 ? 'down' : 'up'}">${fmt(p.score)}</strong>
        </div>
      `;
    }).join('');
    $('miniBoard').querySelectorAll('[data-inspect-player]').forEach((el) => {
      el.addEventListener('click', () => openPlayerLog(Number(el.dataset.inspectPlayer)));
    });
  }

  function renderCurvesTab() {
    const validH = engine.holdings.filter(Boolean);
    if (!validH.length) return;
    const sorted = [...validH].slice(0, 60).sort(
      (a, b) => (engine.currentExchange(b) - engine.currentIntrinsic(b)) - (engine.currentExchange(a) - engine.currentIntrinsic(a))
    );
    if (!validH.some((h) => h.id === selectedHoldingId)) selectedHoldingId = sorted[0].id;
    const h = validH.find((x) => x.id === selectedHoldingId) || sorted[0];

    $('dnaPills').innerHTML = sorted.slice(0, 10).map((item) => `
      <button class="dna-pill ${item.id === h.id ? 'active' : ''}" data-hid="${Number(item.id)}" type="button">
        ${escHtml(item.name)} (${escHtml(item.product)})
      </button>
    `).join('');
    $('dnaPills').querySelectorAll('button[data-hid]').forEach((b) => {
      b.addEventListener('click', () => { selectedHoldingId = Number(b.dataset.hid); renderCurvesTab(); });
    });

    const intr = engine.currentIntrinsic(h);
    const exch = engine.currentExchange(h);
    const prem = round2(exch - intr);
    $('chartMetrics').innerHTML = `
      <div class="metric-box"><span>INTRINSIC</span><strong style="color:var(--cyan)">${fmt(intr)}</strong></div>
      <div class="metric-box"><span>PREMIUM</span><strong style="color:var(--amber)">+${fmt(prem)}</strong></div>
      <div class="metric-box"><span>EXCHANGE</span><strong>${fmt(exch)}</strong></div>
    `;

    const W = 340, H = 165, padL = 36, padR = 12, padT = 14, padB = 20;
    const iHist = (Array.isArray(h.intrinsicHistory) && h.intrinsicHistory.length) ? h.intrinsicHistory : [intr];
    const eHist = (Array.isArray(h.exchangeHistory) && h.exchangeHistory.length) ? h.exchangeHistory : [exch];
    const allVals = [...iHist, ...eHist];
    const minV = Math.min(...allVals) - 40, maxV = Math.max(...allVals) + 40;
    const span = Math.max(1, maxV - minV);
    const xAt = (idx) => padL + (idx / Math.max(1, iHist.length - 1)) * (W - padL - padR);
    const yAt = (v) => padT + (1 - (v - minV) / span) * (H - padT - padB);
    const iPts = iHist.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
    const ePts = eHist.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
    $('curveSvg').innerHTML = `
      <text x="${padL - 5}" y="${padT + 4}" text-anchor="end" fill="#7d8cb8" font-size="9">${Math.round(maxV)}</text>
      <text x="${padL - 5}" y="${H - padB}" text-anchor="end" fill="#7d8cb8" font-size="9">${Math.round(minV)}</text>
      ${iHist.length > 1 ? `<polyline fill="none" stroke="#4ee0ff" stroke-width="2.3" points="${iPts}"/>` : ''}
      ${eHist.length > 1 ? `<polyline fill="none" stroke="#ffb84d" stroke-width="2.3" points="${ePts}"/>` : ''}
    `;

    const ownerName = (engine.players[h.owner] && engine.players[h.owner].name) || `Player ${h.owner}`;
    $('curveNote').textContent = `${h.dna} (${h.product}, owned by ${ownerName}) · Move: ${fmtSigned(engine.deltaFromOpen(h))}`;
    const me = engine.getActivePlayerId();
    $('yourDefCount').textContent = `${engine.occupiedSlots(me)} / ${engine.config.slots} def`;
    const yours = engine.playerHoldings(me);
    $('holdingsList').innerHTML = yours.map((item) => `
      <div class="holding-row">
        <div><strong>${escHtml(item.name)}</strong> <small style="color:var(--muted)">${escHtml(item.product)} · Intr ${fmt(engine.currentIntrinsic(item))}</small></div>
        <button class="act-btn ghost" data-inspect="${Number(item.id)}" type="button">Chart</button>
      </div>
    `).join('') || `<div class="panel-hint">No strategies held.</div>`;
    $('holdingsList').querySelectorAll('button[data-inspect]').forEach((b) => {
      b.addEventListener('click', () => { selectedHoldingId = Number(b.dataset.inspect); renderCurvesTab(); });
    });
  }

  function renderSwapTab() {
    const me = engine.getActivePlayerId();
    const activeOffers = engine.getOffersForPlayer ? engine.getOffersForPlayer(me) : engine.offers;
    $('offerList').innerHTML = activeOffers.length ? activeOffers.map((o) => {
      const cashLine = o.cashDelta === 0 ? 'Even swap' : (o.cashDelta > 0 ? `Pay ${fmt(o.cashDelta)}` : `Receive +${fmt(Math.abs(o.cashDelta))}`);
      const rem = o.isShieldSwap && o.shieldRemainingMin !== undefined && o.shieldRemainingMin !== null ? Number(o.shieldRemainingMin) : null;
      const fading = rem !== null && rem <= 30;
      const shieldTag = o.isShieldSwap
        ? ` <span class="tag" style="background:rgba(53,226,150,0.15);color:var(--green);${fading ? 'opacity:0.45' : ''}">SHIELD${rem !== null ? ` · ${rem}m` : ''}</span>`
        : (o.category === 'cash_out'
            ? ` <span class="tag" style="background:rgba(206,255,73,0.14);color:var(--lime)">CASH OUT</span>`
            : (o.category === 'weapon_upgrade'
                ? ` <span class="tag" style="background:rgba(78,224,255,0.16);color:#4ee0ff">WEAPON UPGRADE</span>`
                : ''));
      const reasonLine = o.favourReason ? ` · ${escHtml(o.favourReason)}` : '';
      return `
        <div class="offer-row">
          <div>
            <strong>Give ${escHtml(o.giveName)} → ${escHtml(o.getName)}</strong>${shieldTag}
            <div style="font-size:11px;color:var(--muted)">${escHtml(o.counterpartyName)} · ${escHtml(o.getProduct)} · ${escHtml(cashLine)}${reasonLine}</div>
          </div>
          <button class="act-btn" data-offer="${escHtml(o.id)}" type="button">Swap</button>
        </div>
      `;
    }).join('') : `<div class="panel-hint">No active swap offers in this snapshot.</div>`;
    $('offerList').querySelectorAll('button[data-offer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const off = activeOffers.find((o) => o.id === btn.dataset.offer);
        const payload = off ? { offerId: btn.dataset.offer, playerId: me, giveHoldingId: off.giveId, getHoldingId: off.getId } : { offerId: btn.dataset.offer };
        queueAction('swap', payload, off ? off.cashDelta : null);
      });
    });

    $('swapTxCount').textContent = `${engine.swapTransactions.length} swaps`;
    $('swapTxList').innerHTML = engine.swapTransactions.slice(0, 20).map((tx) => `
      <div class="log-entry swap"><span>${escHtml(tx.text || tx.summary)}</span><span class="log-time">${escHtml(tx.clock)}</span></div>
    `).join('') || `<div class="panel-hint">No swap transactions yet.</div>`;

    const defs = engine.playerHoldings(me).filter((h) => h.spent);
    $('resaleList').innerHTML = defs.length ? defs.map((h) => {
      const bid = engine.shieldPrice(h);
      const rem = engine.shieldRemainingMin ? engine.shieldRemainingMin(h) : null;
      const expLbl = rem !== null ? ` · ${rem}m` : '';
      const fading = rem !== null && rem <= 30;
      return `
        <div class="resale-row" style="${fading ? 'opacity:0.48' : ''}">
          <div><strong>${escHtml(h.name)}</strong> <span class="tag" style="background:rgba(53,226,150,0.15);color:var(--green);${fading ? 'opacity:0.5' : ''}">SHIELD${escHtml(expLbl)}</span><div style="font-size:11px;color:var(--muted)">Bid +${fmt(bid)}</div></div>
          <button class="act-btn" data-sell="${Number(h.id)}" type="button">Sell</button>
        </div>
      `;
    }).join('') : `<div class="panel-hint">No spent defensive shields held yet.</div>`;
    $('resaleList').querySelectorAll('button[data-sell]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hid = Number(btn.dataset.sell);
        const h = engine.holdings[hid];
        queueAction('sell_defence', { holdingId: hid }, h ? engine.shieldPrice(h) : null);
      });
    });
  }

  function sortBoardLocal(list, sortBy) {
    const arr = [...list];
    if (sortBy === 'wars_net') return arr.sort((a, b) => (b.warsNet - a.warsNet) || (b.score - a.score) || (a.id - b.id));
    if (sortBy === 'swap_net') return arr.sort((a, b) => (b.swapNet - a.swapNet) || (b.score - a.score) || (a.id - b.id));
    if (sortBy === 'moves') return arr.sort((a, b) => (b.movements - a.movements) || (b.score - a.score) || (a.id - b.id));
    return arr.sort((a, b) => (b.score - a.score) || (a.rank - b.rank) || (a.id - b.id));
  }

  function renderBoardTab() {
    const totalN = engine.serverLiveSync ? engine.serverPlayersTotal : engine.players.length;
    $('standingsTitle').textContent = `${totalN}-Player Ledger`;
    const board = sortBoardLocal(engine.getLeaderboard(), ledgerSortBy);
    const q = ($('playerSearch') ? $('playerSearch').value.trim().toLowerCase() : '');
    // 2026-12-30: Search full 1,000-player roster (not just Top 40 snap.players).
    const visible = q
      ? (engine.searchPlayers
          ? engine.searchPlayers(q, 35, board)
          : board.filter((p) => p.name.toLowerCase().includes(q) || String(p.rank) === q.replace(/^#/, '')).slice(0, 35))
      : board.slice(0, 25);

    const me = engine.getActivePlayerId();
    const pr = engine.getPrizeBreakdown ? engine.getPrizeBreakdown() : null;
    $('ledgerList').innerHTML = visible.map((p) => {
      const occ = engine.occupiedSlots(p.id);
      const col = defColor(occ, engine.config.slots);
      let prizeTag = '';
      if (pr) {
        if (p.rank === 1) prizeTag = ` <span class="tag" style="color:var(--amber);background:rgba(255,184,77,0.14)">#1 ${fmt(pr.firstPrize)}</span>`;
        else if (p.rank === 2) prizeTag = ` <span class="tag" style="color:var(--cyan);background:rgba(78,224,255,0.14)">#2 ${fmt(pr.secondPrize)}</span>`;
        else if (p.rank === 3) prizeTag = ` <span class="tag" style="color:var(--lime);background:rgba(206,255,73,0.14)">#3 ${fmt(pr.thirdPrize)}</span>`;
        else if (pr.refundNextPlacesCount > 0 && p.rank >= pr.refundRankStart && p.rank <= pr.refundRankEnd) {
          prizeTag = ` <span class="tag" style="color:var(--green);background:rgba(53,226,150,0.14)">FEE REFUND</span>`;
        }
      }
      return `
        <div class="ledger-card ${p.id === me ? 'mine' : ''}" data-inspect-player="${Number(p.id)}" style="border-left:3px solid ${col}">
          <div class="ledger-top">
            <div><strong>#${Number(p.rank)} ${escHtml(p.name)}${p.id === me && me !== 0 ? ' (YOU)' : ''}</strong> <span class="tag" style="color:${col};background:rgba(255,255,255,0.06)">${occ}/${engine.config.slots} DEF</span>${prizeTag}</div>
            <strong class="${p.score < 0 ? 'down' : 'up'}" style="font-size:14px">${fmt(p.score)}</strong>
          </div>
          <div class="ledger-grid">
            <div class="ledger-cell"><span>Wars Net</span><strong class="${p.warsNet < p.starting ? 'down' : 'up'}">${fmt(p.warsNet)}</strong></div>
            <div class="ledger-cell"><span>Swap Net</span><strong class="${p.swapNet < 0 ? 'down' : (p.swapNet > 0 ? 'up' : 'flat')}">${fmtSigned(p.swapNet)}</strong></div>
            <div class="ledger-cell"><span>Moves</span><strong class="${p.movements < 0 ? 'down' : 'up'}">${fmtSigned(p.movements)}</strong></div>
            <div class="ledger-cell"><span>Hit Dmg</span><strong class="down">−${fmt(p.hitDamage)}</strong></div>
            <div class="ledger-cell"><span>Total</span><strong>${fmt(p.score)}</strong></div>
          </div>
        </div>
      `;
    }).join('') || `<div class="panel-hint">No players in snapshot yet.</div>`;
    $('ledgerList').querySelectorAll('[data-inspect-player]').forEach((el) => {
      el.addEventListener('click', () => openPlayerLog(Number(el.dataset.inspectPlayer)));
    });

    $('logCount').textContent = `${engine.logs.length} events`;
    $('logList').innerHTML = engine.logs.slice(0, 25).map((l) => `
      <div class="log-entry ${escHtml(l.kind)}"><span>${escHtml(l.text)}</span><span class="log-time">${escHtml(l.clock)}</span></div>
    `).join('');
  }

  function renderPlayerCurves(pid) {
    const box = $('plCurveBox');
    const statsEl = $('plCurveStats');
    if (!box || !engine.getPlayerCurve) return;
    if ($('plCurveWrap')) $('plCurveWrap').hidden = !plCurveVisible;
    if ($('plCurveToggleBtn')) $('plCurveToggleBtn').textContent = plCurveVisible ? 'Hide' : 'Show';
    if (!plCurveVisible) return;

    const c = engine.getPlayerCurve(pid);
    const seriesMeta = [
      { key: 'warsNet', color: '#ceff49', dash: '' },
      { key: 'totalScore', color: '#ffb84d', dash: '4 2' },
      { key: 'swapNet', color: '#ff5c8a', dash: '' },
      { key: 'moves', color: '#4ee0ff', dash: '' }
    ].filter((s) => plVisibleSeries[s.key] && Array.isArray(c[s.key]) && c[s.key].length);

    if (!seriesMeta.length) {
      if (statsEl) statsEl.textContent = 'Select a series';
      box.innerHTML = `<div class="panel-hint" style="text-align:center;padding:24px 0">Select at least one series above.</div>`;
      return;
    }

    const allVals = [];
    seriesMeta.forEach((s) => c[s.key].forEach((v) => { if (Number.isFinite(Number(v))) allVals.push(Number(v)); }));
    const wArr = Array.isArray(c.warsNet) && c.warsNet.length ? c.warsNet : allVals;
    const peak = Math.max(...wArr);
    const low = Math.min(...wArr);
    if (statsEl) statsEl.textContent = `Peak ${fmt(peak)} · Low ${fmt(low)} (${wArr.length} pts)`;

    const W = 330, H = 110, padL = 42, padR = 10, padT = 12, padB = 18;
    let minV = Math.min(...allVals);
    let maxV = Math.max(...allVals);
    if (Math.abs(maxV - minV) < 1) { minV -= 10; maxV += 10; }
    const padV = (maxV - minV) * 0.08;
    minV -= padV; maxV += padV;
    const span = Math.max(1e-6, maxV - minV);
    const len = Math.max(1, ...seriesMeta.map((s) => c[s.key].length));
    const xAt = (i) => padL + (len <= 1 ? 0 : (i / (len - 1)) * (W - padL - padR));
    const yAt = (v) => padT + (1 - (v - minV) / span) * (H - padT - padB);

    const zeroY = (minV <= 0 && maxV >= 0) ? yAt(0) : null;
    const lines = seriesMeta.map((s) => {
      const arr = c[s.key];
      if (arr.length === 1) {
        return `<circle cx="${xAt(0).toFixed(1)}" cy="${yAt(arr[0]).toFixed(1)}" r="3" fill="${s.color}"/>`;
      }
      const pts = arr.map((v, i) => `${xAt(i).toFixed(1)},${yAt(Number(v)).toFixed(1)}`).join(' ');
      const lastX = xAt(arr.length - 1).toFixed(1);
      const lastY = yAt(Number(arr[arr.length - 1])).toFixed(1);
      return `<polyline fill="none" stroke="${s.color}" stroke-width="1.9" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} points="${pts}"/><circle cx="${lastX}" cy="${lastY}" r="2.6" fill="${s.color}"/>`;
    }).join('');

    const times = Array.isArray(c.times) ? c.times : [];
    const t0 = escHtml(times[0] || '00:05');
    const t1 = escHtml(times[times.length - 1] || engine.currentTimeLabel());

    box.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:110px;display:block" role="img" aria-label="Player performance curves">
        ${zeroY !== null ? `<line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W - padR}" y2="${zeroY.toFixed(1)}" stroke="rgba(255,255,255,0.14)" stroke-dasharray="3 3"/>` : ''}
        <text x="${padL - 4}" y="${padT + 4}" text-anchor="end" fill="#7d8cb8" font-size="8.5">${Math.round(maxV)}</text>
        <text x="${padL - 4}" y="${H - padB}" text-anchor="end" fill="#7d8cb8" font-size="8.5">${Math.round(minV)}</text>
        <text x="${padL}" y="${H - 3}" text-anchor="start" fill="#7d8cb8" font-size="8.5">${t0}</text>
        <text x="${W - padR}" y="${H - 3}" text-anchor="end" fill="#7d8cb8" font-size="8.5">${t1}</text>
        ${lines}
      </svg>
    `;
  }

  function openPlayerLog(pid) {
    if (!engine.players[pid] && engine.ensurePlayerFromRoster) {
      engine.ensurePlayerFromRoster(pid);
    }
    const p = engine.players[pid];
    if (!p) return;
    inspectedPlayerId = pid;
    const me = engine.getActivePlayerId();
    const occ = engine.occupiedSlots(pid);
    $('plTitle').textContent = `#${p.rank} ${p.name}`;
    $('plSubtitle').textContent = `DEF ${occ}/${engine.config.slots} · Score ${fmt(p.score)}`;
    if ($('switchPerspectiveBtn')) {
      const isMe = pid === me;
      $('switchPerspectiveBtn').textContent = isMe ? 'Active ("You")' : `Play as #${p.rank}`;
      $('switchPerspectiveBtn').disabled = isMe;
    }
    $('plKpis').innerHTML = `
      <div class="pl-kpi"><span>TOTAL</span><strong class="${p.score < 0 ? 'down' : 'up'}">${fmt(p.score)}</strong></div>
      <div class="pl-kpi"><span>WARS NET</span><strong>${fmt(p.warsNet)}</strong></div>
      <div class="pl-kpi"><span>SWAP NET</span><strong>${fmtSigned(p.swapNet)}</strong></div>
    `;
    renderPlayerCurves(pid);
    const holdings = engine.playerHoldings(pid);
    $('plHoldings').innerHTML = holdings.map((h) => {
      const rem = (h.spent && engine.shieldRemainingMin) ? engine.shieldRemainingMin(h) : null;
      const defTag = h.spent ? (rem !== null ? `DEF · ${rem}m` : 'DEF') : '';
      const fading = rem !== null && rem <= 30;
      return `<span class="pl-hchip" style="${fading ? 'opacity:0.45' : ''}"><strong>${escHtml(h.name)}</strong> ${escHtml(h.product)} · Intr ${fmt(engine.currentIntrinsic(h))} ${escHtml(defTag)}</span>`;
    }).join('') || `<span class="panel-hint">No visible holdings in snapshot.</span>`;
    $('playerLogDialog').showModal();
  }

  function renderOutbox() {
    const list = syncClient.outbox || [];
    const pend = syncClient.getPendingOutbox().length;
    if ($('outboxStatusBadge')) $('outboxStatusBadge').textContent = `${pend} pending · ${list.length} total`;
    if (!$('outboxList')) return;
    $('outboxList').innerHTML = list.length ? list.map((a) => {
      const r = a.receipt;
      const badge = r ? (r.status === 'accepted' ? '✅ ACCEPTED' : '❌ REJECTED') : (a.status === 'submitted' ? '📤 SENT' : '🕒 QUEUED');
      const note = r ? r.reason : `${a.type} · awaiting next batch`;
      return `<div class="log-entry"><span><strong>${badge}</strong> <code>${escHtml(a.action_id)}</code> · ${escHtml(note)}</span><span class="log-time">${escHtml((a.client_ts || '').slice(11, 19))}</span></div>`;
    }).join('') : `<div class="panel-hint">No actions submitted yet.</div>`;
  }

  function _renderAllNow() {
    _renderRaf = null;
    renderHeader();
    if (activeTab === 0) renderArenaTab();
    else if (activeTab === 1) renderCurvesTab();
    else if (activeTab === 2) renderSwapTab();
    else if (activeTab === 3) renderBoardTab();
    if (coachCtrl && coachCtrl.render) coachCtrl.render();
  }

  function renderAll(force = false) {
    if (force) {
      if (_renderRaf) { cancelAnimationFrame(_renderRaf); _renderRaf = null; }
      _renderAllNow();
      return;
    }
    if (!_renderRaf) _renderRaf = requestAnimationFrame(_renderAllNow);
  }

  function formatPublishedAt(isoStr) {
    if (!isoStr) return 'unknown time';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 16).replace('T', ' ');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mi = String(d.getUTCMinutes()).padStart(2, '0');
    return `${d.getUTCFullYear()}-${mm}-${dd} ${hh}:${mi} UTC`;
  }

  function populatePerspectiveSelect() {
    const sel = $('perspectiveSelect');
    if (!sel) return;
    const me = Number(syncClient.cfg.playerId ?? engine.activePlayerId ?? 0);
    const seen = new Set();
    const candidates = [];
    const pushItem = (id, rank, name, score, hCount) => {
      if (seen.has(id)) return;
      seen.add(id);
      candidates.push({ id, rank, name, score, hCount });
    };
    if (engine.players && engine.players[me]) {
      const p = engine.players[me];
      pushItem(p.id, p.rank, p.name, p.score, engine.playerHoldings(p.id).length);
    }
    (engine.getLeaderboard() || []).forEach((p) => {
      if (p) pushItem(p.id, p.rank, p.name, p.score, engine.playerHoldings(p.id).length);
    });
    if (Array.isArray(engine.serverArenaRoster)) {
      for (let i = 0; i < engine.serverArenaRoster.length && candidates.length < 300; i++) {
        const [id, rank, score, , , name] = engine.serverArenaRoster[i];
        pushItem(Number(id), Number(rank), String(name || `Player ${Number(id) + 1}`), Number(score || 0), engine.playerHoldings(Number(id)).length);
      }
    }
    if (engine.players && engine.players[0]) {
      const p0 = engine.players[0];
      pushItem(0, p0.rank, p0.name, p0.score, engine.playerHoldings(0).length);
    }
    candidates.sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.rank - b.rank || a.id - b.id));
    sel.innerHTML = candidates.map((p) => {
      const lbl = `#${p.rank} ${p.name}${p.id === me && p.id !== 0 ? ' (You)' : ''} (${fmt(p.score)}${p.hCount ? ` · ${p.hCount}h` : ''})`;
      return `<option value="${Number(p.id)}" ${p.id === me ? 'selected' : ''}>${escHtml(lbl)}</option>`;
    }).join('');
    sel.value = String(me);
  }

  function switchPerspective(pid) {
    const chosen = engine.setActivePlayer(pid);
    syncClient.saveConfig({ playerId: chosen });
    if (aimedTargetId === chosen) aimedTargetId = null;
    populatePerspectiveSelect();
    renderAll(true);
    const p = engine.players[chosen];
    if (p) showToast(`Perspective switched to #${p.rank} ${p.name} (ID ${chosen})`);
  }

  async function pullStateNow(silent = false) {
    const res = await syncClient.fetchLatestState();
    nextSyncAtMs = Date.now() + Math.max(15, Number(syncClient.cfg.pollIntervalSec || 120)) * 1000;
    if (res.ok && res.state) {
      engine.applyServerLiveState(res.state);
      engine.setActivePlayer(Number(syncClient.cfg.playerId || 0));
      populatePerspectiveSelect();
      const mode = syncClient.getSyncMode(res.state);
      const pubLabel = formatPublishedAt(res.state.published_at || res.state.latest_ts);
      if (res.fromCache) {
        $('syncBadge').textContent = `CACHED · ${pubLabel}`;
        $('syncBadge').className = 'mini-badge';
      } else if (mode === 'view_only') {
        $('syncBadge').textContent = `VIEW-ONLY · ${pubLabel}`;
        $('syncBadge').className = 'mini-badge';
      } else if (mode === 'live_readonly') {
        $('syncBadge').textContent = `LIVE READ-ONLY · ${pubLabel}`;
        $('syncBadge').className = 'mini-badge ok';
      } else {
        $('syncBadge').textContent = `LIVE GIST · ${pubLabel}`;
        $('syncBadge').className = 'mini-badge ok';
      }
      renderAll(true);
      renderOutbox();
      if (res.newReceipts && res.newReceipts.length) {
        const latest = res.newReceipts[0];
        showToast(`${latest.status === 'accepted' ? '✅' : '❌'} ${latest.type}: ${latest.reason}`);
      } else if (!silent) {
        showToast(
          res.fromCache
            ? 'Offline — showing cached snapshot'
            : (mode === 'view_only' ? `View-only snapshot (${pubLabel})` : `Synced batch seq #${res.state.seq} (${pubLabel})`)
        );
      }
    } else {
      $('syncBadge').textContent = 'SYNC ERROR';
      $('syncBadge').className = 'mini-badge offline';
      if (!silent) showToast(`Sync failed: ${res.error || 'state_latest.json unavailable'}`);
    }
  }

  function schedulePoller() {
    if (pollTimer) clearInterval(pollTimer);
    const ms = Math.max(15, Number(syncClient.cfg.pollIntervalSec || 120)) * 1000;
    nextSyncAtMs = Date.now() + ms;
    pollTimer = setInterval(() => pullStateNow(true), ms);
  }

  // Countdown tick for Next Sync indicator
  setInterval(() => {
    if ($('actNextSync')) $('actNextSync').textContent = `${Math.max(0, Math.round((nextSyncAtMs - Date.now()) / 1000))}s`;
  }, 1000);

  // Event bindings
  document.querySelectorAll('.nav-btn').forEach((b) => b.addEventListener('click', () => {
    activeTab = Number(b.dataset.tab);
    document.querySelectorAll('.tab-view').forEach((v) => v.classList.toggle('active', Number(v.dataset.tab) === activeTab));
    document.querySelectorAll('.nav-btn').forEach((x) => x.classList.toggle('active', Number(x.dataset.tab) === activeTab));
    renderAll(true);
  }));
  $('syncNowBtn').addEventListener('click', () => pullStateNow(false));
  $('syncSetupBtn').addEventListener('click', () => {
    populatePerspectiveSelect();
    const f = $('syncForm');
    Object.keys(syncClient.cfg).forEach((k) => { if (f.elements[k]) f.elements[k].value = syncClient.cfg[k] ?? ''; });
    renderOutbox();
    $('syncDialog').showModal();
  });
  if ($('perspectiveBadge')) {
    $('perspectiveBadge').addEventListener('click', () => $('syncSetupBtn').click());
  }
  if ($('switchPerspectiveBtn')) {
    $('switchPerspectiveBtn').addEventListener('click', () => {
      if (inspectedPlayerId !== null) {
        switchPerspective(inspectedPlayerId);
        $('playerLogDialog').close();
      }
    });
  }
  $('closeSyncBtn').addEventListener('click', () => $('syncDialog').close());
  $('syncForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    fd.pollIntervalSec = Math.max(15, Number(fd.pollIntervalSec || 120));
    fd.playerId = Number(fd.playerId || 0);
    syncClient.saveConfig(fd);
    engine.setActivePlayer(fd.playerId);
    if (aimedTargetId === fd.playerId) aimedTargetId = null;
    schedulePoller();
    $('syncDialog').close();
    await pullStateNow(false);
  });
  $('exportOutboxBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(syncClient.outbox, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `strategy_wars_outbox_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('topUpWalletBtn').addEventListener('click', () => {
    const me = engine.getActivePlayerId();
    const avail = engine.availableProfitTopUp ? engine.availableProfitTopUp(me) : 0;
    if (avail > 0) queueAction('topup_activity', { playerId: me, amount: avail });
  });
  $('playerSearch').addEventListener('input', renderBoardTab);
  $('ledgerSortSelect').addEventListener('change', () => { ledgerSortBy = $('ledgerSortSelect').value || 'score'; renderBoardTab(); });
  $('closePlayerLogBtn').addEventListener('click', () => $('playerLogDialog').close());
  if ($('plCurveToggleBtn')) {
    $('plCurveToggleBtn').addEventListener('click', () => {
      plCurveVisible = !plCurveVisible;
      if (inspectedPlayerId !== null) renderPlayerCurves(inspectedPlayerId);
    });
  }
  document.querySelectorAll('#plSeriesToggles .series-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.series;
      plVisibleSeries[k] = !plVisibleSeries[k];
      btn.classList.toggle('active', plVisibleSeries[k]);
      if (inspectedPlayerId !== null) renderPlayerCurves(inspectedPlayerId);
    });
  });
  document.querySelectorAll('#radarFilters .rf-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.rf;
      radarFilters[k] = !radarFilters[k];
      btn.classList.toggle('active', radarFilters[k]);
      renderArenaTab();
    });
  });
  if ($('frameToggle')) {
    $('frameToggle').addEventListener('click', () => {
      const exp = $('deviceStage').classList.toggle('expanded');
      $('frameToggle').textContent = exp ? 'Phone Frame' : 'Expanded View';
    });
  }

  // Expose lightweight hooks for automated E2E verification
  window.__SW_DIST__ = { syncClient, engine, pullStateNow, queueAction, switchPerspective };

  // Restore persisted player perspective immediately before hydrating cached/live state
  engine.setActivePlayer(Number(syncClient.cfg.playerId || 0));

  // Boot: hydrate cached state immediately if offline, then pull latest JSON
  const cached = syncClient.getCachedState();
  if (cached) {
    engine.applyServerLiveState(cached);
    engine.setActivePlayer(Number(syncClient.cfg.playerId || 0));
    populatePerspectiveSelect();
    renderAll(true);
  }
  schedulePoller();
  pullStateNow(true);
})();
