# Venomeum Wallet v0.5.3 — hotfix: blank Home 🦞

✌️ Venomeum Wallet | Airdrop · Testnet · Zero cost · Free only. DYOR, don't trust — verify.

## Fixed
- **Blank Home in v0.5.2** (only the VENOMEUM header card, rest pitch
  black — reported on device 2026-12-18 22:51 GMT+7). Root cause:
  the top-level faucet render reached the Grok UX helpers
  (`renderDueFaucets()` → `UX`) before their `const UX` declaration
  near the end of the inline script executed — a TDZ
  `ReferenceError` killed the whole script before boot, so no view
  (unlock/home/import) ever became visible.
- Fix: UX helpers bind **early** with a fallback stub (if `ux.js`
  ever fails to load, gestures/haptics degrade and core Home still
  renders), every enhancement init is isolated via `safeInit`
  (failure logs to dev console only), `haptic`/`toast`/
  `renderDueFaucets` are fully guarded, and a **boot watchdog**
  guarantees unlock/import shows even if a future init throws.
  UX enhancements can never blank Home again.
- No keys/signing logic changed. APKPure submission untouched.

## Kept
Everything from v0.5.2: Grok UX pack (Home hierarchy + quick dock,
slide-to-confirm, swipe/pull gestures, semantic haptics,
notification channels + custom Drip/Chime/Victory tones), DRIP
Queue, Faucet Auto-Claim Center, Flop connect fix, Shutter seal
experimental, Zcash transparent view, Substrate ecosystem,
halftone lock screen, monochrome theme, fingerprint/PIN/password,
airdrop tracker, risk score, .vmh contacts, portfolio, backup
health, free AI agent, tabs max 8. Privy / Reown not integrated;
Drive backup prep gated off. Substrate extrinsic signing still
deferred.

## Credits
- Main builder: muse.ai — https://muse.ai
- UI/UX suggestions: gemini.google.com — https://gemini.google.com
- UI/UX suggestions: grok.com — https://grok.com
- Auditor / security hardening: claude.ai — https://claude.ai
- Hardening: zync · NFSW GhostBird 🦞

## Verification
- Reproduced headlessly first: real assets executed in a DOM stub
  threw `ReferenceError: Cannot access 'UX' before initialization`
  with all views hidden — exactly the device screenshot. After the
  fix the same harness boots clean: vault → unlock visible,
  no-vault → import visible, due-faucets card rendered.
- New v0.5.3 regression suite 42/42 (headless boot in vault /
  no-vault / simulated ux.js-missing modes, early-UX + watchdog +
  safeInit guards, Home markup, version/credits).
- npm test ALL PASS (66+11+19+51); mobile tests 6. Older
  version-pinned suites fail only version/label assertions against
  v0.5.3, as expected.
- APK versionCode 35, v0.5.3, same official signing key
  (cert edfd30851c83e4e9a103c60625bb0925cf47105ec63a5b438ce41ac8f342820b),
  apksigner verified, 1,918,757 bytes, permissions unchanged.
  Updates in place over v0.5.2.
  sha256 `14273d4790cdd17bd4c6ecfaa5d5c0a10cbbb86d5ad399600879327dd037d9e5`
- Needs device proof: install over v0.5.2 → unlock screen appears →
  Home shows balance anchor, Send/Receive/DRIP/AI dock, Due
  faucets card and bottom nav.
