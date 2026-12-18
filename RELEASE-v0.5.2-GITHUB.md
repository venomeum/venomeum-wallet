# Venomeum Wallet v0.5.2 — Grok UX pack 🦞

✌️ Venomeum Wallet | Airdrop · Testnet · Zero cost · Free only. DYOR, don't trust — verify.

## What's new
- **Home hierarchy**: $VMH balance is the visual anchor (larger type,
  breathing room, halftone never behind numbers/addresses/risk/
  approvals), consistent quick-action dock **Send / Receive / DRIP /
  AI**, "Due faucets: X · DRIP ready" smart card deep-linking the
  Faucet hub, active-wallet indicator + backup-health dot in the
  profile header. Airdrops keeps its own row.
- **Slide-to-confirm** (85% threshold, spring-back on early release,
  progress fill, label states, visible button fallback always) on
  approval sheets, Mainnet switch, and wallet-removal danger zone
  (slide arms removal; typed name + password/fingerprint still
  required). Approval amount/recipient/risk details stay visible
  above the slider — never hidden by it.
- **Gestures**: swipe-to-reveal Copy on address rows + faucet cards
  (visible copy button remains), long-press address = copy,
  pull-to-refresh (Wallet/Activity/Market) with visible Refresh
  fallbacks, bottom-sheet drag handles with snap/dismiss. No
  horizontal-swipe main navigation; Android edge-back respected.
- **Semantic haptics**: copy light tick, selection subtle, slide
  threshold distinct, slide complete/claim success, high-risk/
  mainnet heavier, failure reject, unlock medium-strong. In-app
  toggle (default on), debounced, paired with visual toast/feedback,
  respects system haptic settings, no new permission.
- **Notification channels + custom tones**: Activity alerts /
  Faucet reminders / Wallet updates channels with correct
  importance (heads-up only Activity + due-faucet), master +
  per-category toggles, per-channel sound choice — Device default,
  Silent, or built-in custom tones **Drip blip / Chime / Victory
  nod** (short synthesized sounds, preview button per channel) —
  and per-channel vibration (Light / Standard / Attention / Off).
  Android locks channel sound once created, so a changed choice
  creates a fresh channel version that actually applies (stale
  versions cleaned up). Deep links open Faucets / Activity /
  update check. Truncated addresses only in notification bodies,
  lock-screen private, foreground shows a quiet in-app toast
  instead of a system heads-up. Do Not Disturb / device silent
  always win. Local only, no push server.
- **Accessibility**: 48dp targets on new/changed controls,
  reduced-motion respected, muted-text contrast ≥4.5:1 audited on
  all surfaces, balance skeleton + honest "Unavailable · last
  success … · tap Refresh to retry".

## Kept
Everything from v0.5.1: DRIP Queue, Faucet Auto-Claim Center, Flop
connect fix, Shutter seal experimental, Zcash transparent view,
Substrate ecosystem, halftone lock screen, monochrome theme,
fingerprint/PIN/password, airdrop tracker, risk score, .vmh
contacts, portfolio, backup health, free AI agent, tabs max 8.
Privy / Reown not integrated; Drive backup prep gated off.
Substrate extrinsic signing still deferred. No keys/signing logic
changed in this release.

## Credits
- Main builder: muse.ai — https://muse.ai
- UI/UX suggestions: gemini.google.com — https://gemini.google.com
- UI/UX suggestions: grok.com — https://grok.com
- Auditor / security hardening: claude.ai — https://claude.ai
- Hardening: zync · NFSW GhostBird 🦞

## Verification
- New v0.5.2 suite 154/154 green (slide threshold/spring/fallback,
  haptic mapping/toggle/debounce, notification channel/tone/
  vibration config + channel versioning + preview wiring,
  due-faucets count, swipe reveal state, contrast tokens, tone
  assets bundled short/small, no VIBRATE permission).
- npm test ALL PASS; mobile tests 6. Older version-pinned suites
  fail only their version/label assertions against v0.5.2, as
  expected (drive-backup 37/38, version label only).
- APK versionCode 34, v0.5.2, same official signing key
  (cert edfd30851c83e4e9a103c60625bb0925cf47105ec63a5b438ce41ac8f342820b),
  apksigner verified, 1,918,757 bytes, permissions unchanged.
  Updates in place over v0.5.1.
  sha256 `3422876757db808ed8e01f9183eb82f3d3cc9f549173bd19383825ee8aa1819d`
- Needs device proof: install over v0.5.1; Home dock + Due
  faucets card; slide-to-approve on a dapp request + button
  fallback; Mainnet slide; swipe address row; Settings → General
  preview each custom tone + change a channel sound; haptics
  toggle on/off.
