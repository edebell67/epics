/* ============================================================
   The Tech Principle: cookie choice, visit measurement and chat
   v1.0.0 - 2026-12-28

   SERVICE_ON = false: the website assistant service is switched off, so
     nothing is measured, nothing is stored and no banner shows.
   SERVICE_ON = true: the banner asks first. Measurement loads only after
     Accept. Chat loads only when a visitor clicks the chat button.

   The banner and /privacy/ must stay true. If the service starts recording
   anything new, change both before changing the service.
   ============================================================ */
(function () {
  'use strict';
  var SERVICE_ON = false;

  var API = 'https://shared-website-assistant-api.onrender.com';
  var CLIENT = 'thetechprinciple_local';
  var KEY = 'ttp-cookie-choice';
  var ASK_AGAIN_DAYS = 180;
  var bar = null, opener = null;

  function read() {
    try {
      var c = JSON.parse(localStorage.getItem(KEY));
      if (c && (c.v === 'yes' || c.v === 'no') && Date.now() - c.t < ASK_AGAIN_DAYS * 864e5) return c.v;
    } catch (e) { /* no stored choice */ }
    return null;
  }
  function save(v) { try { localStorage.setItem(KEY, JSON.stringify({ v: v, t: Date.now() })); } catch (e) { /* ask again next page */ } }
  function clearMeasurement() {
    try { sessionStorage.removeItem('aiw-session'); } catch (e) { /* nothing stored */ }
  }
  function load(file, done) {
    var s = document.createElement('script');
    s.src = API + file; s.async = true;
    s.dataset.client = CLIENT; s.dataset.apiBase = API;
    s.onload = function () { if (done) done(true); };
    s.onerror = function () { if (done) done(false); };
    document.body.appendChild(s);
  }

  /* ---------- banner ---------- */
  var css = '.ttp-ck{position:fixed;left:1rem;right:1rem;bottom:1rem;z-index:2147483001;max-width:46rem;margin:0 auto;display:flex;align-items:center;gap:1rem 1.25rem;padding:1rem 1.25rem;background:#0C211A;color:#F4F5F3;border:1px solid rgba(255,255,255,.16);border-radius:1rem;box-shadow:0 14px 40px rgba(0,0,0,.35);font:400 1rem/1.45 Inter,"Segoe UI",system-ui,sans-serif}' +
    '.ttp-ck p{margin:0;flex:1 1 16rem}.ttp-ck a{color:#C8F250;text-decoration:underline}' +
    '.ttp-ck__b{display:flex;gap:.6rem;flex:none}.ttp-ck button{min-width:7.5rem;min-height:2.9rem;padding:.6rem 1.25rem;border:0;border-radius:1.5rem;background:#FBFBF7;color:#0C211A;font-family:inherit;font-size:1rem;font-weight:600;line-height:1.2;cursor:pointer}' +
    '.ttp-ck button:hover{background:#E6EBDD}.ttp-ck button:focus-visible,.ttp-ck a:focus-visible,.ttp-chat:focus-visible{outline:3px solid #C8F250;outline-offset:3px}' +
    '.ttp-chat{position:fixed;right:1rem;bottom:1rem;z-index:2147483000;min-height:3rem;padding:.7rem 1.2rem;border:1px solid #C8F250;border-radius:1.5rem;background:#0A0C0E;color:#F4F5F3;font:600 1rem/1.2 Inter,"Segoe UI",system-ui,sans-serif;cursor:pointer}' +
    '.ttp-set{padding:0;border:0;background:none;color:inherit;font:inherit;text-decoration:underline;cursor:pointer}' +
    '@media(max-width:560px){.ttp-ck{flex-direction:column;align-items:stretch}.ttp-ck p{flex:none}.ttp-ck__b button{flex:1;min-width:0}}';

  function closeBar() {
    if (bar) { bar.remove(); bar = null; }
    showChat();
    if (opener) { opener.focus(); opener = null; }
  }
  function choose(v) {
    var before = read();
    save(v);
    if (v === 'no') {
      clearMeasurement();
      /* A script that is already running can only be stopped cleanly by a reload. */
      if (before === 'yes') { location.reload(); return; }
    } else if (before !== 'yes') {
      load('/analytics-embed.js');
    }
    closeBar();
  }
  function showBar(from) {
    if (bar) return;
    opener = from || null;
    var chat = document.querySelector('.ttp-chat');
    if (chat) chat.remove();
    bar = document.createElement('section');
    bar.className = 'ttp-ck';
    bar.setAttribute('aria-label', 'Cookie choice');
    bar.innerHTML = '<p>We use cookies to measure and improve this site. <a href="/privacy/">Privacy</a></p>' +
      '<div class="ttp-ck__b"><button type="button" data-v="no">Reject</button><button type="button" data-v="yes">Accept</button></div>';
    bar.addEventListener('click', function (e) {
      var v = e.target.getAttribute && e.target.getAttribute('data-v');
      if (v) choose(v);
    });
    document.body.appendChild(bar);
    if (from) bar.querySelector('button').focus();
  }

  /* ---------- chat: nothing loads until the visitor asks for it ---------- */
  function showChat() {
    if (document.querySelector('.ttp-chat') || document.querySelector('ai-website-assistant')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'ttp-chat'; b.textContent = 'Ask a question';
    b.addEventListener('click', function () {
      b.disabled = true; b.textContent = 'Opening\u2026';
      var tries = 0;
      function failed() { b.textContent = 'Chat unavailable'; }
      load('/widget.js', function (ok) {
        if (!ok) return failed();
        (function wait() {
          var h = document.querySelector('ai-website-assistant');
          var l = h && h.shadowRoot && h.shadowRoot.querySelector('.launcher');
          if (l && l.style.display !== 'none') { b.remove(); if (!h.shadowRoot.querySelector('.panel')) l.click(); return; }
          if (!h || ++tries > 150) return failed();
          setTimeout(wait, 100);
        })();
      });
    });
    document.body.appendChild(b);
  }

  function start() {
    if (!SERVICE_ON) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var base = document.querySelector('.footer__base');
    if (base) {
      var sp = document.createElement('span'); sp.className = 'mono';
      var set = document.createElement('button'); set.type = 'button'; set.className = 'ttp-set'; set.textContent = 'Cookie settings';
      set.addEventListener('click', function () { showBar(set); });
      sp.appendChild(set); base.appendChild(sp);
    }
    var choice = read();
    if (choice === 'yes') load('/analytics-embed.js');
    if (choice) showChat(); else showBar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
