# Venomeum Wallet v0.2.0 — 2026-12-11 GMT+7

AWK core integration (user-approved processing of AWK code). Clean-room
shell/UI/approvals/branding unchanged in behavior; chain layer now Any
Wallet Kit (Apache-2.0) bundled with esbuild.

## What AWK replaced
- Derivation: EVM m/44'/60'/0'/0/0, Solana m/44'/501'/0'/0' via AWK
  managers (signer != account, dispose() zeroizes on lock). Addresses
  byte-identical to v0.1 (test-proven vs original crypto).
- Signing: personal_sign/EIP-191, EIP-712, Solana signMessage, EVM
  sign/sendTransaction via AWK accounts (own simulation + chain-mismatch
  refusal inside AWK, on top of shell approval + simulation preview).
  Signatures byte-identical to v0.1 in tests.
- BIP-39: AWK validation incl. checksum (v0.1 was format-only — fixed).
- New address-only chains from AWK: BTC (BIP-84), BTC testnet, TON V5R1,
  TRON, NEAR implicit, Zcash testnet transparent. Shown in popup.
  Burner check: BTC/TRON/BTC-testnet match known burner addresses exactly.
  TON/NEAR/Zcash-testnet differ from earlier burner derivations (different
  standard paths: AWK TON V5R1 m/44'/607'/0', NEAR m/44'/397'/0', Zcash
  testnet coin-type 1) — address-only, no funds moved, flagged not hidden.
- Hoodi Testnet added (560048, https://ethereum-hoodi-rpc.publicnode.com,
  explorer https://hoodi.etherscan.io); burner 1.0 ETH verified live.

## Packages (exact pins, NOTICE has integrity hashes)
@anywalletkit/core 0.12.0 · keyring 0.4.1 · wallet-evm 0.9.2 ·
wallet-solana 0.6.6 · wallet-btc 0.4.6 · wallet-ton 0.8.5 ·
wallet-tron 0.6.7 · wallet-near 0.4.6 · wallet-zcash 0.5.7 ·
buffer 6.0.3 (worker Buffer shim for @ton/core) · esbuild 0.25.5 (dev).
`npm audit signatures`: 98 packages verified registry signatures,
82 verified provenance attestations.
Bundle: extension/awk-bundle.js ~1.3 MB minified, sha256 a3f3bfc489344b14eb720b2e26c6346afa5b532ca5e89e4ce03a7fe5b74f66c0

## Vault decision
Kept ours (AES-256-GCM + PBKDF2-HMAC-SHA256 600k, RAM session key,
15-min auto-lock, password >=12, no seed export) instead of AWK
extension-kit scrypt vault: equivalent envelope class, zero migration
for v0.1 vaults (live unlock proven), WebCrypto-native. Revisit if
extension-kit router adopted wholesale.

## Egress
No telemetry endpoints in bundle (scanned). AWK default indexers
(tonapi.io, toncenter.com, mempool.space, blockchair) exist in code but
managers are constructed offline for extra chains and those hosts are
NOT in host_permissions — MV3 blocks them. Granted hosts unchanged +
Hoodi RPC (10 enumerated https hosts, storage+alarms only).

## Tests + live proof
npm test: 95 assertions ALL PASS (66 crypto + 10 shell + 19 AWK).
Live (profile-venomeum-wallet, burner): EVM/Solana exact, balances
5,082.54 USDC / VMH 998,596,751.67 / venom.vmh, connect, Arc 0x4cef52,
Robinhood 0xb626, Hoodi 0x88bb0 + 1.0 ETH balance, personal_sign
recovered to burner, Solana connect, simulation shown then rejected
4001. No transactions, no mainnet sends.
Note: bundle initially failed to load in MV3 worker (@ton/core needs
Buffer global) — fixed with esbuild inject buffer shim; caught by live
proof, not unit tests.

## Gaps / next
Sui/Aptos/Cosmos/Substrate modules (AWK doesn't cover); BTC/TON/TRON/
NEAR/Zcash sending; AWK protocol modules (swap/lending/staking);
extension-kit router adoption decision; mobile APK via AWK React
Native core (same packages, Hermes target).
