/*
 * epics/ep_074_strategy_war/gemini_ep058_replay/coach_narrative.js — Shared floating "Ask Me" trader coach & rules narrator (synced 1:1 across Desktop & Mobile).
 *
 * VERSION HISTORY
 * v1.0.1 · 2026-12-22 12:38 · Added explicit activity-fee guidance across Ask Me tabs (How to Profit, Attack, Shields & Sell, Swap, Curves & Intel) noting all actions are subject to a configurable activity fee without embedding numeric fee values.
 * v1.0.0 · 2026-12-22 · Initial version: live play-by-play state narrator + 6 plain-English trader coaching topics (Live Now, How to Profit, Attack, Shields & Sell, Swap >±100, Curves & Intel) matching authoritative Shield/Loaded rules and 3D Solar Arena.
 */

(function (global) {
  'use strict';

  const fmt = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const fmtInt = (n) => Math.round(Number(n || 0)).toLocaleString('en-US');

  const TOPICS = [
    { key: 'live', label: 'Live Now' },
    { key: 'profit', label: 'How to Profit' },
    { key: 'attack', label: 'Attack' },
    { key: 'shield', label: 'Shields & Sell' },
    { key: 'swap', label: 'Swap (>±100)' },
    { key: 'curves', label: 'Curves & Intel' }
  ];

  function buildTopicHtml(topicKey, engine, aimedTargetId) {
    const minAtk = Number((engine && engine.config && engine.config.minAttack) || 50);
    const swapThr = Number((engine && engine.config && engine.config.swapTriggerThreshold) || 100);
    const slots = Number((engine && engine.config && engine.config.slots) || 3);
    const attacks = Number((engine && engine.config && engine.config.attacks) || 3);

    if (topicKey === 'profit') {
      return `
        <div class="coach-block">
          <div class="coach-kicker">HOW YOU EARN A PROFIT</div>
          <p>Your final ranking is driven by <strong>Total Score = Wars Net + Swap Net</strong>. Higher points pull your planet closer to the glowing Sun (the <strong>Winner's Pot</strong>) — whoever orbits closest at the final bell wins the pot.</p>
          <ul class="coach-list">
            <li><strong>1. Hold Rising Strategies (Wars Net):</strong> Every positive 5-minute move on your strategies adds directly to your score.</li>
            <li><strong>2. Offload Big Losers as Attacks (Wars Net):</strong> When an undeployed strategy drops <strong>−${minAtk} or worse</strong>, fire it at an exposed rival to knock them outward and deal immediate damage equal to the full loss.</li>
            <li><strong>3. Trade Shields &amp; Big Movers (Swap Net):</strong> Sell deployed shields you receive to collect cash (reopening a slot), or swap strategies past <strong>±${swapThr}</strong> to bank winners or grab loaded ammunition.</li>
            <li><strong>Activity Fees:</strong> All actions (attacks, swaps, shield buys/sales, and competitor intel unlocks) are subject to a configurable activity fee, which contributes to the <strong>Winner's Pot</strong>.</li>
          </ul>
        </div>`;
    }

    if (topicKey === 'attack') {
      return `
        <div class="coach-block">
          <div class="coach-kicker">OBJECTIVE OF ATTACKING (LOADED ZONE)</div>
          <p>A strategy becomes <strong>Loaded (Armed)</strong> when it is undeployed and down <strong>−${minAtk} or more</strong> from opening. Armed players glow coral in the 3D Solar Arena.</p>
          <ul class="coach-list">
            <li><strong>Why fire a loser?</strong> You stop carrying a falling strategy and immediately deduct its full loss (e.g. −250 or −400) from your target's score, knocking their planet out of orbit.</li>
            <li><strong>Target selection:</strong> Tap any rival planet/asteroid with fewer than <strong>${slots}/${slots}</strong> shields (you have <strong>${attacks}</strong> attacks per day).</li>
            <li><strong>Trade-off &amp; Fee:</strong> The fired strategy transfers to your rival as a <strong>shield</strong>, filling one of their defence slots. Firing an attack is subject to an activity fee.</li>
          </ul>
        </div>`;
    }

    if (topicKey === 'shield') {
      return `
        <div class="coach-block">
          <div class="coach-kicker">SHIELDS &amp; RESALE (A SHIELD IS ALWAYS A SHIELD)</div>
          <p>Every player has <strong>${slots} shield slots</strong> (the 3 aqua arcs around each planet). With <strong>${slots}/${slots}</strong> shields filled, nobody can attack you.</p>
          <ul class="coach-list">
            <li><strong>How shields are created:</strong> <em>Only</em> a strategy that was previously deployed in an attack becomes a shield. Your own unfired losing strategies never count as shields.</li>
            <li><strong>Always counts:</strong> Once a strategy is a shield, it <strong>always</strong> occupies a shield slot regardless of value — and it keeps moving live.</li>
            <li><strong>Buy vs. Sell:</strong> <em>Buy a shield</em> from another player to fill an open slot and protect your rank. <em>Sell a shield</em> to earn cash into <strong>Swap Net</strong> and climb the board, at the cost of reopening a slot. Both shield buys and sales are subject to an activity fee.</li>
          </ul>
        </div>`;
    }

    if (topicKey === 'swap') {
      return `
        <div class="coach-block">
          <div class="coach-kicker">STRATEGY SWAP (&gt;±${swapThr} ACTIVE)</div>
          <p>Strategy Swap unlocks automatically once a strategy moves more than <strong>±${swapThr}</strong> from its opening value. Swap transactions are tracked separately in <code>sw_swap_transactions</code>, and profit from both sides counts.</p>
          <ul class="coach-list">
            <li><strong>Bank a winner:</strong> Swap out of a big gainer (e.g. +300) to lock in value and pick up a deeply Loaded strategy (e.g. −250) to fire at the leader.</li>
            <li><strong>Upgrade into momentum:</strong> Or trade into a strong scoring strategy that keeps earning points every 5-minute bar while you hold it.</li>
            <li><strong>Activity Fee:</strong> All swap transactions are subject to an activity fee.</li>
          </ul>
        </div>`;
    }

    if (topicKey === 'curves') {
      return `
        <div class="coach-block">
          <div class="coach-kicker">READING CURVES &amp; COMPETITOR INTEL</div>
          <p>Click any player in <strong>Standings &amp; Ledger</strong> to open their Complete Player Log and 4-series intraday performance graph:</p>
          <ul class="coach-list">
            <li><strong style="color:#ceff49">Wars Net:</strong> Starting points + strategy moves − hit damage − war fees.</li>
            <li><strong>Tiered Attack Costs &amp; Expiring Shields:</strong> Attacking higher rank ranges carries a higher configurable activity fee. When system-wide shield expiry is enabled, deployed shields last for a configurable duration based on the depth of the attack that created them before reopening the slot.</li>
            <li><strong>Tiered Payouts &amp; Refunds:</strong> #1 takes the full Winner's Pot; #2 earns a configurable share of #1's prize, #3 earns a configurable share of #2's prize, and the next configurable tier of runners-up receive a full refund of their activity fees (funded from the House share).</li>
            <li><strong style="color:#ff5c8a">Swap Net:</strong> Cash earned from shield sales &amp; swaps minus purchases and swap fees.</li>
            <li><strong style="color:#4ee0ff">Moves:</strong> Pure intraday price movement of held strategies.</li>
            <li><strong style="color:#ffb84d">Total Score:</strong> <code>Wars Net + Swap Net</code> — determines your orbit around the Winner's Pot.</li>
            <li><strong>Competitor Intel:</strong> Players can view their own curves free, and unlock any rival's curve + holdings to scout targets — subject to an activity fee.</li>
          </ul>
        </div>`;
    }

    // Default: 'live' — dynamic play-by-play narration of current state
    const me = Number(engine && engine.activePlayerId !== undefined ? engine.activePlayerId : 0);
    if (!engine || !engine.players || !engine.players[me]) {
      return `<div class="coach-block"><div class="coach-kicker">LIVE NARRATIVE</div><p>Loading live trading data… Once strategies are allocated, I'll explain every move and highlight your best profit action right here.</p></div>`;
    }

    const opts = engine.getTacticalOptions ? engine.getTacticalOptions(aimedTargetId) : null;
    const you = engine.players[me];
    const latest = engine.logs && engine.logs[0] ? engine.logs[0] : null;
    const modeLbl = engine.liveMode ? '● LIVE SYNC' : 'DAY REPLAY';

    let nextMove = `Watch your strategies in the Swap Market — hold rising winners to build <strong>Wars Net</strong>, and watch for any strategy dropping past <strong>−${minAtk}</strong> to arm an attack.`;
    if (opts) {
      if (opts.attackOpt.available) {
        nextMove = `<strong>Best move now — Attack:</strong> ${opts.attackOpt.desc}`;
      } else if (opts.swapOpt.available) {
        nextMove = `<strong>Opportunity — Swap active:</strong> ${opts.swapOpt.desc}`;
      } else if (opts.sellOpt.available && opts.occ >= 2) {
        nextMove = `<strong>Cash opportunity — Sell a shield:</strong> ${opts.sellOpt.desc}`;
      } else if (opts.buyOpt.available && opts.open > 0 && opts.maxMarketShot >= minAtk * 2) {
        nextMove = `<strong>Defense alert — Buy a shield:</strong> Up to <strong>${Math.round(opts.maxMarketShot)} pts</strong> is at risk from loaded shots in the market. ${opts.buyOpt.desc}`;
      }
    }

    return `
      <div class="coach-block">
        <div class="coach-kicker">${modeLbl} · ${engine.currentTimeLabel()} · WINNER'S POT ${fmtInt(engine.pot)}</div>
        <p><strong>What just happened:</strong> ${latest ? latest.text : 'Session opened — strategies are orbiting the Winner’s Pot.'}</p>
        <div class="coach-metrics">
          <span>Your Rank: <strong>#${you.rank}</strong></span>
          <span>Total: <strong>${fmt(you.score)}</strong></span>
          <span>Wars: <strong>${fmt(you.warsNet)}</strong></span>
          <span>Swap: <strong>${you.swapNet >= 0 ? '+' : ''}${fmt(you.swapNet)}</strong></span>
        </div>
        <p class="coach-tip">${nextMove}</p>
      </div>`;
  }

  function mountCoachBubble({ btnEl, bubbleEl, closeEl, tabsEl, bodyEl, getState }) {
    if (!btnEl || !bubbleEl || !tabsEl || !bodyEl) return null;
    let activeTopic = 'live';
    let isOpen = false;

    tabsEl.innerHTML = TOPICS.map((t) =>
      `<button class="coach-tab ${t.key === activeTopic ? 'active' : ''}" data-topic="${t.key}" type="button">${t.label}</button>`
    ).join('');

    const render = () => {
      if (!isOpen) return;
      const st = getState ? getState() : {};
      bodyEl.innerHTML = buildTopicHtml(activeTopic, st.engine, st.aimedTargetId);
    };

    const setOpen = (open) => {
      isOpen = Boolean(open);
      bubbleEl.hidden = !isOpen;
      btnEl.setAttribute('aria-expanded', String(isOpen));
      if (isOpen) render();
    };

    btnEl.addEventListener('click', () => setOpen(!isOpen));
    if (closeEl) closeEl.addEventListener('click', () => setOpen(false));
    tabsEl.querySelectorAll('.coach-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTopic = btn.dataset.topic;
        tabsEl.querySelectorAll('.coach-tab').forEach((b) => b.classList.toggle('active', b === btn));
        render();
      });
    });

    return { render, setOpen, isOpen: () => isOpen };
  }

  global.CoachNarrative = { mountCoachBubble, buildTopicHtml };
})(window);
