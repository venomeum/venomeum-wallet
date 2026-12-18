# Venomeum Wallet v0.5.0 — Faucet Auto-Claim Center 💧

✌️ Venomeum Wallet | Airdrop · Testnet · Zero cost · Free only. DYOR, don't trust — verify.

## What's new
- **DRIP button, no paste fields**: Home → Faucets → one big
  **💧 DRIP — claim all due** button. Wallet fills its own testnet
  addresses (shown read-only, truncated + copy) — you never paste an
  address. Due auto faucets claim in sequence with inline
  progress/result per faucet.
- **Truly auto (verified live 2026-12-18)**: Zcash testnet TAZ only —
  POST https://faucet.testnet.valargroup.dev/api/claim with the
  wallet's tm… address, 0.125 TAZ/day, no captcha, no signature.
  Claim status polled to sent/queued; 429/503 honored with
  retry_after backoff — no hammering, official rate limits respected.
- **Approval queue**: Flop Testnet (starter 5 FLOP, refill 2x settled
  spend min 10, cap 100/24h) — one tap opens https://faucet.flop.network
  and you approve/sign every claim. **Never auto-signed.**
- **Manual cards** (captcha / proof-of-work / human check — never
  bypassed), each with amount, cooldown, last claim, next-eligible
  countdown, status, one-tap open:
  Arc Testnet via Circle https://faucet.circle.com (20 USDC/EURC,
  0.0001 cirBTC, 2h cooldown per asset+network) · LitVM LiteForge
  0.05 zkLTC/24h · DogeOS 42.069 DOGE/24h · Robinhood Chain
  0.01 ETH + stock tokens/24h · Sei Giga 100 SEI/24h (Turnstile) ·
  SUI testnet 1 / devnet 10 (Argon2d proof-of-work) · NEAR testnet
  5 · Solana devnet (RPC airdrop closed) · Paseo · Westend ·
  Sepolia pk910 (PoW).
- **Safety**: testnet only — DRIP refuses in Mainnet mode.
  Auto-DRIP on app open toggle default **off**, first-enable confirm
  explains rate limits + no auto-sign. Claim log stored locally,
  copy/export button, no seed/keys in logs. Android reality stated
  in UI: auto-claim runs on app open / panel open / foreground timer
  while open — no background guarantee when the app is closed.

## Kept
Everything from v0.4.9: Flop connect fix, Shutter seal experimental,
Zcash transparent view, Substrate ecosystem, halftone lock screen,
monochrome theme, fingerprint/PIN/password, faucet reminders,
airdrop tracker, risk score, .vmh contacts, portfolio, backup
health, free AI agent, notifications, tabs max 8.
Privy / Reown not integrated; Drive backup prep gated off.
Substrate extrinsic signing still deferred.

## Credits
- Main builder: muse.ai — https://muse.ai
- UI/UX suggestions: gemini.google.com — https://gemini.google.com
- Auditor / security hardening: claude.ai — https://claude.ai
- Hardening: zync · NFSW GhostBird 🦞

## Verification
- New v0.5.0 suite 71/71 green (cooldown math, retry_after backoff,
  toggle default-off + persistence shape, mainnet refusal,
  sign-required never auto, captcha manual-only classification,
  log format/no secrets, no paste fields in panel, version strings).
- npm test ALL PASS (66+11+19+51); mobile tests 6; drive-backup 38/38.
- Endpoint classification verified live 2026-12-18: Zcash claim API
  reachable; Sei /api/info captchaProvider=turnstile; SUI v3
  Argon2d PoW challenge; Solana devnet RPC airdrop 410 closed;
  LitVM/DogeOS/Robinhood/Circle captcha per records + live checks.
  No claim made from user addresses during testing.
- APK versionCode 32, v0.5.0, same official signing key
  (cert edfd30851c83e4e9a103c60625bb0925cf47105ec63a5b438ce41ac8f342820b),
  apksigner verified, 1,816,082 bytes, permissions unchanged
  (INTERNET, ACCESS_NETWORK_STATE, CAMERA). Updates in place over v0.4.9.
  sha256 `e87d9320fcfaf7c1afebd40e46e69bce7c02545329e7ae10d7d90dc718abce64`
- Needs device proof: install over v0.4.9; Home → Faucets → DRIP →
  Zcash TAZ claim sent/queued + log entry; Flop card opens faucet,
  approval sheet on sign; manual cards show countdowns after open;
  Mainnet mode DRIP disabled.
