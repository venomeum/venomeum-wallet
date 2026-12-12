# Venomeum Wallet ✌ - $VMH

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


## v0.4.3

Security fixes: scam gate, FLAG_SECURE, CSP, PIN KDF, F5.

APK: `venomeum-wallet-v0.4.3.apk`
SHA256: `4912dbc5ac929f084a6f39aa5d9a80454a058cbfeded3696bd630cc43718df5f`

Credits: muse.ai — main; gemini — UI/UX; claude.ai — auditor / security hardening; zync (claude.ai) — hardening; zync NFSW GhostBird
