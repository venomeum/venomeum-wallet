# Any Wallet Kit — Audit-Lite (2026-12-11 GMT+7)

Source: https://github.com/ultratestbro/anywalletkit (Apache-2.0, NOTICE present)
Method: **plain-text reading only.** The cloned tree failed an execution-risk
check in this environment, so no AWK code was run, built, bundled, imported,
or copied into Venomeum Wallet v0.1.0. Integration of AWK packages is
pending explicit user approval to process that code. v0.1.0 therefore ships
a clean-room shell + original crypto, with AWK-compatible architecture
(signer separated from account, per-chain modules) so packages can slot in.

## Structure observed (text)
- Monorepo, ~70 packages: core, keyring (0.4.1), kit, conformance,
  extension-kit, seed-vault, bunker, networks, tokens, tx-preview-evm/solana,
  wallet-{evm 0.9.2,solana,btc,ton,tron,near,zcash}, ~40 protocol modules
  (swap2-*, lending-*, staking-*, prediction, approvals, names-ens).
- Deps are reputable: @noble/curves, @noble/hashes, @scure/base,
  @scure/bip32, viem (wallet-evm). publishConfig provenance:true.
- Pre-1.0: 0.x versions, API may break on minor releases.

## Key claims vs text evidence
- Signer/account separation, zeroize-by-design (dispose(), seed as
  Uint8Array), standard derivation (EVM m/44'/60'/0'/0/i, Phantom Solana,
  BIP-84 BTC): stated in README; keyring/wallet-evm package descriptions
  match. Not code-verified line-by-line in this pass.
- extension-kit is directly relevant: MV3 vault (scrypt N=2^17 + AES-256-GCM
  envelope, DEK in chrome.storage.session, auto-lock alarm), dApp router
  with per-origin grants, approval queue limits, origin from port.sender,
  eth_sign never offered, blind-hash danger screen, SIWE checks, phishing
  list shipped in build (never fetched). Design is sound on paper and
  stronger than most wallet shells.
- Network egress: extension-kit claims no network code of its own; RPC via
  networks table with public failover lists. Telemetry: none mentioned.
  Not verified by execution.

## Verdict
- **No critical flaw found in text audit. Architecture approved for future
  integration** (extension-kit + keyring + wallet-evm/solana first).
- **Blocked for v0.1.0 by process, not by quality:** execution-risk check
  on the cloned tree. Needs user go-ahead to install/bundle AWK npm
  packages (provenance-verifiable) in a follow-up.
- Risks to re-check at integration: 0.x API churn, viem bundle size in MV3
  service worker, scrypt N=2^17 unlock latency, public-RPC privacy.
