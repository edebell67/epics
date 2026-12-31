/*
 * epics/ep_074_strategy_war/gemini_ep058_replay/replay_engine.js — High-scale configurable N-player (up to 100,000) Strategy Wars Day Replay engine driven by EP058 5-minute strategy series.
 *
 * VERSION HISTORY
 * v2.11.0 · 2026-12-24 04:02 · Added configurable Activity Fee Wallet ("bullets": startingActivityBudget, profitToActivityPct with permanent one-way profit allocation via topUpActivityWallet) and Bottom-tier -> Top-tier tiered attack fee (bottomToTopAttackFee, topTierCutoff, bottomTierPct).
 * v2.10.0 · 2026-12-24 03:14 · Fixed swap valuation (_swapUtility) to price loaded weapons by strike magnitude |delta| with time-to-bell scarcity premium (1.0x -> 1.35x toward gameEndTime; 0.85x if seller has 0 attacks left), and updated Tactical Console Swap card to show exact Pay/Receive cost.
 * v2.9.0 · 2026-12-23 20:57 · Added configurable Trading Game Window (gameStartTime='00:00', gameEndTime='21:00', gameTimezone='Europe/London'), getGameWindowStatus(), strict outside-window trading block on attacks/swaps/shields, clean day-close at gameEndTime, and Live Sync gameWindow hydration.
 * v2.8.0 · 2026-12-23 16:51 · Unified shield buys/sales under the 'swap' activity-pot fee category so all swaps (shield trades & strategy swaps) are counted together as Swaps.
 * v2.7.0 · 2026-12-22 15:11 · Attached intrinsicHistory & exchangeHistory onto hydrated Live Sync holdings (fixing iHist is not iterable crash in renderCurves) and enforced strict Total Score descending ordering on _sortedBoard.
 * v2.6.0 · 2026-12-22 · Populated curveTimes from snap.times in applyServerLiveState() and added setServerPlayerDetail(playerId, detail) so Live Sync Player Complete Log modals display all 4 curves and complete timeline on Desktop & Mobile.
 * v2.5.0 · 2026-12-22 · Stored server arenaRoster & ordered events queue from Live Sync and added getArenaRoster() (up to 1,000 players) for the 3D Solar System Arena.
 * v2.4.0 · 2026-12-22 · Enforced authoritative rules: Shield is always a shield (only deployed/spent strategies count, never drop below 50), Loaded attack = delta <= -minAttack (uncapped intraday move), added buyShield(), timelineHistogram, and getTacticalOptions().
 * v2.3.0 · 2026-12-21 · Added applyServerLiveState(snap) to hydrate engine from the single authoritative server Live Mode session so all Desktop & Mobile UIs display identical synchronized state.
 * v2.2.0 · 2026-12-21 · Added real-time Live Mode (liveMode flag, fastForwardToLatest, appendLiveBars, getAllocatedModels) so configured N players run continuously on live 5-min tradedb snapshots without prematurely closing the day.
 * v2.1.0 · 2026-12-20 · Added Admin Activity Pot fee ledger tracking (activityPotLog + per-category fee counters) and getActivityPotBreakdown() shared by Desktop and Mobile.
 * v2.0.0 · 2026-12-20 · Scaled engine to 100,000 players (300,000 holdings) using shared per-DNA series (zero duplicate history arrays), O(1) swap-offer sampling, sparse player history/curves for >5,000 players, and bounded DB session snapshots.
 * v1.7.0 · 2026-12-20 · Added per-player swapNetCurves and movesCurves alongside warsNetCurves and totalScoreCurves for multi-curve performance charts.
 * v1.6.0 · 2026-12-20 · Added configurable Competitor Info Access Fee (intelFee=0.10 default), unlockedIntel tracking, and unlockCompetitorIntel(targetId) charging fee into the Pot/House split.
 * v1.5.0 · 2026-12-20 · Added per-player intraday performance curve capture (warsNetHistory & totalScoreHistory) on bar 0 and every replay bar, plus getPlayerCurve(playerId) and exportCurvesSnapshot().
 * v1.4.0 · 2026-12-20 · Added configurable potFeeSharePct (default 100%, 0-100%) splitting collected activity fees between potFees and houseFees.
 * v1.3.1 · 2026-12-20 · Added explicit positive-price guard (price > 0) in sellDefence() and clarified DEF BUY log wording so purchase price never appears negative.
 * v1.3.0 · 2026-12-20 · Added unbounded per-player complete activity log (playerHistory) tracking initial random allocation, outgoing/incoming attacks, barter swaps, and defensive resales.
 * v1.2.0 · 2026-12-20 · Scaled engine to support up to 1,000 players with O(N log N) ranking, O(1) per-player holding index, auto-scaled holder capacity for large fields, and delta DB snapshot exports.
 * v1.1.0 · 2026-12-20 · Added ±100 Strategy Swap activation gate (swapTriggerThreshold=100), separate swapTransactions ledger, dual-side warsNet + swapNet = totalScore accounting, and DB snapshot exporters for strategy_wars_db.
 * v1.0.1 · 2026-12-20 · Changed default openingIntrinsic to 100 (configurable) with proportional minAttack/minDefence defaults (50/50) and 1-pt floor so strategies starting at 100 can attack and defend cleanly.
 * v1.0.0 · 2026-12-20 · Initial version: defaults to 10 configurable players, 1,000 starting points per player, random initial DNA allocation, random attack/defence actions, and exact handover ledger on real intraday bars.
 */

