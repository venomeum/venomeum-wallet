# Venomeum Wallet v0.4.8 — Substrate ecosystem support

✌️ Venomeum Wallet | Airdrop · Testnet · Zero cost · Free only. DYOR, don't trust — verify.

## What's new
- **Substrate account (sr25519 / SS58)** derived deterministically from
  the wallet seed (blake2b-256 domain-separated mini-secret via
  @polkadot/util-crypto 14.0.3, Apache-2.0, exact-pinned, bundled
  ~374 KiB, no telemetry, no new permissions). Same phrase in Venomeum
  = same Substrate account on every device. Honest note: importing the
  phrase into Polkadot.js/Talisman derives a *different* Substrate
  account (standard mnemonic→mini-secret path, verified against the
  Polkadot.js test vector in tests) — claim/receive only to the
  addresses Venomeum shows.
- **Networks** (testnet-first, respects Testnet|Mainnet toggle):
  Flop Testnet (FLOP, SS58 42, 18 dec), Westend (WND, 42, 12),
  Paseo (PAS, 0, 10), Polkadot (DOT, 0, 10), Kusama (KSM, 2, 12),
  Astar (ASTR, 5, 18), Acala (ACA, 10, 12), Bifrost (BNC, 6, 12),
  Hydration (HDX, 63, 12). New "Substrate ecosystem" panel on Home:
  per-network SS58 address + copy, live balance (free/reserved) via
  `state_getStorage` System.Account over HTTPS JSON-RPC, faucet +
  explorer shortcuts. RPC failure shows "Unavailable" — never an
  invented number. Balance decode verified live read-only against
  Flop Testnet (system_properties: prefix 42, 18 dec) and Westend
  Alice AccountInfo.
- **Derived addresses** now include Flop/Westend/Paseo/Polkadot/Kusama
  SS58 rows with copy.
- **Dapp injection**: `window.injectedWeb3['venomeum-wallet']`
  (Polkadot.js extension interface) in the in-app browser — sites like
  https://faucet.flop.network now recognize Venomeum Wallet instead of
  "Install Polkadot.js, Talisman, or SubWallet". `enable()` and
  `signer.signRaw` (standard `<Bytes>` wrapping) go through the
  approval sheet + sensitive confirm, origin- and address-bound, never
  when locked, reject = error. `signer.signPayload` (extrinsic
  signing) is **not** in this version and rejects with a clear error —
  no fake signing, no unproven extrinsic code.
- **Faucet hub**: Flop Testnet (starter 5 FLOP · refill 2x settled
  spend, min 10 · cap 100/24h), Paseo faucet, Westend/Polkadot faucet
  hub.

## Kept
Everything from v0.4.7: full-screen halftone lock screen, monochrome
theme with selective motif (never behind balances, addresses, signing
sheets, browser viewport), two-level Wallets sheet, scoped
FLAG_SECURE, hardening, fingerprint/PIN/password, auto-lock, Mainnet
modal, faucet hub, airdrop tracker, risk score, .vmh contacts,
portfolio, backup health, free AI agent, notifications, tabs max 8.

Privy / Reown are **not** in this build, and the Google Drive
encrypted-backup prep stays gated off and unbundled — source kept,
nothing deleted. Substrate sending/extrinsic signing is deferred to a
later version (address + balance + message signing is the v0.4.8 scope).

## Credits
- Main builder: muse.ai — https://muse.ai
- UI/UX suggestions: gemini.google.com — https://gemini.google.com
- Auditor / security hardening: claude.ai — https://claude.ai
- Hardening: zync · NFSW GhostBird 🦞
- Substrate crypto: @polkadot/util-crypto (Apache-2.0) — see NOTICE

## Verification
- New v0.4.8 suite 71/71 green (Polkadot.js mnemonic vector
  abandon…about → 5EPCUjPxiHAcNooYipQFWr9NmmXJKpNG5RhcntXwbtUySrgH,
  Alice SS58 vector, SS58 round-trips prefixes 0/2/5/6/10/42/63,
  signRaw verify + tamper-fail, storage-key + AccountInfo decode
  fixtures, injectedWeb3 shape, approval gating strings, no telemetry,
  credits, version strings).
- npm test green (crypto/shell/AWK/chains); mobile tests 6 green;
  drive-backup prep tests 38/38. Headless render check could not run
  in the build VM (Chrome policy block) — device proof below covers it.
- APK versionCode 30, v0.4.8, same official signing key
  (cert edfd30851c83e4e9a103c60625bb0925cf47105ec63a5b438ce41ac8f342820b),
  apksigner verified, 1,770,887 bytes, permissions unchanged
  (INTERNET, ACCESS_NETWORK_STATE, CAMERA). Updates in place over v0.4.7.
  sha256 `01fc6814707d511e03cad1cd464be506ea6e204109fcbaca77841912697e7764`
- Needs device proof: install over v0.4.7, open Substrate ecosystem,
  check Flop address + balance loads, open https://faucet.flop.network
  in the wallet Browser, connect Venomeum Wallet, approve the sign
  claim on the approval sheet.
