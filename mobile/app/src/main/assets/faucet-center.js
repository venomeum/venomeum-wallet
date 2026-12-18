/* Venomeum Wallet v0.5.1 — Faucet Auto-Claim Center + DRIP Queue logic (pure,
 * testable). DRIP claims only paste-address/no-sign/no-captcha API
 * faucets, testnet only, respecting official rate limits + backoff.
 * Signature faucets (Flop) are approval-queue only — NEVER auto-sign.
 * Captcha/PoW faucets are manual cards — never bypassed. No seed,
 * no keys, no address paste fields: wallet fills its own addresses. */
(function (global) {
  'use strict';
  var HOUR = 3600000, DAY = 24 * HOUR;

  /* kind: 'auto' (DRIP) | 'approval' (sign each time) | 'manual'
   * (captcha/PoW/human). Verified live 2026-12-18:
   * - Zcash: POST /api/claim paste tm address, 0.125 TAZ/day, no
   *   captcha/sign. AUTO.
   * - Sei Giga: /api/info captchaProvider=turnstile. MANUAL.
   * - SUI: Argon2d proof-of-work (~9000 attempts). MANUAL (PoW).
   * - LitVM/DogeOS/Robinhood/Circle: reCAPTCHA/Cloudflare. MANUAL.
   * - Solana devnet RPC airdrop closed (410). MANUAL web faucet.
   * - Flop: signRaw claim. APPROVAL queue, never auto-sign. */
  var CATALOG = [
    { id: 'zcash-taz', name: 'Zcash testnet', network: 'Zcash Testnet (NU8)',
      amount: '0.125 TAZ', cooldownMs: DAY, kind: 'auto', addressKind: 'zcashTestnet',
      url: 'https://faucet.testnet.valargroup.dev/',
      api: 'https://faucet.testnet.valargroup.dev/api/claim',
      note: 'Paste-address API, no captcha, no signature. 1 claim/day.' },
    { id: 'flop', name: 'Flop Testnet', network: 'Flop Testnet',
      amount: '5 FLOP starter · refill 2x spend (min 10) · cap 100/24h',
      cooldownMs: DAY, kind: 'approval', addressKind: 'substrate',
      url: 'https://faucet.flop.network/',
      note: 'Approval required: you sign every claim. Never auto-signed. Capacity-full retries are normal.' },
    { id: 'arc-circle', name: 'Arc Testnet (Circle)', network: 'Arc Testnet',
      amount: '20 USDC / EURC · 0.0001 cirBTC', cooldownMs: 2 * HOUR, kind: 'manual',
      addressKind: 'evm', url: 'https://faucet.circle.com/',
      note: 'Captcha — manual claim. Cooldown 2h per asset+network. Also Sepolia/Base Sepolia + more.' },
    { id: 'litvm', name: 'LitVM LiteForge', network: 'LitVM LiteForge Testnet',
      amount: '0.05 zkLTC', cooldownMs: DAY, kind: 'manual', addressKind: 'evm',
      url: 'https://faucet.testnet.liteforge.zeeve.net/',
      note: 'reCAPTCHA — manual claim, 1 per 24h.' },
    { id: 'dogeos', name: 'DogeOS Chikyu', network: 'DogeOS Testnet',
      amount: '42.069 DOGE', cooldownMs: DAY, kind: 'manual', addressKind: 'evm',
      url: 'https://faucet.testnet.dogeos.com/',
      note: 'reCAPTCHA — manual claim, 1 per 24h.' },
    { id: 'robinhood', name: 'Robinhood Chain', network: 'Robinhood Chain Testnet',
      amount: '0.01 ETH + stock tokens', cooldownMs: DAY, kind: 'manual',
      addressKind: 'evm', url: 'https://faucet.testnet.chain.robinhood.com/',
      note: 'Cloudflare human check — manual claim, 1 per 24h.' },
    { id: 'sei-giga', name: 'Sei Giga', network: 'Sei Giga Testnet (1330)',
      amount: '100 SEI', cooldownMs: DAY, kind: 'manual', addressKind: 'evm',
      url: 'https://faucet.giga-testnet-1.platform.sei.io/',
      note: 'Turnstile captcha — manual claim, 1 per 24h, refuses balance >= 1000 SEI. Resettable network.' },
    { id: 'sui-testnet', name: 'SUI Testnet', network: 'Sui Testnet',
      amount: '1 SUI', cooldownMs: DAY, kind: 'manual', addressKind: 'none',
      url: 'https://faucet.sui.io/',
      note: 'Proof-of-work faucet — manual (PoW runs on faucet page). No SUI account in wallet yet.' },
    { id: 'sui-devnet', name: 'SUI Devnet', network: 'Sui Devnet',
      amount: '10 SUI', cooldownMs: DAY, kind: 'manual', addressKind: 'none',
      url: 'https://faucet.sui.io/',
      note: 'Proof-of-work faucet — manual. Devnet resets wipe balances.' },
    { id: 'near-testnet', name: 'NEAR Testnet', network: 'NEAR Testnet',
      amount: '5 NEAR', cooldownMs: DAY, kind: 'manual', addressKind: 'near',
      url: 'https://near-faucet.io/',
      note: 'Manual claim — no verified no-captcha API for implicit accounts.' },
    { id: 'solana-devnet', name: 'Solana Devnet', network: 'Solana Devnet',
      amount: 'devnet SOL', cooldownMs: DAY, kind: 'manual', addressKind: 'solana',
      url: 'https://faucet.solana.com/',
      note: 'RPC airdrop closed — manual web faucet.' },
    { id: 'paseo', name: 'Paseo', network: 'Paseo (Polkadot testnet)',
      amount: 'testnet PAS', cooldownMs: DAY, kind: 'manual', addressKind: 'substrate',
      url: 'https://faucet.polkadot.io/paseo',
      note: 'Manual claim — paste SS58 address only.' },
    { id: 'westend', name: 'Westend', network: 'Westend (Polkadot testnet)',
      amount: 'testnet WND', cooldownMs: DAY, kind: 'manual', addressKind: 'substrate',
      url: 'https://faucet.polkadot.io/',
      note: 'Manual claim — paste SS58 address only.' },
    { id: 'sepolia-pk910', name: 'Sepolia (pk910)', network: 'Ethereum Sepolia',
      amount: 'PoW Sepolia ETH', cooldownMs: DAY, kind: 'manual', addressKind: 'evm',
      url: 'https://sepolia-faucet.pk910.de/',
      note: 'Proof-of-work mining faucet — manual.' }
  ];

  function byId(id) {
    for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === id) return CATALOG[i];
    return null;
  }
  function defaultState() {
    return { autoOnOpen: false, confirmedAuto: false,
      lastClaim: {}, nextEligible: {}, status: {}, log: [] };
  }
  function normalizeState(s) {
    var d = defaultState(); s = s || {};
    d.autoOnOpen = !!s.autoOnOpen; d.confirmedAuto = !!s.confirmedAuto;
    d.lastClaim = s.lastClaim || {}; d.nextEligible = s.nextEligible || {};
    d.status = s.status || {};
    d.log = Array.isArray(s.log) ? s.log.slice(0, 100) : [];
    return d;
  }
  /* Hard guards: auto only for kind=auto, testnet mode only.
   * Approval/manual entries can NEVER enter the drip queue. */
  function canAuto(entry, mode) {
    return !!(entry && entry.kind === 'auto' && mode === 'testnet');
  }
  function nextEligibleAt(entry, state) {
    var st = normalizeState(state);
    var explicit = Number(st.nextEligible[entry.id] || 0);
    var last = Number(st.lastClaim[entry.id] || 0);
    var fromCooldown = last ? last + entry.cooldownMs : 0;
    return Math.max(explicit, fromCooldown);
  }
  function isDue(entry, state, now, mode) {
    return canAuto(entry, mode) && now >= nextEligibleAt(entry, state);
  }
  function dueAuto(state, now, mode) {
    return CATALOG.filter(function (e) { return isDue(e, state, now, mode); });
  }
  /* Backoff: honor server retry_after (seconds) exactly when given;
   * else exponential 1m,2m,4m... capped 1h. 429/503 never hammered. */
  function backoffMs(httpStatus, retryAfterSec, attempt) {
    var ra = Number(retryAfterSec);
    if (ra > 0) return Math.min(ra * 1000, DAY);
    var a = Math.max(0, Number(attempt) || 0);
    return Math.min(60000 * Math.pow(2, a), HOUR);
  }
  function parseRetryAfter(headers, body) {
    try {
      var h = headers && headers.get ? headers.get('retry-after') : null;
      if (h && Number(h) > 0) return Number(h);
    } catch (e) {}
    if (body) {
      var v = body.retry_after != null ? body.retry_after
        : body.retryAfter != null ? body.retryAfter
        : body.retry_after_seconds;
      if (Number(v) > 0) return Number(v);
    }
    return 0;
  }
  function fmtCountdown(ms) {
    if (ms <= 0) return 'ready now';
    var s = Math.ceil(ms / 1000);
    if (s < 60) return 'in ' + s + 's';
    var m = Math.ceil(s / 60);
    if (m < 60) return 'in ' + m + ' min';
    var h = Math.floor(m / 60), r = m % 60;
    if (h < 48) return 'in ' + h + 'h' + (r ? ' ' + r + 'm' : '');
    return 'in ' + Math.ceil(h / 24) + 'd';
  }
  function shortAddr(a) {
    a = String(a || '');
    return a.length > 18 ? a.slice(0, 10) + '…' + a.slice(-6) : a;
  }
  /* Log entries never contain seed/keys — only faucet, status,
   * amount, tx/claim id, time. Address is public receive address. */
  function logEntry(entry, status, detail, now) {
    return { t: now, faucet: entry.id, name: entry.name, status: status,
      amount: entry.amount, detail: String(detail || '').slice(0, 200) };
  }
  function pushLog(state, entry, status, detail, now) {
    var st = normalizeState(state);
    st.log.unshift(logEntry(entry, status, detail, now));
    st.log = st.log.slice(0, 100);
    st.status[entry.id] = status;
    return st;
  }
  function exportLog(state) {
    var st = normalizeState(state);
    if (!st.log.length) return 'Venomeum Wallet faucet claim log — empty.';
    return ['Venomeum Wallet faucet claim log'].concat(st.log.map(function (l) {
      return new Date(l.t).toISOString() + ' · ' + l.name + ' · ' + l.status +
        ' · ' + l.amount + (l.detail ? ' · ' + l.detail : '');
    })).join('\n');
  }
  /* Record a successful claim: lastClaim + next eligible = +cooldown. */
  function recordClaim(state, entry, detail, now) {
    var st = pushLog(state, entry, 'claimed', detail, now);
    st.lastClaim[entry.id] = now;
    st.nextEligible[entry.id] = now + entry.cooldownMs;
    return st;
  }
  function recordRateLimited(state, entry, httpStatus, retryAfterSec, attempt, now) {
    var wait = backoffMs(httpStatus, retryAfterSec, attempt);
    var st = pushLog(state, entry, 'rate-limited',
      'HTTP ' + httpStatus + ' · retry ' + fmtCountdown(wait), now);
    st.nextEligible[entry.id] = now + wait;
    return st;
  }
  function recordManualOpen(state, entry, now) {
    var st = pushLog(state, entry, 'manual-opened', entry.url, now);
    st.lastClaim[entry.id] = now;
    st.nextEligible[entry.id] = now + entry.cooldownMs;
    return st;
  }


  /* v0.5.1 DRIP Queue. Prefill research 2026-12-18: no faucet in
   * the catalog verifiably supports address URL params (Circle, Sei,
   * Robinhood, DogeOS, LitVM, NEAR, Paseo/Westend, SUI, Solana pages
   * checked live) — manual steps use JS address-field autofill only.
   * Flop prefills via wallet connect; Zcash via API. Autofill never
   * clicks, submits, solves captcha, or signs. */
  function prefillMethod(entry) {
    if (!entry) return 'none';
    if (entry.kind === 'auto') return 'api';
    if (entry.kind === 'approval') return 'connect';
    return entry.addressKind === 'none' ? 'none' : 'autofill';
  }
  function isDueAny(entry, state, now, mode) {
    return !!(entry && mode === 'testnet' && now >= nextEligibleAt(entry, state));
  }
  /* Queue order: auto (silent) first, then approval, then manual,
   * catalog order inside each kind. Not-due excluded + listed. */
  function queuePlan(state, now, mode) {
    if (mode !== 'testnet') return { steps: [], excluded: CATALOG.slice(), refused: 'mainnet' };
    var order = { auto: 0, approval: 1, manual: 2 };
    var due = [], excluded = [];
    CATALOG.forEach(function (e) {
      (isDueAny(e, state, now, mode) ? due : excluded).push(e);
    });
    due.sort(function (a, b) {
      return order[a.kind] - order[b.kind] ||
        CATALOG.indexOf(a) - CATALOG.indexOf(b);
    });
    return { steps: due, excluded: excluded, refused: null };
  }
  function queueSummary(results) {
    var c = { claimed: 0, queued: 0, skipped: 0, failed: 0, total: 0 };
    (results || []).forEach(function (r) {
      c.total++;
      if (r.status === 'claimed') c.claimed++;
      else if (r.status === 'queued' || r.status === 'manual-opened') c.queued++;
      else if (r.status === 'skipped') c.skipped++;
      else c.failed++;
    });
    return c;
  }
  /* Address-field autofill script (public receive address only).
   * Fills the first plausible address input, fires input/change so
   * frameworks notice, and stops. No click, no submit, no captcha. */
  function buildAutofillScript(address) {
    var addr = JSON.stringify(String(address || ''));
    return '(function(){try{var addr=' + addr + ';if(!addr)return false;' +
      'var els=[].slice.call(document.querySelectorAll("input"));' +
      'var cand=els.filter(function(el){var t=(el.type||"text").toLowerCase();' +
      'if(["text","search","url",""].indexOf(t)<0)return false;' +
      'var hint=((el.placeholder||"")+" "+(el.name||"")+" "+(el.id||"")+" "+' +
      '(el.getAttribute("aria-label")||"")).toLowerCase();' +
      'return /address|wallet|recipient|account/.test(hint);});' +
      'var el=cand[0]||els.filter(function(e){return (e.type||"text")==="text"&&!e.value;})[0];' +
      'if(!el)return false;el.focus();' +
      'var setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value");' +
      'if(setter&&setter.set)setter.set.call(el,addr);else el.value=addr;' +
      'el.dispatchEvent(new Event("input",{bubbles:true}));' +
      'el.dispatchEvent(new Event("change",{bubbles:true}));return true;' +
      '}catch(e){return false;}})();';
  }
  function prefillUrl(entry, address) {
    /* No verified URL-param prefill exists; URL stays clean, address
     * never rides in a URL (logs/history). Autofill does the work. */
    return entry ? entry.url : '';
  }

  var api = { CATALOG: CATALOG, byId: byId, defaultState: defaultState,
    normalizeState: normalizeState, canAuto: canAuto,
    nextEligibleAt: nextEligibleAt, isDue: isDue, dueAuto: dueAuto,
    backoffMs: backoffMs, parseRetryAfter: parseRetryAfter,
    fmtCountdown: fmtCountdown, shortAddr: shortAddr,
    logEntry: logEntry, pushLog: pushLog, exportLog: exportLog,
    recordClaim: recordClaim, recordRateLimited: recordRateLimited,
    recordManualOpen: recordManualOpen, prefillMethod: prefillMethod,
    isDueAny: isDueAny, queuePlan: queuePlan, queueSummary: queueSummary,
    buildAutofillScript: buildAutofillScript, prefillUrl: prefillUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.VenomeumFaucets = api;
})(typeof self !== 'undefined' ? self : globalThis);