(function (global) {
  'use strict';

  const round2 = (n) => Math.round(n * 100) / 100;

  const DEFAULT_CONFIG = {
    playerCount: 10,
    startingPoints: 1000,
    holdingsPerPlayer: 3,
    maxHoldersPerDna: 3,
    attacks: 3,
    slots: 3,
    minAttack: 50,
    minDefence: 50,
    openingPot: 1000,
    potFeeSharePct: 100,
    secondPlacePctOfFirst: 10,
    thirdPlacePctOfSecond: 10,
    refundNextPlacesCount: 50,
    openingIntrinsic: 100,
    swapTriggerThreshold: 100,
    lossWindow: 5,
    deployFee: 0.50,
    swapFee: 0.10,
    acquireFee: 0.25,
    intelFee: 0.10,
    bidPct: 100,
    startingActivityBudget: 50,
    profitToActivityPct: 10,
    bottomToTopAttackFee: 25,
    topTierCutoff: 10,
    bottomTierPct: 50,
    attackTier1MaxRank: 50,
    attackTier1Fee: 100,
    attackTier2MaxRank: 100,
    attackTier2Fee: 50,
    attackTier3MaxRank: 500,
    attackTier3Fee: 30,
    shieldExpiryEnabled: true,
    shieldTier1MaxDepth: 100,
    shieldTier1ExpiryMin: 60,
    shieldTier2MaxDepth: 300,
    shieldTier2ExpiryMin: 120,
    shieldTier3ExpiryMin: 180,
    gameStartTime: '00:00',
    gameEndTime: '21:00',
    gameTimezone: 'Europe/London'
  };

  function hhmmToMin(str, fallback) {
    const s = String(str || '').trim();
    const parts = s.split(':');
    if (parts.length === 2) {
      const h = Number(parts[0]), m = Number(parts[1]);
      if (Number.isFinite(h) && Number.isFinite(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59) return h * 60 + m;
    }
    return fallback;
  }

  const BASE_NAMES = [
    'You', 'Vega', 'Onyx', 'Kite', 'Sol', 'Juno', 'Atlas', 'Nyx', 'Orion', 'Lyra',
    'Apex', 'Rift', 'Pulse', 'Nova', 'Zeph', 'Echo', 'Ceres', 'Draco', 'Mira', 'Talon',
    'Sable', 'Vex', 'Kael', 'Rhea', 'Taro', 'Quin', 'Bram', 'Nori', 'Skye', 'Jett',
    'Corvus', 'Helio', 'Puck', 'Vela', 'Aries', 'Cygni', 'Lumen', 'Faro', 'Zara', 'Dune',
    'Indra', 'Koda', 'Lark', 'Mako', 'Nalo', 'Opal', 'Pyro', 'Roux', 'Sora', 'Tide'
  ];

  const PALETTE = [
    '#ceff49', '#ff5c8a', '#4ee0ff', '#b594ff', '#ffb84d',
    '#35e296', '#ff8b60', '#70a1ff', '#f368e0', '#00d2d3'
  ];

  function shuffle(arr) {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  class EP058ReplayEngine {
    constructor(config = {}) {
      this.config = { ...DEFAULT_CONFIG, ...config };
      this.listeners = new Set();
      this.dayData = null;
      this.players = [];
      this.activePlayerId = 0;
      this.holdings = [];
      this.dnaStates = [];
      this.ownerIndex = [];
      this.logs = [];
      this.swapTransactions = [];
      this.playerHistoryMap = new Map();
      this.curveTimes = [];
      this.sparseCurves = false;
      this.trackedCurves = new Map();
      this.unlockedIntel = new Set();
      this.recentHits = [];
      this.offers = [];
      this.timelineHistogram = [];
      this.barIndex = 0;
      this.finished = false;
      this.liveMode = false;
      this.serverLiveSync = false;
      this.serverSeq = 0;
      this.serverPlayersTotal = 0;
      this.serverClimbers = 0;
      this.serverFallers = 0;
      this.serverArenaRoster = null;
      this.serverEvents = [];
      this.latestTs = null;
      this.pot = this.config.openingPot;
      this.totalFees = 0;
      this.potFees = 0;
      this.houseFees = 0;
      this.activityPotLog = [];
      this.potFeeStats = {
        deploy: { count: 0, fees: 0 },
        swap: { count: 0, fees: 0 },
        resale: { count: 0, fees: 0 },
        intel: { count: 0, fees: 0 }
      };
    }

    onEvent(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    emit(evt) {
      this.listeners.forEach((fn) => fn(evt));
    }

    loadDay(dayData, newConfig = null, opts = {}) {
      if (newConfig) this.config = { ...this.config, ...newConfig };
      this.dayData = dayData;
      this.liveMode = Boolean(opts && opts.liveMode);
      this.serverLiveSync = false;
      this.latestTs = (dayData && (dayData.latest_ts || dayData.latestTs)) || null;
      this.reset();
      if (this.liveMode) this.fastForwardToLatest(opts.autoMode !== false);
    }

    applyServerLiveState(snap) {
      if (!snap || !snap.session_id) return;
      this.liveMode = true;
      this.serverLiveSync = true;
      this.finished = Boolean(snap.finished);
      this.serverGameWindow = snap.gameWindow || null;
      if (this._lastServerSessionId !== snap.session_id) {
        this._lastServerSessionId = snap.session_id;
        this.trackedCurves = new Map();
        this.playerHistoryMap = new Map();
        this._serverHistorySet = new Set();
      }
      this.serverSeq = Number(snap.seq || 0);
      this.latestTs = snap.latest_ts || null;
      this.config = { ...this.config, ...(snap.config || {}) };
      this.dayData = {
        date: snap.date,
        productType: snap.productType,
        metric: snap.metric,
        times: snap.times || [],
        strategies: snap.dnaStates || [],
        source: 'tradedb [LIVE-SYNC]'
      };
      this.barIndex = Number(snap.barIndex || 0);
      this.curveTimes = (snap.times || []).slice(0, this.barIndex + 1);
      this.pot = Number(snap.pot || 0);
      this.totalFees = Number(snap.totalFees || 0);
      this.potFees = Number(snap.potFees || 0);
      this.houseFees = Number(snap.houseFees || 0);
      this.potFeeStats = snap.potFeeStats || this.potFeeStats;
      this.serverPrizeBreakdown = snap.prizeBreakdown || null;
      this.activityPotLog = snap.activityPotLog || [];
      this.logs = snap.logs || [];
      this.swapTransactions = snap.swapTransactions || [];
      this.offers = snap.offers || [];
      this.recentHits = snap.recentHits || [];
      this.timelineHistogram = snap.timelineHistogram || [];
      this.unlockedIntel = new Set(snap.unlockedIntel || []);
      this.serverPlayersTotal = Number(snap.playersTotal || (snap.players ? snap.players.length : 0));
      this.serverClimbers = Number(snap.climbers || 0);
      this.serverFallers = Number(snap.fallers || 0);
      this.serverArenaRoster = Array.isArray(snap.arenaRoster) ? snap.arenaRoster : null;
      this.serverDnaIndex = Array.isArray(snap.dnaIndex) ? snap.dnaIndex : [];
      this.serverRosterHoldings = Array.isArray(snap.rosterHoldings) ? snap.rosterHoldings : [];
      this._hydratedHoldingOwners = new Set();
      this.serverEvents = Array.isArray(snap.events) ? snap.events : [];

      // Build DNA lookup & holding index matching existing renderers
      this.dnaStates = snap.dnaStates || [];
      const dnaMap = new Map();
      this.dnaStates.forEach((ds) => dnaMap.set(ds.dna, ds));

      // Sparse-safe players map indexed by player.id so engine.players[pid] works seamlessly
      const pList = snap.players || [];
      this.players = [];
      this.ownerIndex = [];
      pList.forEach((p) => {
        this.players[p.id] = p;
        this.ownerIndex[p.id] = [];
      });
      this._sortedBoard = [...pList].sort((a, b) => (b.score - a.score) || (a.rank - b.rank) || (a.id - b.id));
      this._ensureActivePlayerHydrated();

      this.holdings = [];
      (snap.holdings || []).forEach((h) => {
        const ds = dnaMap.get(h.dna) || {
          dna: h.dna, name: h.name, strategyName: h.strategyName, product: h.product,
          openingIntrinsic: 100, intrinsicHistory: [100], exchangeHistory: [126], exchangeSpentHistory: [110], lastDelta: 0
        };
        const fullH = {
          ...h,
          dnaState: ds,
          intrinsicHistory: Array.isArray(ds.intrinsicHistory) && ds.intrinsicHistory.length ? ds.intrinsicHistory : [100],
          exchangeHistory: (h.spent ? ds.exchangeSpentHistory : ds.exchangeHistory) || ds.exchangeHistory || [126],
        };
        this.holdings[h.id] = fullH;
        if (!this.ownerIndex[h.owner]) this.ownerIndex[h.owner] = [];
        this.ownerIndex[h.owner].push(fullH);
      });
    }

    fastForwardToLatest(autoMode = true) {
      if (!this.dayData || !this.dayData.times.length) return;
      const maxIdx = this.dayData.times.length - 1;
      while (this.barIndex < maxIdx) {
        this.step(autoMode);
      }
    }

    getAllocatedModels() {
      return (this.dnaStates || []).map((ds) => ds.model || ds.dna);
    }

    appendLiveBars(newTimes, seriesByDna, latestTs = null, autoMode = true) {
      if (!this.dayData || !Array.isArray(newTimes) || !newTimes.length) return 0;
      const c = this.config;
      let added = 0;
      for (let t = 0; t < newTimes.length; t++) {
        const label = newTimes[t];
        if (this.dayData.times.length && label <= this.dayData.times[this.dayData.times.length - 1]) continue;
        this.dayData.times.push(label);
        for (let i = 0; i < this.dnaStates.length; i++) {
          const ds = this.dnaStates[i];
          const vals = seriesByDna && seriesByDna[ds.dna];
          const rawV = (vals && vals[t] !== null && vals[t] !== undefined) ? Number(vals[t]) : null;
          const prevIntr = ds.fullIntrinsic[ds.fullIntrinsic.length - 1];
          const nextIntr = rawV !== null ? round2(c.openingIntrinsic + (rawV - ds.raw0)) : prevIntr;
          ds.fullIntrinsic.push(nextIntr);
        }
        added += 1;
      }
      if (latestTs) this.latestTs = latestTs;
      for (let k = 0; k < added; k++) this.step(autoMode);
      if (added > 0) this.emit({ type: 'live_bars', count: added, latestTs: this.latestTs });
      return added;
    }

    reset(newConfig = null) {
      if (newConfig) this.config = { ...this.config, ...newConfig };
      if (!this.dayData || !this.dayData.strategies.length) return;

      const c = this.config;
      const nPlayers = Math.max(2, Math.min(100000, Math.round(c.playerCount)));
      c.playerCount = nPlayers;

      this.barIndex = 0;
      this.finished = false;
      this.pot = round2(c.openingPot);
      this.totalFees = 0;
      this.potFees = 0;
      this.houseFees = 0;
      this.activityPotLog = [];
      this.potFeeStats = {
        deploy: { count: 0, fees: 0 },
        swap: { count: 0, fees: 0 },
        resale: { count: 0, fees: 0 },
        intel: { count: 0, fees: 0 }
      };
      this.logs = [];
      this.swapTransactions = [];
      this.playerHistoryMap = new Map();
      this.unlockedIntel = new Set();
      this.recentHits = [];
      this.offers = [];
      this.timelineHistogram = [{ bar: 0, clock: (this.dayData.times[0] || '--:--'), hits: 0, swaps: 0 }];

      const startPts = round2(c.startingPoints);
      const startWallet = round2(Math.max(0, Number(c.startingActivityBudget ?? 50)));
      this.players = new Array(nPlayers);
      for (let i = 0; i < nPlayers; i++) {
        this.players[i] = {
          id: i,
          name: i < BASE_NAMES.length ? BASE_NAMES[i] : `Player ${i + 1}`,
          color: PALETTE[i % PALETTE.length],
          starting: startPts,
          movements: 0,
          hitDamage: 0,
          warFees: 0,
          warsNet: startPts,
          swapProceeds: 0,
          swapPaid: 0,
          swapFees: 0,
          swapNet: 0,
          feesPaid: 0,
          activityBalance: startWallet,
          profitAllocatedToActivity: 0,
          score: startPts,
          prevRank: i + 1,
          rank: i + 1,
          rankDelta: 0,
          attacksUsed: 0
        };
      }

      // Build shared per-DNA states once (zero duplicate history arrays across 300,000 holdings)
      const pool = shuffle(this.dayData.strategies);
      this.dnaStates = pool.map((strat) => {
        const raw0 = strat.pnlSeries[0] || 0;
        const fullIntrinsic = strat.pnlSeries.map((v) => round2(c.openingIntrinsic + (v - raw0)));
        const openVal = fullIntrinsic[0];
        return {
          dna: strat.dna,
          model: strat.model || strat.dna,
          raw0,
          name: strat.name,
          strategyName: strat.strategyName,
          product: strat.product,
          productType: strat.productType,
          openingIntrinsic: openVal,
          fullIntrinsic,
          intrinsicHistory: [openVal],
          exchangeHistory: [openVal],
          exchangeSpentHistory: [openVal],
          lastDelta: 0
        };
      });

      const poolLen = this.dnaStates.length;
      const effectiveMaxHolders = Math.max(
        c.maxHoldersPerDna,
        Math.ceil((nPlayers * c.holdingsPerPlayer) / Math.max(1, poolLen))
      );
      const holderCounts = new Int32Array(poolLen);
      const totalExpectedHoldings = nPlayers * Math.min(c.holdingsPerPlayer, poolLen);
      this.holdings = new Array(totalExpectedHoldings);
      this.ownerIndex = new Array(nPlayers);
      let holdingId = 0;

      for (let p = 0; p < nPlayers; p++) {
        const pList = [];
        this.ownerIndex[p] = pList;
        const startOffset = Math.floor(Math.random() * poolLen);
        let picked = 0;
        for (let step = 0; step < poolLen && picked < c.holdingsPerPlayer; step++) {
          const dIdx = (startOffset + step) % poolLen;
          if (holderCounts[dIdx] >= effectiveMaxHolders) continue;
          holderCounts[dIdx]++;
          const ds = this.dnaStates[dIdx];
          const hObj = {
            id: holdingId,
            dnaState: ds,
            dna: ds.dna,
            name: ds.name,
            strategyName: ds.strategyName,
            product: ds.product,
            productType: ds.productType,
            owner: p,
            spent: false,
            fromPlayer: null,
            openingIntrinsic: ds.openingIntrinsic,
            intrinsicHistory: ds.intrinsicHistory,
            exchangeHistory: ds.exchangeHistory
          };
          this.holdings[holdingId++] = hObj;
          pList.push(hObj);
          picked++;
        }
      }
      if (holdingId < this.holdings.length) this.holdings.length = holdingId;

      // Initialize curves: track all players up to 5,000; above 5,000 track You + Top 100 + inspected on-demand
      this.curveTimes = [this.dayData.times[0] || '--:--'];
      this.sparseCurves = nPlayers > 5000;
      this.trackedCurves = new Map();
      const initialTrackCount = this.sparseCurves ? Math.min(nPlayers, 100) : nPlayers;
      for (let i = 0; i < initialTrackCount; i++) {
        this.trackedCurves.set(i, {
          warsNet: [startPts],
          totalScore: [startPts],
          swapNet: [0],
          moves: [0]
        });
      }

      this._refreshRanks(true);
      this._generateOffers();
      const firstClock = this.currentTimeLabel();
      this._addLog(
        'info',
        `Loaded ${this.dayData.date} (${this.dayData.times.length} bars, ${poolLen} DNAs) · ${nPlayers.toLocaleString()} players at ${c.startingPoints} pts · base ${c.openingIntrinsic}.`,
        firstClock
      );
      this.emit({ type: 'reset' });
    }

    totalBars() { return this.dayData ? this.dayData.times.length : 0; }
    currentTimeLabel() {
      if (!this.dayData || !this.dayData.times.length) return '--:--';
      return this.dayData.times[Math.min(this.barIndex, this.dayData.times.length - 1)];
    }

    _calcExchangeValue(hist, idx, spent) {
      const cur = hist[idx];
      const lookbackIdx = Math.max(0, idx - this.config.lossWindow);
      const move = cur - hist[lookbackIdx];
      let premium = 0;
      if (move < 0 && !spent) {
        premium = Math.min(2600, Math.round(Math.abs(move) * 3.1 + (cur >= this.config.minAttack ? 150 : 25)));
      } else if (spent && cur >= this.config.minDefence) {
        premium = Math.round(120 + cur * 0.12);
      } else if (move > 0) {
        premium = Math.round(move * 1.1);
      }
      return Math.max(50, round2(cur + premium));
    }

    currentIntrinsic(h) {
      const hist = h.dnaState.intrinsicHistory;
      return hist[hist.length - 1];
    }

    currentExchange(h) {
      const hist = h.spent ? h.dnaState.exchangeSpentHistory : h.dnaState.exchangeHistory;
      return hist[hist.length - 1];
    }

    deltaFromOpen(h) {
      const openVal = h.openingIntrinsic !== undefined ? h.openingIntrinsic : (h.dnaState ? h.dnaState.openingIntrinsic : this.config.openingIntrinsic);
      return round2(this.currentIntrinsic(h) - openVal);
    }

    isLoaded(h) {
      return Boolean(h && !h.spent && this.deltaFromOpen(h) <= -this.config.minAttack);
    }

    shieldPrice(h) {
      const mag = Math.max(this.config.minDefence || 50, Math.abs(this.deltaFromOpen(h)));
      return round2(Math.max(1, mag * (this.config.bidPct / 100)));
    }

    isDefenceEligible(h) { return Boolean(h && h.spent); }

    isSwapActive(h) {
      return Math.abs(this.deltaFromOpen(h)) > this.config.swapTriggerThreshold;
    }

    _formatPlayerSnap(p) {
      return {
        player_id: p.id,
        player_name: p.name,
        starting_points: p.starting,
        movements: p.movements,
        hit_damage: p.hitDamage,
        war_fees: p.warFees,
        wars_net: p.warsNet,
        swap_proceeds: p.swapProceeds,
        swap_paid: p.swapPaid,
        swap_fees: p.swapFees,
        swap_net: p.swapNet,
        total_score: p.score,
        attacks_used: p.attacksUsed,
        rank: p.rank
      };
    }

    _formatHoldingSnap(h) {
      return {
        holding_id: h.id,
        dna: h.dna,
        strategy_name: h.strategyName,
        product: h.product,
        owner_player_id: h.owner,
        spent: h.spent,
        opening_intrinsic: h.openingIntrinsic,
        current_intrinsic: this.currentIntrinsic(h),
        swap_active: this.isSwapActive(h)
      };
    }

    exportPlayersSnapshot() {
      // For >2,000 players, export You + Top 100 so DB session creation stays <150ms
      if (this.players.length > 2000) {
        const board = this.getLeaderboard().slice(0, 100);
        const list = board.some((p) => p.id === 0) ? board : [this.players[0], ...board];
        return list.map((p) => this._formatPlayerSnap(p));
      }
      return this.players.map((p) => this._formatPlayerSnap(p));
    }

    exportHoldingsSnapshot() {
      if (this.players.length > 2000) {
        const topIds = new Set([0, ...this.getLeaderboard().slice(0, 25).map((p) => p.id)]);
        const out = [];
        topIds.forEach((pid) => {
          this.playerHoldings(pid).forEach((h) => out.push(this._formatHoldingSnap(h)));
        });
        return out;
      }
      return this.holdings.map((h) => this._formatHoldingSnap(h));
    }

    exportDeltaSnapshot(playerIds = [], holdingIds = []) {
      const players = [];
      const seenP = new Set();
      playerIds.forEach((pid) => {
        if (pid !== null && pid !== undefined && !seenP.has(pid) && this.players[pid]) {
          seenP.add(pid);
          players.push(this._formatPlayerSnap(this.players[pid]));
        }
      });
      const holdings = [];
      const seenH = new Set();
      holdingIds.forEach((hid) => {
        if (hid !== null && hid !== undefined && !seenH.has(hid) && this.holdings[hid]) {
          seenH.add(hid);
          holdings.push(this._formatHoldingSnap(this.holdings[hid]));
        }
      });
      return { players, holdings };
    }

    _moveOwner(h, newOwnerId) {
      const oldList = this.ownerIndex[h.owner];
      if (oldList) {
        const idx = oldList.indexOf(h);
        if (idx >= 0) oldList.splice(idx, 1);
      }
      h.owner = newOwnerId;
      if (this.ownerIndex[newOwnerId]) this.ownerIndex[newOwnerId].push(h);
    }

    playerHoldings(playerId) {
      if (this.serverLiveSync && this.serverRosterHoldings && this.serverRosterHoldings.length) {
        if ((!this.ownerIndex || !this.ownerIndex[playerId] || !this.ownerIndex[playerId].length) && (!this._hydratedHoldingOwners || !this._hydratedHoldingOwners.has(playerId))) {
          this._hydrateHoldingsFromRoster(playerId);
        }
      }
      return (this.ownerIndex && this.ownerIndex[playerId]) ? this.ownerIndex[playerId] : [];
    }

    _hydrateHoldingsFromRoster(pid) {
      if (!this._hydratedHoldingOwners) this._hydratedHoldingOwners = new Set();
      this._hydratedHoldingOwners.add(pid);
      if (!Array.isArray(this.serverRosterHoldings) || !this.serverRosterHoldings.length) return;
      if (!Array.isArray(this.serverDnaIndex) || !this.serverDnaIndex.length) return;
      if (!this.ownerIndex) this.ownerIndex = [];
      if (!this.ownerIndex[pid]) this.ownerIndex[pid] = [];
      if (this.ownerIndex[pid].length > 0) return;
      for (let i = 0; i < this.serverRosterHoldings.length; i++) {
        const row = this.serverRosterHoldings[i];
        if (!Array.isArray(row) || Number(row[1]) !== pid) continue;
        const hid = Number(row[0]);
        const dRow = this.serverDnaIndex[Number(row[2])];
        if (!dRow) continue;
        const [dna, name, product, openIntr, curIntr] = dRow;
        const spent = Boolean(row[3]);
        const shRem = row.length >= 5 && row[4] !== null && row[4] !== undefined ? Number(row[4]) : null;
        const ds = {
          dna: String(dna),
          name: String(name || dna),
          strategyName: String(name || dna),
          product: String(product || 'multi'),
          openingIntrinsic: Number(openIntr ?? 100),
          intrinsicHistory: [Number(openIntr ?? 100), Number(curIntr ?? 100)],
          exchangeHistory: [Number(curIntr ?? 100)],
          exchangeSpentHistory: [Number(curIntr ?? 100)],
          lastDelta: 0
        };
        const fullH = {
          id: hid,
          dna: ds.dna,
          name: ds.name,
          strategyName: ds.strategyName,
          product: ds.product,
          owner: pid,
          spent,
          expired: false,
          shieldRemainingMin: shRem,
          openingIntrinsic: ds.openingIntrinsic,
          dnaState: ds,
          intrinsicHistory: ds.intrinsicHistory,
          exchangeHistory: ds.exchangeHistory
        };
        this.holdings[hid] = fullH;
        this.ownerIndex[pid].push(fullH);
      }
    }

    recentMove(h) {
      const hist = h.dnaState.intrinsicHistory;
      const prevIdx = Math.max(0, hist.length - 1 - this.config.lossWindow);
      return round2(hist[hist.length - 1] - hist[prevIdx]);
    }

    occupiedSlots(playerId) {
      const list = this.playerHoldings(playerId);
      if (!list.length && this.players && this.players[playerId] && this.players[playerId].fromRosterStub) {
        return Math.min(this.config.slots, Number(this.players[playerId].rosterShields || 0));
      }
      let count = 0;
      for (let i = 0; i < list.length; i++) if (this.isDefenceEligible(list[i])) count++;
      return Math.min(this.config.slots, count);
    }
    openSlots(playerId) { return Math.max(0, this.config.slots - this.occupiedSlots(playerId)); }
    ownsDna(playerId, dna) {
      const list = this.playerHoldings(playerId);
      for (let i = 0; i < list.length; i++) if (list[i].dna === dna) return true;
      return false;
    }

    attackBlockReason(holding, targetId) {
      const p = this.players[holding.owner];
      if (!p) return 'Missing player';
      if (this.finished) return 'Day closed';
      if (p.attacksUsed >= this.config.attacks) return 'No attacks left';
      if (holding.spent) return 'Already a shield';
      const delta = this.deltaFromOpen(holding);
      if (delta > -this.config.minAttack) return `Needs ≤ −${this.config.minAttack}`;
      if (targetId !== null && targetId !== undefined) {
        if (targetId === holding.owner) return 'Self';
        if (this.occupiedSlots(targetId) >= this.config.slots) return 'Fully shielded (3/3)';
        if (this.ownsDna(targetId, holding.dna)) return 'Rival holds DNA';
      }
      return '';
    }

    _bumpTimeline(kind) {
      if (!this.timelineHistogram.length || this.timelineHistogram[this.timelineHistogram.length - 1].bar !== this.barIndex) {
        this.timelineHistogram.push({ bar: this.barIndex, clock: this.currentTimeLabel(), hits: 0, swaps: 0 });
      }
      const cur = this.timelineHistogram[this.timelineHistogram.length - 1];
      if (kind === 'hit') cur.hits += 1;
      else cur.swaps += 1;
    }

    estimateRankForScore(score) {
      const board = this.getLeaderboard();
      if (!board.length) return 1;
      for (let i = 0; i < board.length; i++) {
        if (score >= board[i].score) return board[i].rank;
      }
      return (board[board.length - 1].rank || board.length) + 1;
    }

    getGameWindowStatus() {
      if (this.serverLiveSync && this.serverGameWindow) return this.serverGameWindow;
      const startTime = String(this.config.gameStartTime || '00:00');
      const endTime = String(this.config.gameEndTime || '21:00');
      const timezone = String(this.config.gameTimezone || 'Europe/London');
      const clock = this.currentTimeLabel();
      if (this.finished) {
        return {
          open: false, startTime, endTime, timezone, currentTime: clock,
          reason: `Trading closed — game window ${startTime}–${endTime} ${timezone} ended.`
        };
      }
      const startM = hhmmToMin(startTime, 0);
      const endM = hhmmToMin(endTime, 21 * 60);
      const curM = hhmmToMin(clock, startM);
      const inWin = endM > startM ? (curM >= startM && curM < endM) : (curM >= startM || curM < endM);
      return {
        open: inWin, startTime, endTime, timezone, currentTime: clock,
        reason: inWin ? '' : `Trading closed — game window is ${startTime}–${endTime} ${timezone} (bar ${clock}).`
      };
    }

    buyShield(holdingId = null) {
      const gw = this.getGameWindowStatus();
      if (!gw.open) return { ok: false, reason: gw.reason };
      if (this.finished) return { ok: false, reason: 'Day closed' };
      if (this.openSlots(0) <= 0) return { ok: false, reason: 'All shield slots full' };
      let h = (holdingId !== null && holdingId !== undefined) ? this.holdings[holdingId] : null;
      if (!h) {
        const allH = this.holdings.filter((x) => x && x.spent && x.owner !== 0 && !this.ownsDna(0, x.dna));
        allH.sort((a, b) => this.shieldPrice(a) - this.shieldPrice(b));
        h = allH[0] || null;
      }
      if (!h || !h.spent || h.owner === 0) return { ok: false, reason: 'No deployed shield available to buy' };
      if (this.ownsDna(0, h.dna)) return { ok: false, reason: 'You already hold this DNA' };

      const sellerId = h.owner;
      const seller = this.players[sellerId];
      const buyer = this.players[0];
      const price = this.shieldPrice(h);
      const sellerFee = round2(this.config.swapFee);
      const buyerFee = round2(this.config.swapFee + this.config.acquireFee);

      seller.swapProceeds = round2(seller.swapProceeds + price);
      this.recomputeScore(seller);
      this._chargeFee(sellerId, sellerFee, 'swap', 'swap', `Shield swap sale (${h.name} → ${buyer.name})`);

      buyer.swapPaid = round2(buyer.swapPaid + price);
      this.recomputeScore(buyer);
      this._chargeFee(0, buyerFee, 'swap', 'swap', `Shield swap buy (${h.name} from ${seller.name})`);

      const triggerDelta = this.deltaFromOpen(h);
      this._moveOwner(h, 0);
      this._refreshRanks();
      this._generateOffers();
      this._bumpTimeline('swap');

      const msg = `You bought shield ${h.name} from ${seller.name} for ${price} pts (fee ${buyerFee.toFixed(2)})`;
      const tx = {
        txType: 'defence_resale', clock: this.currentTimeLabel(), bar: this.barIndex,
        fromPlayerId: sellerId, toPlayerId: 0, giveHoldingId: h.id, giveDna: h.dna,
        getHoldingId: null, getDna: null, triggerDelta, cashDelta: -price,
        fromFee: sellerFee, toFee: buyerFee, text: msg
      };
      this.swapTransactions.unshift(tx);
      if (this.swapTransactions.length > 80) this.swapTransactions.pop();
      this._recordPlayerEvent(0, 'swap', 'SHIELD BUY', msg);
      this._recordPlayerEvent(sellerId, 'swap', 'SHIELD SALE', `Sold shield ${h.name} to You for ${price} pts (fee ${sellerFee.toFixed(2)})`);
      this.emit({ type: 'sale', sellerId, buyerId: 0, price, net: round2(price - sellerFee), holding: h, tx, text: msg });
      return { ok: true, price, holding: h, tx, text: msg };
    }

    // 2026-12-30: Unified roster stub hydrator for active player perspective & full 1,000-player search.
    ensurePlayerFromRoster(pid) {
      const targetId = Number(pid);
      if (!Number.isFinite(targetId) || targetId < 0) return null;
      if (this.players && this.players[targetId]) return this.players[targetId];
      if (!Array.isArray(this.serverArenaRoster)) return null;
      const row = this.serverArenaRoster.find((r) => Array.isArray(r) && Number(r[0]) === targetId);
      if (!row) return null;
      const [id, rank, score, sh, arm, name] = row;
      const stub = {
        id: Number(id),
        name: String(name || `Player ${Number(id) + 1}`),
        rank: Number(rank || 1),
        rankDelta: 0,
        score: Number(score || 0),
        warsNet: Number(score || 0),
        swapNet: 0,
        starting: Number(this.config.startingPoints || 1),
        movements: 0,
        hitDamage: 0,
        attacksUsed: 0,
        feesPaid: 0,
        warFees: 0,
        swapFees: 0,
        activityBalance: Number(this.config.startingActivityBudget ?? 50),
        rosterShields: Number(sh || 0),
        rosterArm: Number(arm || 0),
        fromRosterStub: true
      };
      if (!this.players) this.players = [];
      this.players[stub.id] = stub;
      if (!this.ownerIndex) this.ownerIndex = [];
      if (!this.ownerIndex[stub.id]) this.ownerIndex[stub.id] = [];
      return stub;
    }

    _ensureActivePlayerHydrated() {
      const pid = Number(this.activePlayerId ?? 0);
      const stub = this.ensurePlayerFromRoster(pid);
      if (stub && this._sortedBoard && !this._sortedBoard.some((p) => p.id === stub.id)) {
        this._sortedBoard.push(stub);
      }
    }

    getActivePlayerId() {
      const pid = Number(this.activePlayerId ?? 0);
      if (Number.isFinite(pid) && pid >= 0) {
        if (!this.players || !this.players[pid]) this._ensureActivePlayerHydrated();
        if (this.players && this.players[pid]) return pid;
      }
      return 0;
    }

    setActivePlayer(playerId) {
      const pid = Math.max(0, Math.floor(Number(playerId || 0)));
      this.activePlayerId = Number.isFinite(pid) ? pid : 0;
      this._ensureActivePlayerHydrated();
      return this.activePlayerId;
    }

    getOffersForPlayer(playerId = null, limit = 6) {
      const me = playerId !== null && playerId !== undefined ? Number(playerId) : this.getActivePlayerId();
      if (me === 0 && Array.isArray(this.offers) && this.offers.length) return this.offers;
      const owned = this.playerHoldings(me);
      const unspent = owned.filter((h) => h && !h.spent && !h.expired);
      if (!unspent.length) return [];

      const p = this.players[me];
      const maxAtk = Number(this.config.attacks || 3);
      const hasAtkLeft = !p || (Number(p.attacksUsed || 0) < maxAtk);
      const hasOpenSlot = this.openSlots(me) > 0;
      const minAtk = Number(this.config.minAttack || 50);
      const thresh = Number(this.config.swapTriggerThreshold || 100);
      const fee = round2(Number(this.config.swapFee || 0.1) + Number(this.config.acquireFee || 0.25));

      const utilOf = (delta, spent) => (!spent && delta <= -minAtk) ? round2(Math.abs(delta)) : round2(Math.max(0, delta));
      const sortedUnspent = [...unspent].sort((a, b) => (utilOf(this.deltaFromOpen(a), false) - utilOf(this.deltaFromOpen(b), false)) || (Math.abs(this.deltaFromOpen(a)) - Math.abs(this.deltaFromOpen(b))));
      const weakestGive = sortedUnspent[0];
      const strongestGive = sortedUnspent[sortedUnspent.length - 1];
      const weakDelta = this.deltaFromOpen(weakestGive);
      const weakUtil = utilOf(weakDelta, false);
      const strongDelta = this.deltaFromOpen(strongestGive);
      const strongUtil = utilOf(strongDelta, false);
      const strongActive = Math.abs(strongDelta) > thresh;
      const myDnas = new Set(owned.map((h) => h.dna));

      const rosterMap = new Map();
      if (Array.isArray(this.serverArenaRoster)) {
        for (let i = 0; i < this.serverArenaRoster.length; i++) {
          const r = this.serverArenaRoster[i];
          if (Array.isArray(r)) rosterMap.set(Number(r[0]), String(r[5] || `Player ${Number(r[0]) + 1}`));
        }
      }

      const upgrades = [];
      const cashouts = [];
      const shields = [];

      const mkOffer = (giveH, getId, getOwner, getName, getProduct, tDelta, category, tag, reason, cashDelta, remMin = null) => ({
        id: `persp_${me}_${giveH.id}_${getId}`,
        playerId: me,
        counterpartyId: getOwner,
        counterpartyName: (this.players[getOwner] && this.players[getOwner].name) || rosterMap.get(getOwner) || `Player ${getOwner + 1}`,
        giveId: giveH.id,
        giveName: giveH.name,
        getId,
        getName,
        getProduct,
        isShieldSwap: category === 'shield_barter',
        shieldRemainingMin: remMin,
        triggerDelta: tDelta,
        cashDelta,
        fee,
        feeYou: fee,
        category,
        favourTag: tag,
        favourReason: reason
      });

      const considerCandidate = (getId, getOwner, dna, getName, getProduct, spent, tDelta, remMin) => {
        if (getOwner < 0 || getOwner === me || myDnas.has(dna)) return;
        if (spent) {
          if (!hasOpenSlot) return;
          const price = round2(Math.max(1, Math.max(Number(this.config.minDefence || 50), Math.abs(tDelta)) * (Number(this.config.bidPct || 100) / 100)));
          const cashDelta = round2(price - weakUtil);
          const freshBonus = (remMin === null || remMin > 30) ? 200 : 0;
          const remBonus = remMin !== null ? remMin * 0.5 : 60;
          const score = freshBonus + remBonus - cashDelta * 0.5;
          const reason = remMin !== null ? `${remMin}m shield` : 'Active shield';
          shields.push([score, mkOffer(weakestGive, getId, getOwner, getName, getProduct, tDelta, 'shield_barter', 'SHIELD', reason, cashDelta, remMin)]);
          return;
        }
        const tUtil = utilOf(tDelta, false);
        const tActive = Math.abs(tDelta) > thresh;
        if (hasAtkLeft && tActive && tDelta <= -minAtk && Math.abs(tDelta) > Math.abs(weakDelta) && tUtil > weakUtil) {
          const gain = Math.abs(tDelta) - Math.abs(weakDelta);
          const cashDelta = round2(tUtil - weakUtil);
          const score = gain * 0.6 + (gain / Math.max(1, Math.abs(cashDelta))) * 120;
          upgrades.push([score, mkOffer(weakestGive, getId, getOwner, getName, getProduct, tDelta, 'weapon_upgrade', 'WEAPON UPGRADE', `+${Math.round(gain)} strike`, cashDelta)]);
        }
        if (strongActive) {
          const cashDelta = round2(tUtil - strongUtil);
          if (cashDelta < -fee) {
            const netCash = Math.abs(cashDelta) - fee;
            const score = netCash * (hasAtkLeft ? 1.0 : 1.6);
            cashouts.push([score, mkOffer(strongestGive, getId, getOwner, getName, getProduct, strongDelta, 'cash_out', 'CASH OUT', `Receive +${Math.round(netCash)} net`, cashDelta)]);
          }
        }
      };

      if (Array.isArray(this.serverRosterHoldings) && this.serverRosterHoldings.length && Array.isArray(this.serverDnaIndex) && this.serverDnaIndex.length) {
        for (let i = 0; i < this.serverRosterHoldings.length; i++) {
          const row = this.serverRosterHoldings[i];
          if (!Array.isArray(row) || row.length < 4) continue;
          const dRow = this.serverDnaIndex[Number(row[2])];
          if (!dRow) continue;
          const shRem = row.length >= 5 && row[4] !== null && row[4] !== undefined ? Number(row[4]) : null;
          considerCandidate(Number(row[0]), Number(row[1]), String(dRow[0]), String(dRow[1]), String(dRow[2]), Boolean(row[3]), Number(dRow[5] || 0), shRem);
        }
      } else {
        for (let i = 0; i < this.holdings.length; i++) {
          const h = this.holdings[i];
          if (!h || h.expired) continue;
          considerCandidate(h.id, h.owner, h.dna, h.name, h.product, Boolean(h.spent), this.deltaFromOpen(h), h.spent ? this.shieldRemainingMin(h) : null);
        }
      }

      upgrades.sort((a, b) => b[0] - a[0]);
      cashouts.sort((a, b) => b[0] - a[0]);
      shields.sort((a, b) => b[0] - a[0]);

      const picked = [];
      const usedGet = new Set();
      const take = (bucket, maxTake) => {
        let taken = 0;
        for (let i = 0; i < bucket.length && picked.length < limit && taken < maxTake; i++) {
          const off = bucket[i][1];
          if (usedGet.has(off.getId)) continue;
          usedGet.add(off.getId);
          picked.push(off);
          taken++;
        }
      };

      if (!hasAtkLeft) {
        take(cashouts, 3);
        take(shields, 2);
      } else {
        take(upgrades, 3);
        take(shields, 2);
        take(cashouts, 2);
      }
      if (picked.length < limit) {
        const rest = [...upgrades, ...cashouts, ...shields].sort((a, b) => b[0] - a[0]);
        take(rest, limit - picked.length);
      }
      return picked;
    }

    getTacticalOptions(aimedTargetId = null) {
      const me = this.getActivePlayerId();
      const you = this.players[me];
      if (!you) return null;
      const board = this.getLeaderboard();
      const leader = board[0] || you;
      const yours = this.playerHoldings(me);
      const occ = this.occupiedSlots(me);
      const open = this.openSlots(me);
      const remAtk = Math.max(0, this.config.attacks - you.attacksUsed);

      let maxMarketShot = 0;
      let loadedCount = 0;
      const allH = this.holdings.filter(Boolean);
      for (let i = 0; i < allH.length; i++) {
        const hh = allH[i];
        if (!hh.spent && this.deltaFromOpen(hh) <= -this.config.minAttack) {
          loadedCount += 1;
          const mag = Math.abs(this.deltaFromOpen(hh));
          if (mag > maxMarketShot) maxMarketShot = mag;
        }
      }

      const myLoaded = yours.filter((h) => this.isLoaded(h)).sort((a, b) => this.deltaFromOpen(a) - this.deltaFromOpen(b));
      const bestShot = myLoaded[0] || null;
      let target = (aimedTargetId !== null && aimedTargetId !== undefined && aimedTargetId !== me) ? this.players[aimedTargetId] : null;
      if (!target || this.occupiedSlots(target.id) >= this.config.slots) {
        target = board.find((p) => p.id !== me && this.occupiedSlots(p.id) < this.config.slots) || null;
      }
      let attackOpt = { available: false, title: 'Attack a rival', desc: bestShot ? 'All visible rivals are currently 3/3 shielded.' : `No Loaded strategy yet (needs ≤ −${this.config.minAttack} from open).`, cta: 'Not armed' };
      if (bestShot && target && remAtk > 0 && this.attackBlockReason(bestShot, target.id) === '') {
        const dmg = round2(Math.abs(this.deltaFromOpen(bestShot)));
        const projRank = this.estimateRankForScore(round2(target.score - dmg));
        const atkFee = this.getAttackFee(me, target.id);
        const walletBal = Number(you.activityBalance ?? this.config.startingActivityBudget ?? 50);
        const canAfford = walletBal >= atkFee;
        const tierTag = atkFee > this.config.deployFee ? ' (Top-tier fee)' : '';
        attackOpt = {
          available: canAfford, holdingId: bestShot.id, targetId: target.id, damage: dmg,
          title: `Attack ${target.name}`,
          desc: canAfford
            ? `Your ${bestShot.name} is ${this.deltaFromOpen(bestShot)}. Fire it and ${target.name} falls from #${target.rank} to ~#${projRank}. Fee ${atkFee.toFixed(2)}${tierTag}. They gain a shield.`
            : `Need ${atkFee.toFixed(2)} activity fee${tierTag} (wallet has ${walletBal.toFixed(2)}) — allocate profit to top up bullets.`,
          cta: canAfford ? `Fire −${Math.round(dmg)}` : 'No bullets'
        };
      }

      const buyable = allH.filter((h) => h.spent && h.owner !== me && !this.ownsDna(me, h.dna))
        .sort((a, b) => this.shieldPrice(a) - this.shieldPrice(b));
      const cheapestShield = buyable[0] || null;
      let buyOpt = { available: false, title: 'Buy a shield', desc: open <= 0 ? 'You are already fully shielded (3/3).' : 'No deployed shields available on the market yet.', cta: open <= 0 ? 'Full 3/3' : 'None live' };
      if (open > 0 && cheapestShield) {
        const price = this.shieldPrice(cheapestShield);
        const projRank = this.estimateRankForScore(round2(you.score - price - this.config.swapFee - this.config.acquireFee));
        buyOpt = {
          available: true, holdingId: cheapestShield.id, price,
          title: 'Buy a shield',
          desc: `Costs ${price} pts and moves you from #${you.rank} to ~#${projRank}. ${open === 1 ? 'Leaves you fully shielded.' : `Fills slot ${occ + 1}/${this.config.slots}.`} It can still move.`,
          cta: `Buy for ${Math.round(price)}`
        };
      }

      const myShields = yours.filter((h) => h.spent).sort((a, b) => this.shieldPrice(b) - this.shieldPrice(a));
      const bestSell = myShields[0] || null;
      let sellOpt = { available: false, title: 'Sell a shield', desc: 'You hold no deployed shields yet. Only strategies received from attacks are shields.', cta: 'No shields' };
      if (bestSell) {
        const price = this.shieldPrice(bestSell);
        const projRank = this.estimateRankForScore(round2(you.score + price - this.config.swapFee));
        sellOpt = {
          available: true, holdingId: bestSell.id, price,
          title: 'Sell a shield',
          desc: `Get back +${price} pts and move from #${you.rank} to ~#${projRank}. Opens a slot, so you can take another hit.`,
          cta: `Sell for ${Math.round(price)}`
        };
      }

      const activeOffers = this.getOffersForPlayer(me);
      const bestOffer = activeOffers[0] || null;
      let swapOpt = { available: false, title: 'Swap for ammunition', desc: `Swap unlocks once a strategy exceeds ±${this.config.swapTriggerThreshold} from open.`, cta: 'Swap locked' };
      if (bestOffer) {
        const giveH = this.holdings[bestOffer.giveId];
        const getH = this.holdings[bestOffer.getId];
        const gD = giveH ? this.deltaFromOpen(giveH) : 0;
        const tD = getH ? this.deltaFromOpen(getH) : bestOffer.triggerDelta;
        const cd = Number(bestOffer.cashDelta || 0);
        const priceNote = cd > 0 ? `Pay ${Math.round(cd)}` : (cd < 0 ? `Receive +${Math.round(Math.abs(cd))}` : 'Even swap');
        swapOpt = {
          available: true, offerId: bestOffer.id,
          title: 'Swap for ammunition',
          desc: `Trade ${bestOffer.giveName} (${gD >= 0 ? '+' : ''}${Math.round(gD)}) for ${bestOffer.getName} (${tD >= 0 ? '+' : ''}${Math.round(tD)}) with ${bestOffer.counterpartyName} · ${priceNote}.`,
          cta: cd > 0 ? `Swap (Pay ${Math.round(cd)})` : 'Swap'
        };
      }

      return {
        you, leader, behindLeader: round2(Math.max(0, leader.score - you.score)),
        remAtk, occ, open, maxMarketShot: round2(maxMarketShot), loadedCount,
        attackOpt, buyOpt, sellOpt, swapOpt
      };
    }

    recomputeScore(p) {
      const alloc = Number(p.profitAllocatedToActivity || 0);
      p.warsNet = round2(p.starting + p.movements - p.hitDamage - p.warFees - alloc);
      p.swapNet = round2(p.swapProceeds - p.swapPaid - p.swapFees);
      p.feesPaid = round2(p.warFees + p.swapFees);
      p.score = round2(p.warsNet + p.swapNet);
    }

    getAttackFee(attackerId, targetId) {
      const baseFee = round2(Math.max(0, Number(this.config.deployFee || 0.5)));
      const tgt = this.players[targetId];
      if (tgt) {
        const tRank = Number(tgt.rank || 999999);
        const t1Rank = Math.max(1, Number(this.config.attackTier1MaxRank || 50));
        const t2Rank = Math.max(t1Rank, Number(this.config.attackTier2MaxRank || 100));
        const t3Rank = Math.max(t2Rank, Number(this.config.attackTier3MaxRank || 500));
        if (tRank <= t1Rank) return Math.max(baseFee, round2(Math.max(0, Number(this.config.attackTier1Fee ?? 100))));
        if (tRank <= t2Rank) return Math.max(baseFee, round2(Math.max(0, Number(this.config.attackTier2Fee ?? 50))));
        if (tRank <= t3Rank) return Math.max(baseFee, round2(Math.max(0, Number(this.config.attackTier3Fee ?? 30))));
      }
      return baseFee;
    }

    getShieldExpiryMin(depth) {
      const d = Math.abs(Number(depth || 0));
      const t1Max = Math.max(1, Number(this.config.shieldTier1MaxDepth ?? 100));
      const t2Max = Math.max(t1Max, Number(this.config.shieldTier2MaxDepth ?? 300));
      if (d <= t1Max) return Math.max(5, Math.round(Number(this.config.shieldTier1ExpiryMin ?? 60)));
      if (d <= t2Max) return Math.max(5, Math.round(Number(this.config.shieldTier2ExpiryMin ?? 120)));
      return Math.max(5, Math.round(Number(this.config.shieldTier3ExpiryMin ?? 180)));
    }

    shieldRemainingMin(h) {
      if (!h || !h.spent || this.config.shieldExpiryEnabled === false) return null;
      if (h.shieldRemainingMin !== undefined && h.shieldRemainingMin !== null) return Math.max(0, Number(h.shieldRemainingMin));
      if (h.shieldExpiryBar === undefined || h.shieldExpiryBar === null) return null;
      return Math.max(0, (Number(h.shieldExpiryBar) - Number(this.barIndex || 0)) * 5);
    }

    _expireShields() {
      if (this.config.shieldExpiryEnabled === false) return 0;
      let count = 0;
      for (let i = 0; i < this.holdings.length; i++) {
        const h = this.holdings[i];
        if (!h || !h.spent || h.shieldExpiryBar === undefined || h.shieldExpiryBar === null) continue;
        if (this.barIndex >= h.shieldExpiryBar) {
          const oid = h.owner;
          if (this.ownerIndex && this.ownerIndex[oid]) {
            const idx = this.ownerIndex[oid].indexOf(h);
            if (idx >= 0) this.ownerIndex[oid].splice(idx, 1);
          }
          h.spent = false;
          h.expired = true;
          h.owner = -1;
          count += 1;
          if (oid >= 0 && this.players[oid]) {
            this._recordPlayerEvent(oid, 'war', 'SHIELD EXPIRED', `Shield ${h.name} expired after ${h.shieldExpiryMin || 60}m — slot reopened`);
          }
        }
      }
      return count;
    }

    availableProfitTopUp(playerId = 0) {
      const p = this.players[playerId];
      if (!p) return 0;
      const pct = Math.max(0, Math.min(100, Number(this.config.profitToActivityPct ?? 10)));
      if (pct <= 0) return 0;
      const alloc = Number(p.profitAllocatedToActivity || 0);
      const netProfit = Math.max(0, Number(p.score) - Number(p.starting));
      const maxTotal = round2((netProfit + alloc) * (pct / 100));
      return round2(Math.max(0, Math.min(netProfit, maxTotal - alloc)));
    }

    _ensureActivityBalance(playerId, fee, allowAutoTopUp = false) {
      const needFee = round2(Math.max(0, fee));
      if (needFee <= 0) return { ok: true };
      const p = this.players[playerId];
      if (!p) return { ok: false, reason: 'Player not found' };
      let bal = Number(p.activityBalance ?? this.config.startingActivityBudget ?? 50);
      if (bal < needFee && allowAutoTopUp) {
        const avail = this.availableProfitTopUp(playerId);
        const need = round2(needFee - bal);
        if (avail >= need && need > 0) {
          p.profitAllocatedToActivity = round2(Number(p.profitAllocatedToActivity || 0) + need);
          p.activityBalance = round2(bal + need);
          this.recomputeScore(p);
          bal = p.activityBalance;
        }
      }
      if (bal < needFee) {
        return { ok: false, reason: `Insufficient activity fee wallet (need ${needFee.toFixed(2)}, have ${bal.toFixed(2)}) — allocate profit to top up bullets` };
      }
      return { ok: true };
    }

    topUpActivityWallet(playerId = 0, amount = null) {
      const p = this.players[playerId];
      if (!p) return { ok: false, reason: 'Player not found' };
      const avail = this.availableProfitTopUp(playerId);
      if (avail <= 0) return { ok: false, reason: 'No profit available to allocate to your Activity Wallet' };
      const req = amount === null || amount === undefined ? avail : round2(Number(amount));
      if (!Number.isFinite(req) || req <= 0 || req > avail + 0.01) {
        return { ok: false, reason: `Top-up must be between 0.01 and ${avail.toFixed(2)}` };
      }
      const amt = Math.min(req, avail);
      p.profitAllocatedToActivity = round2(Number(p.profitAllocatedToActivity || 0) + amt);
      p.activityBalance = round2(Number(p.activityBalance ?? 0) + amt);
      this.recomputeScore(p);
      this._refreshRanks();
      const msg = `${p.name} permanently allocated ${amt.toFixed(2)} profit to Activity Wallet (balance ${p.activityBalance.toFixed(2)})`;
      this._addLog('info', msg);
      this._recordPlayerEvent(playerId, 'war', 'WALLET', this.currentTimeLabel(), this.barIndex, msg);
      this.emit({ type: 'topup_activity', playerId, amount: amt, activityBalance: p.activityBalance, text: msg });
      return { ok: true, amount: amt, activityBalance: p.activityBalance, text: msg };
    }

    _chargeFee(playerId, amount, side = 'war', category = null, detail = '') {
      const fee = round2(amount);
      if (fee <= 0) return;
      const p = this.players[playerId];
      p.activityBalance = round2(Math.max(0, Number(p.activityBalance ?? this.config.startingActivityBudget ?? 50) - fee));
      if (side === 'swap') p.swapFees = round2(p.swapFees + fee);
      else p.warFees = round2(p.warFees + fee);
      this.recomputeScore(p);
      this.totalFees = round2(this.totalFees + fee);
      const pct = Math.max(0, Math.min(100, Number(this.config.potFeeSharePct ?? 100)));
      const prevPotFees = this.potFees;
      this.potFees = round2(this.totalFees * (pct / 100));
      this.houseFees = round2(this.totalFees - this.potFees);
      this.pot = round2(this.config.openingPot + this.potFees);
      const potCredit = round2(this.potFees - prevPotFees);
      const houseCredit = round2(fee - potCredit);
      const cat = category || (side === 'swap' ? 'swap' : 'deploy');
      if (this.potFeeStats[cat]) {
        this.potFeeStats[cat].count += 1;
        this.potFeeStats[cat].fees = round2(this.potFeeStats[cat].fees + fee);
      }
      this.activityPotLog.unshift({
        clock: this.currentTimeLabel(),
        bar: this.barIndex,
        playerId,
        playerName: p ? p.name : `Player ${playerId + 1}`,
        category: cat,
        fee,
        potCredit,
        houseCredit,
        potAfter: this.pot,
        detail: detail || cat
      });
      if (this.activityPotLog.length > 400) this.activityPotLog.pop();
    }

    getPrizeBreakdown() {
      if (this.serverLiveSync && this.serverPrizeBreakdown) return this.serverPrizeBreakdown;
      const board = this.getLeaderboard();
      const firstPrize = round2(Number(this.pot || 0));
      const secondPct = Math.max(0, Number(this.config.secondPlacePctOfFirst ?? 10));
      const thirdPct = Math.max(0, Number(this.config.thirdPlacePctOfSecond ?? 10));
      const refundPlaces = Math.max(0, Math.round(Number(this.config.refundNextPlacesCount ?? 50)));
      const secondPrize = round2(firstPrize * (secondPct / 100));
      const thirdPrize = round2(secondPrize * (thirdPct / 100));
      const refundSlice = refundPlaces > 0 ? board.slice(3, 3 + refundPlaces) : [];
      const refundTotal = round2(refundSlice.reduce((s, p) => s + Math.max(0, Number(p.feesPaid || 0)), 0));
      const houseFees = round2(Number(this.houseFees || 0));
      const housePayoutsTotal = round2(secondPrize + thirdPrize + refundTotal);
      const houseNet = round2(houseFees - housePayoutsTotal);
      const pinfo = (idx, prize) => (board[idx] ? { rank: idx + 1, id: board[idx].id, name: board[idx].name, score: board[idx].score, prize } : null);
      return {
        fundingMode: 'house_funded',
        firstPrize,
        secondPctOfFirst: secondPct,
        secondPrize,
        thirdPctOfSecond: thirdPct,
        thirdPrize,
        refundNextPlacesCount: refundPlaces,
        refundRankStart: refundPlaces > 0 ? 4 : null,
        refundRankEnd: refundPlaces > 0 ? (3 + refundPlaces) : null,
        refundEligibleCount: refundSlice.length,
        refundTotal,
        houseFees,
        housePayoutsTotal,
        houseNet,
        firstPlayer: pinfo(0, firstPrize),
        secondPlayer: pinfo(1, secondPrize),
        thirdPlayer: pinfo(2, thirdPrize)
      };
    }

    getActivityPotBreakdown() {
      const pct = Math.max(0, Math.min(100, Number(this.config.potFeeSharePct ?? 100)));
      const leader = this.getLeaderInfo();
      return {
        openingPot: round2(this.config.openingPot),
        pot: this.pot,
        totalFees: this.totalFees,
        potFees: this.potFees,
        houseFees: this.houseFees,
        potFeeSharePct: pct,
        houseFeeSharePct: round2(100 - pct),
        prizeBreakdown: this.getPrizeBreakdown(),
        leaderText: !leader.leaders.length
          ? '—'
          : (leader.tied
            ? `Tied: ${leader.leaders.slice(0, 2).map((p) => p.name).join(' & ')} (${leader.score})`
            : `${leader.leaders[0].name} (${leader.score})`),
        categories: {
          deploy: { ...this.potFeeStats.deploy },
          swap: { ...this.potFeeStats.swap },
          resale: { ...this.potFeeStats.resale },
          intel: { ...this.potFeeStats.intel }
        },
        entries: this.activityPotLog
      };
    }

    _refreshRanks(initial = false) {
      const sorted = [...this.players].sort((a, b) => b.score - a.score || a.id - b.id);
      let curRank = 1;
      for (let idx = 0; idx < sorted.length; idx++) {
        const p = sorted[idx];
        if (idx > 0 && p.score < sorted[idx - 1].score) curRank = idx + 1;
        p.rankDelta = initial ? 0 : (p.prevRank - curRank);
        p.prevRank = curRank;
        p.rank = curRank;
        p.orderIndex = idx;
      }
      this._sortedBoard = sorted;
    }

    getLeaderboard() { return this._sortedBoard || this.players; }

    searchPlayers(query, limit = 40, baseBoard = null) {
      const q = String(query || '').trim().toLowerCase();
      const board = Array.isArray(baseBoard) ? baseBoard : this.getLeaderboard();
      if (!q) return board.slice(0, limit);
      const rawRank = q.startsWith('#') ? q.slice(1).trim() : q;
      const rankNum = rawRank !== '' && /^\d+$/.test(rawRank) ? Number(rawRank) : NaN;
      const results = [];
      const seen = new Set();

      for (let i = 0; i < board.length; i++) {
        const p = board[i];
        if (!p || seen.has(p.id)) continue;
        const nameLower = String(p.name || '').toLowerCase();
        if (nameLower.includes(q) || (Number.isFinite(rankNum) && Number(p.rank) === rankNum)) {
          seen.add(p.id);
          results.push(p);
        }
      }

      if (Array.isArray(this.serverArenaRoster)) {
        for (let i = 0; i < this.serverArenaRoster.length; i++) {
          const row = this.serverArenaRoster[i];
          if (!Array.isArray(row)) continue;
          const id = Number(row[0]);
          if (!Number.isFinite(id) || seen.has(id)) continue;
          const rank = Number(row[1] || 0);
          const nameStr = String(row[5] || `Player ${id + 1}`);
          if (nameStr.toLowerCase().includes(q) || (Number.isFinite(rankNum) && rank === rankNum)) {
            const p = this.ensurePlayerFromRoster(id);
            if (p) {
              seen.add(id);
              results.push(p);
            }
          }
        }
      }

      results.sort((a, b) => (Number(a.rank || 0) - Number(b.rank || 0)) || (Number(a.id || 0) - Number(b.id || 0)));
      return results.slice(0, limit);
    }

    getArenaRoster(maxCount = 1000) {
      if (this.serverLiveSync && this.serverArenaRoster && this.serverArenaRoster.length) {
        return this.serverArenaRoster;
      }
      const board = this.getLeaderboard();
      const slice = board.slice(0, maxCount);
      if (this.players[0] && !slice.some((p) => p.id === 0)) slice.unshift(this.players[0]);
      const minAtk = Number(this.config.minAttack || 50);
      const maxAtk = Number(this.config.attacks || 3);
      return slice.map((p) => {
        const owned = this.playerHoldings(p.id);
        const sh = this.occupiedSlots(p.id);
        let arm = 0;
        if (p.attacksUsed < maxAtk) {
          for (let i = 0; i < owned.length; i++) {
            const h = owned[i];
            if (!h.spent) {
              const d = this.deltaFromOpen(h);
              if (d <= -minAtk && d < arm) arm = d;
            }
          }
        }
        const shRem = owned.filter((h) => h.spent).slice(0, this.config.slots || 3).map((h) => this.shieldRemainingMin(h));
        return [p.id, p.rank, p.score, sh, arm, p.name, shRem];
      });
    }

    getLeaderInfo() {
      const board = this.getLeaderboard();
      if (!board.length) return { tied: false, leaders: [], score: 0 };
      const topScore = board[0].score;
      const tied = [];
      for (let i = 0; i < board.length && board[i].score === topScore; i++) tied.push(board[i]);
      return { tied: tied.length > 1, leaders: tied, score: topScore };
    }

    getActivityMetrics() {
      const now = Date.now();
      this.recentHits = this.recentHits.filter((h) => now - h.ts <= 5000);
      const lastHit = this.recentHits.length ? this.recentHits[this.recentHits.length - 1] : null;
      if (this.serverLiveSync) {
        return {
          players: this.serverPlayersTotal || this.players.filter(Boolean).length,
          liveHits: this.recentHits.length,
          climbers: this.serverClimbers,
          fallers: this.serverFallers,
          lastHitValue: lastHit ? lastHit.damage : null
        };
      }
      let climbers = 0, fallers = 0;
      for (let i = 0; i < this.players.length; i++) {
        const d = this.players[i].rankDelta;
        if (d > 0) climbers++;
        else if (d < 0) fallers++;
      }
      return {
        players: this.players.length,
        liveHits: this.recentHits.length,
        climbers,
        fallers,
        lastHitValue: lastHit ? lastHit.damage : null
      };
    }

    _recordPlayerEvent(playerId, category, badge, clock, bar, text) {
      let arr = this.playerHistoryMap.get(playerId);
      if (!arr) {
        arr = [];
        this.playerHistoryMap.set(playerId, arr);
      }
      arr.push({ category, badge, clock, bar, text });
    }

    isIntelUnlocked(targetPlayerId) {
      return targetPlayerId === 0 || (this.unlockedIntel && this.unlockedIntel.has(targetPlayerId));
    }

    unlockCompetitorIntel(targetPlayerId) {
      if (targetPlayerId === 0) return { ok: true, already: true };
      const target = this.players[targetPlayerId];
      if (!target) return { ok: false, reason: 'Player not found' };
      if (this.unlockedIntel.has(targetPlayerId)) return { ok: true, already: true };

      const fee = round2(Math.max(0, Number(this.config.intelFee ?? 0.10)));
      this._chargeFee(0, fee, 'war', 'intel', `Competitor intel (${target.name})`);
      this.unlockedIntel.add(targetPlayerId);
      this._ensureCurveTracked(targetPlayerId);
      this._refreshRanks();

      const msg = `You unlocked competitor intel for ${target.name} (curve & details · fee ${fee.toFixed(2)})`;
      this._addLog('info', msg);
      this._recordPlayerEvent(0, 'war', 'INTEL', this.currentTimeLabel(), this.barIndex, msg);
      this.emit({ type: 'intel_unlock', buyerId: 0, targetId: targetPlayerId, fee, text: msg });
      return { ok: true, fee, text: msg };
    }

    getPlayerHistory(playerId) {
      const p = this.players[playerId];
      if (!p) return [];
      const startClock = (this.dayData && this.dayData.times[0]) ? this.dayData.times[0] : '--:--';
      const owned = this.playerHoldings(playerId);
      const allocLine = {
        category: 'war',
        badge: 'ALLOC',
        clock: startClock,
        bar: 0,
        text: `Allocated ${owned.length} strategies (${owned.map((x) => `${x.name} ${x.product}`).join(', ')}) · Starting ${p.starting} pts`
      };
      if (this.serverLiveSync && this._serverHistorySet && this._serverHistorySet.has(playerId)) {
        return this.playerHistoryMap.get(playerId) || [];
      }
      const events = this.playerHistoryMap.get(playerId) || [];
      return [allocLine, ...events];
    }

    setServerPlayerDetail(playerId, detail) {
      if (!detail) return;
      if (detail.curve && Array.isArray(detail.curve.times) && detail.curve.times.length) {
        this.curveTimes = detail.curve.times;
        this.trackedCurves.set(playerId, {
          warsNet: detail.curve.warsNet || [],
          totalScore: detail.curve.totalScore || [],
          swapNet: detail.curve.swapNet || [],
          moves: detail.curve.moves || []
        });
      }
      if (Array.isArray(detail.history)) {
        if (!this._serverHistorySet) this._serverHistorySet = new Set();
        this._serverHistorySet.add(playerId);
        this.playerHistoryMap.set(playerId, detail.history);
      }
    }

    _ensureCurveTracked(playerId) {
      if (this.trackedCurves.has(playerId)) return this.trackedCurves.get(playerId);
      const p = this.players[playerId];
      if (!p) return null;
      // Reconstruct curve cleanly from bar 0..barIndex for newly inspected player in >5k mode
      const len = this.curveTimes.length;
      const owned = this.playerHoldings(playerId);
      const warsNet = new Array(len);
      const totalScore = new Array(len);
      const swapNet = new Array(len);
      const moves = new Array(len);
      for (let t = 0; t < len; t++) {
        let mv = 0;
        for (let k = 0; k < owned.length; k++) {
          const ds = owned[k].dnaState;
          mv += (ds.intrinsicHistory[t] ?? ds.openingIntrinsic) - ds.openingIntrinsic;
        }
        mv = round2(mv);
        moves[t] = t === len - 1 ? p.movements : mv;
        warsNet[t] = t === len - 1 ? p.warsNet : round2(p.starting + mv);
        swapNet[t] = t === len - 1 ? p.swapNet : 0;
        totalScore[t] = t === len - 1 ? p.score : round2(warsNet[t] + swapNet[t]);
      }
      const entry = { warsNet, totalScore, swapNet, moves };
      this.trackedCurves.set(playerId, entry);
      return entry;
    }

    getPlayerCurve(playerId) {
      const entry = this._ensureCurveTracked(playerId);
      if (!entry) return { times: [], warsNet: [], totalScore: [], swapNet: [], moves: [] };
      return {
        times: this.curveTimes,
        warsNet: entry.warsNet,
        totalScore: entry.totalScore,
        swapNet: entry.swapNet,
        moves: entry.moves
      };
    }

    exportCurvesSnapshot(playerIds = null) {
      const ids = Array.isArray(playerIds)
        ? playerIds
        : [...this.trackedCurves.keys()].slice(0, 100);
      return ids.map((pid) => {
        const c = this.getPlayerCurve(pid);
        return {
          player_id: pid,
          times: c.times,
          wars_net: c.warsNet,
          total_score: c.totalScore,
          swap_net: c.swapNet,
          moves: c.moves
        };
      });
    }

    _recordBarCurves() {
      this.curveTimes.push(this.currentTimeLabel());
      this.trackedCurves.forEach((entry, pid) => {
        const p = this.players[pid];
        if (!p) return;
        entry.warsNet.push(p.warsNet);
        entry.totalScore.push(p.score);
        entry.swapNet.push(p.swapNet);
        entry.moves.push(p.movements);
      });
    }

    _addLog(kind, text, clockOverride = null) {
      this.logs.unshift({ kind, text, clock: clockOverride || this.currentTimeLabel(), bar: this.barIndex });
      if (this.logs.length > 100) this.logs.pop();
    }

    executeAttack(holdingId, targetId) {
      const gw = this.getGameWindowStatus();
      if (!gw.open) return { ok: false, reason: gw.reason };
      const h = this.holdings[holdingId];
      if (!h) return { ok: false, reason: 'Missing holding' };
      const reason = this.attackBlockReason(h, targetId);
      if (reason) return { ok: false, reason };

      const attackerId = h.owner;
      const attacker = this.players[attackerId];
      const target = this.players[targetId];
      const damage = round2(Math.abs(this.deltaFromOpen(h)));
      const atkFee = this.getAttackFee(attackerId, targetId);
      const chk = this._ensureActivityBalance(attackerId, atkFee, attackerId !== 0);
      if (!chk.ok) return chk;

      this._chargeFee(attackerId, atkFee, 'war', 'deploy', `Attack deploy (${h.name} → ${target.name})`);
      attacker.attacksUsed += 1;

      target.hitDamage = round2(target.hitDamage + damage);
      this.recomputeScore(target);

      this._moveOwner(h, targetId);
      h.spent = true;
      h.fromPlayer = attackerId;
      const expMin = this.getShieldExpiryMin(damage);
      h.shieldCreatedBar = this.barIndex;
      h.shieldExpiryMin = expMin;
      h.shieldExpiryBar = this.barIndex + Math.max(1, Math.round(expMin / 5));

      this.recentHits.push({ ts: Date.now(), attacker: attackerId, target: targetId, damage, dna: h.name });
      this._bumpTimeline('hit');
      this._refreshRanks();
      this._generateOffers();

      const msg = `${attacker.name} attacked ${target.name} with ${h.name} (${h.product}) for −${damage} (fee ${this.config.deployFee.toFixed(2)})`;
      this._addLog('attack', msg);
      this._recordPlayerEvent(attackerId, 'war', 'OUT ATK', this.currentTimeLabel(), this.barIndex, `Attacked ${target.name} with ${h.name} (${h.product}) · Target hit −${damage} · Your deploy fee −${this.config.deployFee.toFixed(2)}`);
      this._recordPlayerEvent(targetId, 'war', 'IN HIT', this.currentTimeLabel(), this.barIndex, `Hit by ${attacker.name} with ${h.name} (${h.product}) · Immediate damage −${damage} · Received spent defence`);
      this.emit({ type: 'attack', attackerId, targetId, damage, holding: h, text: msg });
      return { ok: true, damage, holding: h, text: msg };
    }

    sellDefence(holdingId) {
      const gw = this.getGameWindowStatus();
      if (!gw.open) return { ok: false, reason: gw.reason };
      const h = this.holdings[holdingId];
      if (!h || !h.spent || this.finished) return { ok: false, reason: 'Not sellable' };

      const sellerId = h.owner;
      const seller = this.players[sellerId];
      const n = this.players.length;
      let buyer = null;
      for (let tries = 0; tries < 20; tries++) {
        const bid = Math.floor(Math.random() * n);
        if (bid !== sellerId && !this.ownsDna(bid, h.dna)) { buyer = this.players[bid]; break; }
      }
      if (!buyer) return { ok: false, reason: 'No eligible buyer' };

      const price = this.shieldPrice(h);
      if (!Number.isFinite(price) || price <= 0) return { ok: false, reason: 'Purchase price must be positive' };
      const sellerFee = round2(this.config.swapFee);
      const buyerFee = round2(this.config.swapFee + this.config.acquireFee);

      seller.swapProceeds = round2(seller.swapProceeds + price);
      this.recomputeScore(seller);
      this._chargeFee(sellerId, sellerFee, 'swap', 'swap', `Shield swap sale (${h.name} → ${buyer.name})`);

      buyer.swapPaid = round2(buyer.swapPaid + price);
      this.recomputeScore(buyer);
      this._chargeFee(buyer.id, buyerFee, 'swap', 'swap', `Shield swap buy (${h.name} from ${seller.name})`);

      const triggerDelta = this.deltaFromOpen(h);
      this._moveOwner(h, buyer.id);
      this._bumpTimeline('swap');
      this._refreshRanks();
      this._generateOffers();

      const net = round2(price - sellerFee);
      const msg = `${seller.name} sold defence ${h.name} to ${buyer.name} for ${price} pts (net +${net}; slot reopened)`;
      const tx = {
        txType: 'defence_resale',
        clock: this.currentTimeLabel(),
        bar: this.barIndex,
        fromPlayerId: sellerId,
        toPlayerId: buyer.id,
        giveHoldingId: h.id,
        giveDna: h.dna,
        getHoldingId: null,
        getDna: null,
        triggerDelta,
        cashDelta: -price,
        fromFee: sellerFee,
        toFee: buyerFee,
        text: msg
      };
      this.swapTransactions.unshift(tx);
      if (this.swapTransactions.length > 80) this.swapTransactions.pop();
      this._recordPlayerEvent(sellerId, 'swap', 'DEF SALE', tx.clock, tx.bar, `Sold defence ${h.name} to ${buyer.name} for ${price} pts (fee ${sellerFee.toFixed(2)}, net +${net}; slot reopened)`);
      this._recordPlayerEvent(buyer.id, 'swap', 'DEF BUY', tx.clock, tx.bar, `Bought defence ${h.name} from ${seller.name} for ${price} pts (fee ${buyerFee.toFixed(2)})`);
      this.emit({ type: 'sale', sellerId, buyerId: buyer.id, price, net, holding: h, tx, text: msg });
      return { ok: true, price, net, tx, text: msg };
    }

    executeOffer(offerId) {
      const gw = this.getGameWindowStatus();
      if (!gw.open) return { ok: false, reason: gw.reason };
      const offer = this.offers.find((o) => o.id === offerId);
      if (!offer || this.finished) return { ok: false, reason: 'Offer expired' };

      const giveH = this.holdings[offer.giveId];
      const getH = this.holdings[offer.getId];
      if (!giveH || !getH || giveH.owner !== 0 || getH.owner !== offer.counterpartyId) {
        this._generateOffers();
        return { ok: false, reason: 'Ownership changed — refreshed offers' };
      }

      const triggerDelta = this.isSwapActive(getH) ? this.deltaFromOpen(getH) : this.deltaFromOpen(giveH);
      if (Math.abs(triggerDelta) <= this.config.swapTriggerThreshold) {
        this._generateOffers();
        return { ok: false, reason: `Swap locked: strategy must exceed +/-${this.config.swapTriggerThreshold}` };
      }

      const you = this.players[0];
      const rival = this.players[offer.counterpartyId];
      const fee = round2(this.config.swapFee + this.config.acquireFee);

      if (offer.cashDelta > 0) {
        you.swapPaid = round2(you.swapPaid + offer.cashDelta);
        rival.swapProceeds = round2(rival.swapProceeds + offer.cashDelta);
      } else if (offer.cashDelta < 0) {
        const amt = Math.abs(offer.cashDelta);
        you.swapProceeds = round2(you.swapProceeds + amt);
        rival.swapPaid = round2(rival.swapPaid + amt);
      }
      this.recomputeScore(you);
      this.recomputeScore(rival);
      this._chargeFee(0, fee, 'swap', 'swap', `Strategy swap (${giveH.name} ↔ ${getH.name})`);
      this._chargeFee(rival.id, fee, 'swap', 'swap', `Strategy swap (${getH.name} ↔ ${giveH.name})`);

      this._moveOwner(giveH, rival.id);
      this._moveOwner(getH, 0);

      this._refreshRanks();
      this._generateOffers();

      const cashStr = offer.cashDelta === 0
        ? 'even barter'
        : (offer.cashDelta > 0 ? `paid ${offer.cashDelta}` : `received +${Math.abs(offer.cashDelta)}`);
      const msg = `You swapped ${giveH.name} → ${getH.name} with ${rival.name} (trigger ${triggerDelta > 0 ? '+' : ''}${triggerDelta}, ${cashStr}, fee ${fee.toFixed(2)})`;
      const tx = {
        txType: 'barter_swap',
        clock: this.currentTimeLabel(),
        bar: this.barIndex,
        fromPlayerId: 0,
        toPlayerId: rival.id,
        giveHoldingId: giveH.id,
        giveDna: giveH.dna,
        getHoldingId: getH.id,
        getDna: getH.dna,
        triggerDelta,
        cashDelta: offer.cashDelta,
        fromFee: fee,
        toFee: fee,
        text: msg
      };
      this.swapTransactions.unshift(tx);
      if (this.swapTransactions.length > 80) this.swapTransactions.pop();
      this._recordPlayerEvent(0, 'swap', 'SWAP', tx.clock, tx.bar, msg);
      this._recordPlayerEvent(rival.id, 'swap', 'SWAP', tx.clock, tx.bar, `Swapped ${getH.name} → ${giveH.name} with You (trigger ${triggerDelta > 0 ? '+' : ''}${triggerDelta}, fee ${fee.toFixed(2)})`);
      this.emit({ type: 'swap', fromId: 0, toId: rival.id, giveH, getH, cashDelta: offer.cashDelta, tx, text: msg });
      return { ok: true, tx, text: msg };
    }

    _swapUtility(h, isSellerOffer = false) {
      const delta = this.deltaFromOpen(h);
      const minAtk = Number(this.config.minAttack || 50);
      if (!h.spent && delta <= -minAtk) {
        const basePower = Math.abs(delta);
        let mult = 1.0;
        if (isSellerOffer) {
          const owner = this.players[h.owner];
          if (owner && owner.attacksUsed >= this.config.attacks) {
            mult = 0.85;
          } else {
            const startM = hhmmToMin(this.config.gameStartTime, 0);
            const endM = hhmmToMin(this.config.gameEndTime, 21 * 60);
            const curM = hhmmToMin(this.currentTimeLabel(), startM);
            const span = Math.max(60, endM - startM);
            const prog = Math.max(0, Math.min(1, (curM - startM) / span));
            mult = 1.0 + 0.35 * (prog * prog);
          }
        }
        return round2(basePower * mult);
      }
      return round2(Math.max(0, delta));
    }

    _generateOffers() {
      const yours = this.playerHoldings(0);
      const totalH = this.holdings.length;
      if (!yours.length || !totalH) { this.offers = []; return; }

      // O(1) bounded sampling across holdings so 300,000 holdings never slow down offer refresh
      const picks = [];
      const usedTargets = new Set();
      const sampleCount = Math.min(totalH, 80);
      for (let s = 0; s < sampleCount && picks.length < 3; s++) {
        const idx = totalH <= 80 ? s : Math.floor(Math.random() * totalH);
        const getH = this.holdings[idx];
        if (!getH || getH.owner === 0 || usedTargets.has(getH.id)) continue;
        if (this.ownsDna(0, getH.dna) || !this.isSwapActive(getH)) continue;
        const giveH = yours[picks.length % yours.length];
        if (!giveH || this.ownsDna(getH.owner, giveH.dna)) continue;
        usedTargets.add(getH.id);
        const diff = round2(this._swapUtility(getH, true) - this._swapUtility(giveH, false));
        picks.push({
          id: `off_${this.barIndex}_${picks.length}_${getH.id}`,
          counterpartyId: getH.owner,
          counterpartyName: this.players[getH.owner].name,
          giveId: giveH.id,
          giveName: giveH.name,
          getId: getH.id,
          getName: getH.name,
          getProduct: getH.product,
          triggerDelta: this.deltaFromOpen(getH),
          getLosing: this.recentMove(getH) < 0 && !getH.spent,
          cashDelta: diff,
          feeYou: round2(this.config.swapFee + this.config.acquireFee)
        });
      }
      this.offers = picks;
    }

    step(autoMode = true) {
      if (this.finished || !this.dayData) return;
      const maxIdx = this.dayData.times.length - 1;
      if (this.barIndex >= maxIdx) {
        if (!this.liveMode) this._closeDay();
        return;
      }

      const nextClock = this.dayData.times[this.barIndex + 1] || '00:00';
      const nextM = hhmmToMin(nextClock, 0);
      const startM = hhmmToMin(this.config.gameStartTime, 0);
      const endM = hhmmToMin(this.config.gameEndTime, 21 * 60);
      if (endM > startM && nextM >= endM) {
        this._closeDay();
        return;
      }
      const inBarWindow = endM > startM ? (nextM >= startM && nextM < endM) : (nextM >= startM || nextM < endM);

      this.barIndex += 1;
      this._expireShields();

      // 1. Advance the K (~36-200) unique DNA states once: O(K)
      const bIdx = this.barIndex;
      for (let i = 0; i < this.dnaStates.length; i++) {
        const ds = this.dnaStates[i];
        const prev = ds.intrinsicHistory[ds.intrinsicHistory.length - 1];
        const next = ds.fullIntrinsic[bIdx];
        ds.lastDelta = round2(next - prev);
        ds.intrinsicHistory.push(next);
        const lastIdx = ds.intrinsicHistory.length - 1;
        ds.exchangeHistory.push(this._calcExchangeValue(ds.intrinsicHistory, lastIdx, false));
        ds.exchangeSpentHistory.push(this._calcExchangeValue(ds.intrinsicHistory, lastIdx, true));
      }

      // 2. Accrue each holding's delta once to its current owner: tight O(H) loop
      const holdings = this.holdings;
      const players = this.players;
      for (let i = 0; i < holdings.length; i++) {
        const h = holdings[i];
        const d = h.dnaState.lastDelta;
        if (d !== 0 && h.owner >= 0 && players[h.owner]) players[h.owner].movements += d;
      }

      // 3. Recompute player scores in tight O(N) loop
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        p.movements = round2(p.movements);
        p.warsNet = round2(p.starting + p.movements - p.hitDamage - p.warFees);
        p.swapNet = round2(p.swapProceeds - p.swapPaid - p.swapFees);
        p.score = round2(p.warsNet + p.swapNet);
      }

      this._refreshRanks();
      if (inBarWindow) this._runRandomPlayerActions(autoMode);
      this._recordBarCurves();

      if (this.barIndex % 4 === 0) this._generateOffers();

      if (this.barIndex >= maxIdx && !this.liveMode) this._closeDay();
      else this.emit({ type: 'tick' });
    }

    _runRandomPlayerActions(includePlayerZero) {
      const n = this.players.length;
      const maxActionsPerBar = Math.max(1, Math.min(16, Math.ceil(n / 25)));
      let actionsThisBar = 0;
      const attempts = Math.min(n, maxActionsPerBar * 6);

      for (let a = 0; a < attempts && actionsThisBar < maxActionsPerBar; a++) {
        const pid = Math.floor(Math.random() * n);
        if (!includePlayerZero && pid === 0) continue;

        const owned = this.playerHoldings(pid);
        if (!owned.length) continue;

        const eligibleAttacks = owned.filter((h) => this.attackBlockReason(h, null) === '');
        const spentDefences = owned.filter((h) => h.spent);

        const preferAttack = eligibleAttacks.length && (!spentDefences.length || Math.random() < 0.72);
        if (preferAttack) {
          const chosenHolding = eligibleAttacks[Math.floor(Math.random() * eligibleAttacks.length)];
          for (let tries = 0; tries < 12; tries++) {
            const tid = Math.floor(Math.random() * n);
            if (tid === pid) continue;
            if (this.attackBlockReason(chosenHolding, tid) === '') {
              this.executeAttack(chosenHolding.id, tid);
              actionsThisBar += 1;
              break;
            }
          }
        } else if (spentDefences.length && Math.random() < 0.35) {
          const chosenDef = spentDefences[Math.floor(Math.random() * spentDefences.length)];
          const res = this.sellDefence(chosenDef.id);
          if (res.ok) actionsThisBar += 1;
        }
      }
    }

    _closeDay() {
      this.finished = true;
      const leader = this.getLeaderInfo();
      const closeMsg = leader.tied
        ? `Day ${this.dayData.date} closed in a TIE (${leader.leaders.slice(0, 3).map((l) => l.name).join(' & ')} at ${leader.score}) — Pot ${this.pot.toFixed(2)} held.`
        : `Day ${this.dayData.date} closed! ${leader.leaders[0].name} wins the ${this.pot.toFixed(2)} pot with ${leader.score} pts.`;
      this._addLog('info', closeMsg);
      this.emit({ type: 'finish', text: closeMsg });
    }
  }

  global.EP058ReplayEngine = EP058ReplayEngine;
  global.EP058_REPLAY_DEFAULTS = DEFAULT_CONFIG;
})(window);
