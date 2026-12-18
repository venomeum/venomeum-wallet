# Venomeum Wallet v0.4.9 — Shutter seal (experimental) + Zcash + Flop connect fix

✌️ Venomeum Wallet | Airdrop · Testnet · Zero cost · Free only. DYOR, don't trust — verify.

## What's new
- **Flop connect fix**: v0.4.8's native approval routing missed the
  Substrate methods (`substrate_enable`/`signRaw`/`signPayload`), so
  the connect/sign approval sheet rendered in the hidden wallet
  WebView and https://faucet.flop.network could never authorize
  ("Authorize this site in a FLOP wallet…", user device proof
  2026-12-18). Fixed: Substrate approvals bring the wallet forward
  like EVM/Solana, provider also injects on page-commit, and
  `accounts.get()` falls back to the enable accounts. Faucet sequence
  verified in a mock harness (enable("FLOP Faucet") → accounts.get()
  genesisHash filter → signRaw bytes; locked/unauthorized reject).
- **Shutter seal — Experimental, unaudited upstream**: seal a short
  note until a reveal time with @anywalletkit/shutter 0.1.0
  (Apache-2.0, exact-pinned, beta, pure-TS BLS12-381 IBE, bundled
  ~114 KiB, no telemetry, only Shutter API endpoints). Chiado testnet
  default — identity registration through the Shutter API costs no
  gas; Gnosis mainnet only in Mainnet REAL VALUE mode (API rate
  limits). Decryption keys are pairing-verified on-device before use.
  Anyone holding the sealed blob can open it after reveal; seed/key-
  shaped input is refused. Encrypted-mempool sending is **not**
  included (Gnosis mempool decommissioned). No privacy/earnings
  guarantee. Live Chiado seal → early-open refused → open after
  reveal verified 2026-12-18.
- **Zcash**: transparent address from the wallet seed at
  m/44'/133'/0'/0/index — testnet tm… (0x1D25) / mainnet t1…
  (0x1CB8) per Testnet|Mainnet mode, copy + explorer + balance view
  via public explorer API ("Unavailable" on rate-limit, never
  invented). Address/balance view only: no shielded
  (Sapling/Orchard), no Bonsai post-quantum signing, no send yet.
  NU8 activated on mainnet 2026-12-17 at block 3,685,000.
- **Faucet hub**: Zcash testnet faucet
  https://faucet.testnet.valargroup.dev (0.125 TAZ/day, paste tm…
  address only).

## Kept
Everything from v0.4.8: Substrate ecosystem (sr25519/SS58, 9 networks,
injectedWeb3 signRaw approval), full-screen halftone lock screen,
monochrome theme with selective motif (never behind balances,
addresses, signing sheets, browser viewport), fingerprint/PIN/
password, auto-lock, Mainnet modal, faucet hub, airdrop tracker, risk
score, .vmh contacts, portfolio, backup health, free AI agent,
notifications, tabs max 8.

Privy / Reown are **not** in this build, and the Google Drive
encrypted-backup prep stays gated off and unbundled — source kept,
nothing deleted. Substrate extrinsic signing still deferred.

## Credits
- Main builder: muse.ai — https://muse.ai
- UI/UX suggestions: gemini.google.com — https://gemini.google.com
- Auditor / security hardening: claude.ai — https://claude.ai
- Hardening: zync · NFSW GhostBird 🦞
- Shutter crypto: @anywalletkit/shutter (Apache-2.0) — see NOTICE

## Verification
- New v0.4.9 suite 70/70 green (seed/key input guards, Zcash
  hash160/version-byte vectors + abandon…about tm/t1 vectors,
  faucet mock harness enable/accounts/subscribe/signRaw + locked and
  unauthorized rejects, native approval routing, bundle egress only
  Shutter API, honest-limit strings, credits, version strings).
- npm test ALL PASS (66+11+19+51); mobile tests 6; drive-backup
  38/38. Live Chiado seal/open verified from the build VM (API slow,
  ~30s; bridge timeout raised to 120s). Zcash balance endpoint
  rate-limited from the build VM — device check covers it.
- APK versionCode 31, v0.4.9, same official signing key
  (cert edfd30851c83e4e9a103c60625bb0925cf47105ec63a5b438ce41ac8f342820b),
  apksigner verified, 1,811,917 bytes, permissions unchanged
  (INTERNET, ACCESS_NETWORK_STATE, CAMERA). Updates in place over v0.4.8.
  sha256 `d54a20bc68e0a08b2d85d46fad512aa9cabe05d55235059dfb520637dbfbc121`
- Needs device proof: install over v0.4.8; Browser →
  https://faucet.flop.network → Connect wallet → approval sheet comes
  forward → approve → account/address fills → Request FLOP → signRaw
  approval → signature returns; Home → Shutter seal → seal 2-min note
  on Chiado → open refused early → open after reveal; Home → Zcash →
  tm… address + balance loads.
