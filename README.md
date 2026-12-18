# Venomeum Wallet ✌ - $VMH

> ✌️ Venomeum Wallet | Airdrop · Testnet · Zero cost · Free only. DYOR, don't trust — verify.

Clean-room shell + Any Wallet Kit core, testnet-first multichain Chromium
extension wallet by Venomeum.
v0.2.0: EVM (Arc Testnet, Robinhood Chain Testnet, Sepolia, Hoodi Testnet,
Base Sepolia, Ethereum, Base) + Solana (devnet/mainnet-beta) signing, plus
BTC / TON / TRON / NEAR / Zcash-testnet addresses, one seed.

- EIP-1193 + EIP-6963 provider (`io.venomeum.wallet`), coexist default
  (`isMetaMask: false`, `isVenomeumWallet: true`), per-origin/per-account
  connect grants
- Per-request approval windows, origin derived from the browser sender
- `eth_sendTransaction` with `eth_call` simulation preview + unlimited
  allowance warning; typed-data Permit warning; `eth_sign` downgraded to
  EIP-191 over shown bytes (never blind raw-hash signing); BLIND SIGN banner
- Vault (ours): AES-256-GCM, PBKDF2-HMAC-SHA256 600k, RAM-only session key,
  15-min auto-lock, password min 12, import-only BIP-39 with checksum
  validation, no seed export. Kept over AWK scrypt vault: same envelope
  strength class, zero migration for v0.1 vaults, WebCrypto-native.
