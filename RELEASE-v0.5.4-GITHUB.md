# Venomeum Wallet v0.5.4 — browser file-access patch 🦞

✌️ Venomeum Wallet | Airdrop · Testnet · Zero cost · Free only. DYOR, don't trust — verify.

## Security patch
- **Wallet UI moved off `file://`** to Android's recommended
  **WebViewAssetLoader** origin
  `https://appassets.androidplatform.net/assets/index.html`
  (androidx.webkit **1.12.1 exact-pinned**, Apache-2.0, only the
  WebViewAssetLoader classes vendored — 12.7 KB jar subset, AAR
  sha256 verified against Google's published hash; see
  `mobile/vendor/androidx-webkit-1.12.1/`).
- **File and content access explicitly OFF** on the wallet WebView
  (`setAllowFileAccess(false)`, `setAllowContentAccess(false)`,
  `setAllowFileAccessFromFileURLs(false)`,
  `setAllowUniversalAccessFromFileURLs(false)`). Dapp tabs already
  had file/content access off and are unchanged.
- **No data loss / no seed re-import:** the encrypted vault is
  native (`vault.bin`, Android Keystore-wrapped) and was never
  origin-bound. Settings, contacts, site permissions and
  faucet/airdrop state lived in `localStorage` under the old
  `file://` origin; on first v0.5.4 launch a hidden, bridge-less
  migration view reads that exact old origin once, transfers the
  entries in memory only (never logged or written to native
  storage, `vw_vault` excluded), restores missing keys under the
  new origin, verifies the restored+skipped count before marking
  migration done, and leaves old-origin data untouched as
  fallback. Any failure retries next launch; merge-only restore
  never overwrites newer data.
- **Feature preservation:** https APIs without CORS headers (e.g.
  the Zcash faucet claim behind DRIP) previously relied on the
  `file://` universal-access bypass. They now fall back to a
  wallet-page-only native `httpRequest` bridge (https only,
  private/loopback hosts refused, headers/body never logged; the
  bridge is never exposed to dapp tabs). CORS-enabled APIs keep
  using `fetch` directly. Dapp provider injection, DRIP Queue
  autofill and approval routing are untouched.
- No unrelated features. APKPure submission untouched.

## Kept
Everything from v0.5.3: Grok UX pack (Home hierarchy + quick dock,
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
- New v0.5.4 suite **63/63**: AssetLoader origin, file/content off
  assertions, migration merge/idempotent/no-overwrite simulation
  with `vw_vault` excluded, vwFetch native-fallback behaviour,
  headless boot vault → unlock visible / no-vault → import visible.
- npm test ALL PASS (66+11+19+51); mobile tests 6. Older
  version-pinned suites fail only version/label assertions against
  v0.5.4, as expected (drive-backup 37/38 pre-existing label).
- APK versionCode 36, v0.5.4, same official signing key
  (cert edfd30851c83e4e9a103c60625bb0925cf47105ec63a5b438ce41ac8f342820b),
  apksigner verified, 1,926,949 bytes, permissions unchanged.
  Updates in place over v0.5.3.
  sha256 `956dff36aa1bd1972625709e3f67ba9852e355d94a1f5317090f4abf57e37fca`
- Needs device proof: install over v0.5.3 → unlock with existing
  PIN/password/fingerprint (no re-import) → settings/contacts/
  faucet state intact → DRIP Zcash claim still works.
