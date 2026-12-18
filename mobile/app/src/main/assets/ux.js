/* Venomeum Wallet v0.5.2 — Grok UX pack pure logic (testable).
 * Slide-to-confirm, semantic haptics, swipe-to-reveal, due-faucet
 * count, contrast tokens. No keys, no signing, no network.
 * UI/UX input: grok.com + gemini.google.com; builder muse.ai;
 * auditor claude.ai. */
(function (global) {
  'use strict';

  /* ---- Slide-to-confirm: deliberate motion for high-stakes steps.
   * Completes only at >=85% travel; early release springs back.
   * A visible button fallback always exists (accessibility). ---- */
  var SLIDE_THRESHOLD = 0.85;
  function clamp01(v) {
    v = Number(v);
    if (!isFinite(v)) return 0;
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }
  function slideProgress(dx, trackWidth, handleWidth) {
    var travel = Number(trackWidth) - Number(handleWidth);
    if (!(travel > 0)) return 0;
    return clamp01(Number(dx) / travel);
  }
  function slideState(progress) {
    var p = clamp01(progress);
    return {
      progress: p,
      threshold: SLIDE_THRESHOLD,
      complete: p >= SLIDE_THRESHOLD,
      label: p >= SLIDE_THRESHOLD ? 'Release to confirm'
        : p > 0.05 ? 'Keep sliding…' : 'Slide to confirm'
    };
  }
  /* On release: complete past threshold, otherwise spring back to 0. */
  function slideRelease(progress) {
    var p = clamp01(progress);
    return p >= SLIDE_THRESHOLD
      ? { action: 'complete', progress: 1 }
      : { action: 'spring-back', progress: 0 };
  }

  /* ---- Semantic haptics. Names map to Android
   * HapticFeedbackConstants in the native bridge; performHapticFeedback
   * needs no permission and respects system haptic settings.
   * Strength matches importance/frequency: frequent = light,
   * high-stakes = heavier. Every haptic pairs with visual feedback. ---- */
  var HAPTICS = {
    copy:       { constant: 'CONTEXT_CLICK', strength: 'light' },
    selection:  { constant: 'CLOCK_TICK',    strength: 'light' },
    confirm:    { constant: 'CONFIRM',       strength: 'medium' },
    success:    { constant: 'CONFIRM',       strength: 'medium' },
    claim:      { constant: 'CONFIRM',       strength: 'medium' },
    unlock:     { constant: 'CONFIRM',       strength: 'medium-strong' },
    threshold:  { constant: 'LONG_PRESS',    strength: 'distinct' },
    highRisk:   { constant: 'REJECT',        strength: 'heavy' },
    error:      { constant: 'REJECT',        strength: 'heavy' },
    longPress:  { constant: 'LONG_PRESS',    strength: 'medium' }
  };
  var HAPTIC_DEBOUNCE_MS = 90;
  function hapticFor(event) {
    return HAPTICS[event] || null;
  }
  /* Toggle default ON; debounce rapid repeats so it never buzzes. */
  function hapticAllowed(enabled, lastAt, now) {
    if (enabled === false) return false;
    if (lastAt && now - lastAt < HAPTIC_DEBOUNCE_MS) return false;
    return true;
  }

  /* ---- Swipe-to-reveal row actions (copy/explorer). Visible copy
   * button always remains; swipe is an accelerator, never the
   * only path. Horizontal row swipe only — main navigation is
   * never horizontal (Android edge-back respected). ---- */
  var SWIPE_REVEAL_PX = 56, SWIPE_MAX_PX = 128;
  function swipeOffset(dx) {
    var v = Number(dx) || 0;
    if (v > 0) v = 0; /* reveal on left-swipe only */
    return Math.max(-SWIPE_MAX_PX, v);
  }
  function swipeRelease(dx) {
    return (Number(dx) || 0) <= -SWIPE_REVEAL_PX
      ? { open: true, offset: -SWIPE_MAX_PX }
      : { open: false, offset: 0 };
  }

  /* ---- Due faucets for the Home smart card. Uses the faucet
   * queue plan (all kinds due now, testnet only). ---- */
  function dueFaucetsCount(plan) {
    if (!plan || plan.refused) return 0;
    return Array.isArray(plan.steps) ? plan.steps.length : 0;
  }
  function dueFaucetsLabel(count, mode) {
    if (mode !== 'testnet') return 'Faucets are testnet-only';
    if (!count) return 'No faucets due — all on cooldown';
    return 'Due faucets: ' + count + ' · DRIP ready';
  }

  /* ---- Contrast tokens (WCAG). Muted text must stay >=4.5:1 on
   * every surface it sits on. ---- */
  var TOKENS = {
    bg: '#060606', surface: '#121212', surface2: '#161616',
    ink: '#F5F5F5', inkMax: '#FFFFFF', muted: '#8E8E8E'
  };
  function luminance(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    var rgb = [0, 2, 4].map(function (i) {
      var v = parseInt(h.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }
  function contrastRatio(fg, bg) {
    var a = luminance(fg), b = luminance(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }

  var api = {
    SLIDE_THRESHOLD: SLIDE_THRESHOLD, clamp01: clamp01,
    slideProgress: slideProgress, slideState: slideState,
    slideRelease: slideRelease,
    HAPTICS: HAPTICS, HAPTIC_DEBOUNCE_MS: HAPTIC_DEBOUNCE_MS,
    hapticFor: hapticFor, hapticAllowed: hapticAllowed,
    SWIPE_REVEAL_PX: SWIPE_REVEAL_PX, SWIPE_MAX_PX: SWIPE_MAX_PX,
    swipeOffset: swipeOffset, swipeRelease: swipeRelease,
    dueFaucetsCount: dueFaucetsCount, dueFaucetsLabel: dueFaucetsLabel,
    TOKENS: TOKENS, luminance: luminance, contrastRatio: contrastRatio
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.VenomeumUx = api;
})(typeof self !== 'undefined' ? self : globalThis);