- Chain layer: Any Wallet Kit packages (Apache-2.0,
  https://github.com/ultratestbro/anywalletkit), exact-pinned, bundled with
  esbuild into `extension/awk-bundle.js` (~1.3 MB minified). Signer !=
  account; AWK managers hold the seed, accounts sign, `dispose()` zeroizes
  on lock. See NOTICE for versions + integrity hashes, RELEASE-v0.2.0.md.
- Venomeum native panel: $VMH balance + .vmh name (Arc Testnet),
  https://venomeum.github.io/ · https://venomeum.github.io/mint.html
- No Zync code is used (no license); generic wallet patterns only.

Build: `npm install && npm run build` · Test: `npm test`
(95 assertions: original crypto vectors, shell policy, AWK derivation /
signing equivalence vs v0.1, bundle egress policy.)

Roadmap: Sui/Aptos/Cosmos/Substrate modules, AWK protocol modules
(swaps/lending/staking), BTC/TON/TRON/NEAR/Zcash sending, mobile APK via
AWK React Native core.

License: Apache-2.0 (see LICENSE, NOTICE).

## AI Agent + notifications (v0.3.9, Android)

- **Free AI Agent**: on-device rule-based assistant (balances, activity,
  tx explanation, faucet/airdrop guidance, scam checklist) plus optional
  BYOK — your own free-tier API key (Groq / Gemini / OpenRouter / custom
  OpenAI-compatible), stored encrypted on-device and sent only to your
  chosen endpoint. No paid API, no Venomeum server, no fake AI claims.
  The agent prepares **unsigned** send/sign intents only and never signs
  or sends; you review and confirm in the existing wallet flow.
- **Local notifications**: wallet-update check (public GitHub Releases),
  incoming/outgoing activity alerts from background sync, and daily
  faucet reminders. Android permission + per-type toggles in Settings,
  sound: default device notification sound (Silent optional). No push service.

## Upgrade (v0.4.0, Android)

- **Faucet hub**: per-faucet cooldowns (Circle 2h, others 24h), ready
  status and daily local reminders.
- **Airdrop tracker + eligibility checklist**: track projects/status,
  read-only local checklist — never sign, connect a funded wallet or
  pay a claim fee to check eligibility.
- **Stronger tx simulator/risk**: simulation plus risk score
  (mainnet, unlimited allowance, setApprovalForAll, unknown calldata,
  zero/self recipient, balance/gas checks, contract recipient).
- **.vmh profile + contacts**, **portfolio chart** (native balances,
  log scale, $VMH history — honest, not USD), **backup health check**
  (no phrase shown/exported), **dApp favorites + safety score**.

## Address selector (v0.4.1, Android)

- Receive network picker: all 10 options visible as compact 1-line
  rows with chain badges (EVM/SOL/BTC/TON/TRX/NEAR/ZEC), subtle
  Mainnet tags on real-funds rows, one dynamic helper line under the
  address, sticky address + Copy footer with "✓ Copied" feedback.

## Account details & Mainnet switch (v0.4.2, Android)

- Testnet → Mainnet now uses a custom dark modal ("Switch to
  Mainnet?", muted Cancel + amber Switch to Mainnet) instead of the
  native `window.confirm()` "The page at file:// says:" dialog.
- Account details: derived addresses are a collapsible list of clean
  one-line rows with a copy button each (no dense text wall);
  Account index / Label / Preview / Add & switch are front and
  center, with derivation paths + cross-chain warnings tucked under
  "Advanced derivation settings" (cross-chain note behind an ⓘ).

## Security hardening (v0.4.3–v0.4.5, Android)

- Onboarding scam-check gate fixed (Continue could never enable).
- FLAG_SECURE scoped (v0.4.4): screenshots / recording / Recents
  thumbnail blocked only on seed/backup and PIN/password screens;
  normal screens and dApp tabs allow screenshots for bug reports.
- CSP meta: `connect-src https:` only — page XSS cannot read file://.
- New PINs 8–12 digits (existing 6-digit PINs still unlock), weak
  repeat/sequence check; backup-import + unlock KDF iterations clamped
  to 600000–5000000.
- dApp approvals use the committed page origin (F5 race fix); approval
  requests before commit are rejected.

## Wallets sheet & profile (v0.4.5, Android)

- Two-level bottom sheet (Gemini feedback): clean switcher
  (monochrome W-badge, `.vmh · N accounts` metadata, Active pill,
  gear per wallet, no Close button, ＋ Add wallet at bottom) →
  per-wallet profile (‹ Wallets back): editable name, .vmh handle,
  derived accounts + derivation paths, encrypted keystore backup
  behind that wallet's password/fingerprint (phrase never shown),
  unlock settings, and a danger-zone remove requiring typed wallet
  name **and** password/fingerprint.
- About "Security hardening" row stacked — no vertical wrap.

## Monochrome halftone theme (v0.4.6, Android)

- Theme tokens: bg `#060606`–`#0A0A0A`, surfaces `#121212`/`#161616`,
  borders `rgba(255,255,255,.10–.12)`, ink `#F5F5F5`/`#FFFFFF`,
  muted `#8E8E8E`, monospace addresses/hashes. Contrast audited
  (ink 16.6–20.3:1, muted 5.5–6.2:1).
- Halftone motif selective only: brand header, lock/About top strips,
  empty states, 6% active-wallet watermark — never behind balances,
  addresses, signing sheets, browser viewport or address field.
- Drive backup prep gated off/unbundled; Privy/Reown not included.

## Full-screen halftone lock screen (v0.4.7, Android)

- Lock screen rebuilt to the Venomeum reference: pitch-black halftone
  background, large uncropped snake victory-hand + dash motif (derived
  from the user's exact source image), centered VENOMEUM + `$VMH ·
  Wallet v0.4.7` pill, LOCKED state, VENOMEUM caption, bottom charcoal
  Unlock card (white fingerprint button, password fallback, auto-lock
  note) and footer tagline. Responsive for small/short screens, no
  header overlap, no cropped motif strip.
- All unlock functionality preserved: fingerprint, PIN, password,
  auto-lock, scoped FLAG_SECURE. Other screens keep the v0.4.6
  selective-motif readability rules.

## Credits

- Main builder: [muse.ai](https://muse.ai)
- UI/UX improvement suggestions: [gemini.google.com](https://gemini.google.com)
- UI/UX improvement suggestions: [grok.com](https://grok.com)
- Auditor / security hardening: [claude.ai](https://claude.ai)
- Hardening: zync · NFSW GhostBird 🦞

## Substrate ecosystem (v0.4.8, Android)

- **sr25519 / SS58 account** derived deterministically from the wallet
  seed (blake2b-256 domain-separated mini-secret; same phrase in
  Venomeum = same Substrate account). Note: importing the phrase into
  Polkadot.js/Talisman derives a *different* Substrate account — claim
  and receive only to the addresses Venomeum shows.
- **Networks** (testnet-first): Flop Testnet (FLOP, SS58 42, 18 dec),
  Westend (WND, 42, 12), Paseo (PAS, 0, 10), Polkadot (DOT, 0, 10),
  Kusama (KSM, 2, 12), Astar (ASTR, 5, 18), Acala (ACA, 10, 12),
  Bifrost (BNC, 6, 12), Hydration (HDX, 63, 12). Balances read via
  `state_getStorage` System.Account over HTTPS JSON-RPC; RPC failure
  shows "Unavailable", never an invented number.
- **Dapp injection**: `window.injectedWeb3['venomeum-wallet']`
  (Polkadot.js extension interface) in the in-app browser, so sites like
  https://faucet.flop.network recognize Venomeum Wallet. `signRaw`
  (standard `<Bytes>` wrapping) always goes through the approval sheet +
  sensitive confirm; origin- and address-bound, never when locked.
- **Faucet hub**: Flop Testnet (starter 5 FLOP, refill 2x settled spend
  min 10, cap 100/24h), Paseo, Westend/Polkadot faucet hub.
- Honest limits: Substrate extrinsic (transaction) signing / sending is
  **not** in v0.4.8 — `signPayload` rejects with a clear error. Address,
  balance and message signing only. Privy/Reown still not integrated;
  Drive backup prep still gated off.

## Shutter seal + Zcash + Flop connect fix (v0.4.9, Android)

- **Shutter seal (Experimental, unaudited upstream)**: seal a short note
  until a reveal time via @anywalletkit/shutter 0.1.0 (Apache-2.0,
  exact-pinned, beta). Chiado testnet default (free, no gas — identity
  registered through the Shutter API); Gnosis mainnet only in Mainnet
  REAL VALUE mode, API rate limits apply. Anyone holding the sealed
  blob can open it after reveal. Seed/key-shaped input is refused.
  Encrypted-mempool sending is **not** included (Gnosis mempool
  decommissioned). No privacy/earnings guarantee.
- **Zcash**: transparent address from the wallet seed at
  m/44'/133'/0'/0/index — testnet tm… / mainnet t1… per mode, copy +
  explorer + balance view (public explorer API, "Unavailable" on
  rate-limit). Address/balance view only: no shielded, no Bonsai PQ
  signing, no send yet. NU8 mainnet live 2026-12-17 block 3,685,000.
  Faucet hub: Zcash testnet faucet (0.125 TAZ/day).
- **Flop connect fix**: v0.4.8 native approval routing missed the
  Substrate methods, so the connect/sign approval sheet never came
  forward and faucet.flop.network could not authorize. Fixed, plus
  earlier provider injection and accounts fallback.

## Faucet Auto-Claim Center + DRIP Queue (v0.5.1, Android)

- **💧 DRIP ALL queue**: one button walks every due faucet in one
  flow — auto faucets claim silently first, then each approval/manual
  faucet opens in a browser tab pre-filled with your own address
  (address-field autofill, host-pinned; no catalog faucet verifiably
  supports address URL params, checked live 2026-12-18). You tap only
  what the site itself asks: its own captcha/human check, claim
  button, or sign approval (Flop). No artificial verification steps,
  captcha never solved/bypassed, never auto-signed. Native queue bar
  shows step x/y with Done ✓ Next / Skip / Stop; end summary counts
  claimed / done-in-queue / skipped / failed. Not-due faucets are
  excluded with countdowns. Testnet only.

- **DRIP button, no paste fields**: wallet fills its own testnet
  addresses (shown read-only, truncated + copy). One tap claims every
  due **auto** faucet in sequence with inline progress/result.
- **Truly auto (verified live 2026-12-18)**: Zcash testnet TAZ only —
  POST https://faucet.testnet.valargroup.dev/api/claim, 0.125 TAZ/day,
  paste-address API, no captcha, no signature. Status polled to
  sent/queued; 429/503 honored with retry_after backoff, no hammering.
- **Approval queue**: Flop Testnet — you sign every claim in the
  browser + approval sheet. **Never auto-signed.**
- **Manual cards** (captcha / proof-of-work / human check, never
  bypassed): Arc/Circle (2h cooldown), LitVM, DogeOS, Robinhood,
  Sei Giga (Turnstile), SUI testnet/devnet (Argon2d PoW), NEAR,
  Solana devnet (RPC airdrop closed), Paseo, Westend, Sepolia pk910.
  Each card: amount, cooldown, last claim, next-eligible countdown,
  status, one-tap open.
- **Safety**: testnet only (DRIP refuses in Mainnet mode), auto-on-open
  toggle default **off** with first-enable confirm, claim log stored
  locally + copy/export, no seed/keys in logs. Android reality:
  auto-claim runs on app open / panel open / foreground timer while
  open — no background guarantee when the app is closed.

## Browser file-access patch (v0.5.4, Android)

- Wallet UI loads via **WebViewAssetLoader** at
  `https://appassets.androidplatform.net/assets/index.html`
  (androidx.webkit 1.12.1 exact-pinned, Apache-2.0, vendored subset
  in `mobile/vendor/androidx-webkit-1.12.1/`); **file and content
  access explicitly OFF** on wallet and dapp WebViews.
- Encrypted vault is native and unaffected (no seed re-import);
  `localStorage` settings/contacts/permissions/faucet state migrate
  once from the old `file://` origin (merge-only, count-verified,
  old data kept as fallback).
- https APIs without CORS headers (e.g. Zcash faucet) use a
  wallet-page-only native http fallback bridge; dapp tabs never
  see it.

## Hotfix (v0.5.3, Android)

- **Blank-Home fix**: v0.5.2 could show only the header card with the
  rest pitch black. Root cause: the top-level faucet render reached
  the UX helpers before their `const` declaration executed (TDZ
  error), killing the inline script before boot. v0.5.3 binds UX
  helpers early with a fallback stub, isolates every enhancement
  init (`safeInit`, dev-console log only), and adds a boot watchdog
  so a view always shows. No keys/signing logic changed.

## Grok UX pack (v0.5.2, Android)

- **Home hierarchy**: $VMH balance visual anchor, quick-action dock
  Send / Receive / DRIP / AI, "Due faucets: X · DRIP ready" smart
  card deep-linking the Faucet hub, active-wallet indicator +
  backup-health dot. Halftone never behind numbers/addresses/risk/
  approvals.
- **Slide-to-confirm** (85% threshold, spring-back, progress fill,
  button fallback always) on approval sheets, Mainnet switch and
  wallet-removal danger zone. Approval details stay visible above
  the slider.
- **Gestures**: swipe-to-reveal Copy on address/faucet rows (visible
  copy remains), long-press copy, pull-to-refresh with visible
  Refresh fallbacks, bottom-sheet drag handles. No horizontal main
  navigation; Android edge-back respected.
- **Semantic haptics** (copy/selection/success/claim/unlock/
  threshold/high-risk/error) via `performHapticFeedback`, in-app
  toggle default on, debounced, respects system settings, no new
  permission.
- **Notification channels + custom tones**: Activity / Faucet
  reminders / Wallet updates channels, master + per-category
  toggles, per-channel sound (Device default / Silent / built-in
  Drip blip, Chime, Victory nod with preview) and vibration
  (Light / Standard / Attention / Off). Channel versioning makes
  changed choices actually apply despite Android channel
  immutability. Deep links to Faucets/Activity/update check,
  truncated addresses only, foreground toast instead of heads-up,
  DND/silent always win, local only.
- **Accessibility**: 48dp targets, reduced-motion, muted contrast
  ≥4.5:1, balance skeleton + honest Unavailable/last-success.
- Credits: muse.ai main builder, gemini.google.com + grok.com
  UI/UX, claude.ai auditor.
