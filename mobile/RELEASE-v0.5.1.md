# Venomeum Wallet v0.5.1 — DRIP Queue 💧

✌️ Venomeum Wallet | Airdrop · Testnet · Zero cost · Free only. DYOR, don't trust — verify.

## What's new
- **💧 DRIP ALL queue**: Home → Faucets → one button walks EVERY due
  faucet in one flow. Auto faucets (Zcash TAZ) claim silently first.
  Then each approval/manual faucet opens in a browser tab pre-filled
  with your own address. Native queue bar over the tab shows step
  x/y, faucet, amount, what the site needs, with
  **Done ✓ Next → / Skip / Stop**. End summary counts
  claimed / done-in-queue / skipped / failed; claim log + countdowns
  updated. Not-due faucets stay out of the queue (greyed countdowns
  on their cards).
- **Captcha only where the site asks**: Arc/Circle, Sei Giga,
  Robinhood, DogeOS, LitVM etc present their own captcha/human
  check — you complete it yourself in the page. No artificial
  verification steps: Zcash claims automatically, Flop only needs
  sign approval. Captcha is never solved or bypassed, claims are
  never auto-signed, autofill never clicks or submits.
- **Prefill (researched live 2026-12-18)**: no catalog faucet
  verifiably supports address URL params (Circle, Sei Giga,
  Robinhood, DogeOS, LitVM, NEAR, Paseo/Westend, SUI, Solana pages
  checked), so manual steps use host-pinned address-field autofill
  (public receive address only, input/change events, SPA retries).
  Address never rides in a URL. Flop prefills via wallet connect;
  Zcash via claim API. SUI stays manual proof-of-work on its page —
  no PoW grinding in wallet.
- **Safety**: testnet only — DRIP ALL refuses in Mainnet mode.
  Skip keeps a faucet due; Done starts its cooldown. No seed/keys
  in logs or URLs.

## Kept
Everything from v0.5.0: Faucet Auto-Claim Center, Flop connect fix,
Shutter seal experimental, Zcash transparent view, Substrate
ecosystem, halftone lock screen, monochrome theme,
fingerprint/PIN/password, airdrop tracker, risk score, .vmh
contacts, portfolio, backup health, free AI agent, notifications,
tabs max 8. Privy / Reown not integrated; Drive backup prep gated
off. Substrate extrinsic signing still deferred.

## Credits
- Main builder: muse.ai — https://muse.ai
- UI/UX suggestions: gemini.google.com — https://gemini.google.com
- Auditor / security hardening: claude.ai — https://claude.ai
- Hardening: zync · NFSW GhostBird 🦞

## Verification
- New v0.5.1 suite 68/68 green (queue ordering auto→approval→manual,
  due filtering/cooldowns, summary counts, prefill methods + clean
  URLs, autofill no click/submit/captcha + escaping, mainnet
  refusal, skip-keeps-due, done-starts-cooldown, no paste fields,
  native queue bar + host-pinned autofill, version strings).
- npm test ALL PASS; mobile tests 6. Older version-pinned suites
  (v0.4.8/v0.4.9/v0.5.0) fail only their version/label assertions
  against v0.5.1, as expected.
- APK versionCode 33, v0.5.1, same official signing key
  (cert edfd30851c83e4e9a103c60625bb0925cf47105ec63a5b438ce41ac8f342820b),
  apksigner verified, 1,820,178 bytes, permissions unchanged.
  Updates in place over v0.5.0.
  sha256 `b2d92c9253e983b3ab1adddee2b0390b587a89b2b20300f42cfcca16a0b74ab6`
- Needs device proof: install over v0.5.0; Home → Faucets →
  💧 DRIP ALL → Zcash silent claim → Flop sign approval → manual
  faucets pre-filled, site captcha tapped by you, Done ✓ Next
  advances, Skip/Stop work, summary at end; Mainnet mode refused.
