// Venomeum Wallet — Substrate ecosystem bridge (v0.4.8).
// sr25519 + SS58 via @polkadot/util-crypto (Apache-2.0, pinned 14.0.3).
// Bundled with esbuild into mobile assets (substrate-bundle.js). No
// telemetry, no network calls in this module — RPC lives in index.html.
//
// Derivation (honest scope): the vault stores the BIP39 seed, not the
// phrase, so the Substrate mini-secret is derived deterministically from
// that seed: blake2b-256(seed || "venomeum/substrate/sr25519/v1/<index>").
// Same phrase + Venomeum Wallet => same Substrate account, always.
// NOTE: importing the phrase into Polkadot.js/Talisman derives a
// DIFFERENT Substrate account (they use mnemonic->mini-secret directly);
// mnemonicAddress() below implements that standard path and is verified
// against the Polkadot.js test vector, but the wallet UI never asks for
// or handles the phrase after onboarding.
import {
  blake2AsU8a, cryptoWaitReady, decodeAddress, encodeAddress,
  mnemonicToMiniSecret, sr25519PairFromSeed, sr25519Sign, sr25519Verify,
  xxhashAsU8a,
} from '@polkadot/util-crypto';
import { hexToU8a, stringToU8a, u8aConcat, u8aToHex, u8aWrapBytes } from '@polkadot/util';

export const SUBSTRATE_NETWORKS = [
  // Testnets first (wallet default mode).
  { id: 'flop-testnet', name: 'Flop Testnet', symbol: 'FLOP', decimals: 18, prefix: 42, testnet: true,
    rpcs: ['https://testnet.flop.network'], wss: 'wss://testnet.flop.network',
    faucet: 'https://faucet.flop.network', explorer: 'https://explorer.testnet.flop.network' },
  { id: 'westend', name: 'Westend', symbol: 'WND', decimals: 12, prefix: 42, testnet: true,
    rpcs: ['https://westend-rpc.polkadot.io', 'https://westend-rpc.dwellir.com'],
    wss: 'wss://westend-rpc.polkadot.io', faucet: 'https://faucet.polkadot.io/',
    explorer: 'https://westend.subscan.io' },
  { id: 'paseo', name: 'Paseo', symbol: 'PAS', decimals: 10, prefix: 0, testnet: true,
    rpcs: ['https://paseo-rpc.polkadot.io', 'https://paseo.rpc.amforc.com'],
    wss: 'wss://paseo-rpc.polkadot.io', faucet: 'https://faucet.polkadot.io/paseo',
    explorer: 'https://paseo.subscan.io' },
  // Mainnets (REAL VALUE — wallet mainnet confirm applies).
  { id: 'polkadot', name: 'Polkadot', symbol: 'DOT', decimals: 10, prefix: 0, testnet: false,
    rpcs: ['https://rpc.polkadot.io', 'https://polkadot-rpc.dwellir.com'],
    wss: 'wss://rpc.polkadot.io', explorer: 'https://polkadot.subscan.io' },
  { id: 'kusama', name: 'Kusama', symbol: 'KSM', decimals: 12, prefix: 2, testnet: false,
    rpcs: ['https://kusama-rpc.polkadot.io', 'https://kusama-rpc.dwellir.com'],
    wss: 'wss://kusama-rpc.polkadot.io', explorer: 'https://kusama.subscan.io' },
  { id: 'astar', name: 'Astar', symbol: 'ASTR', decimals: 18, prefix: 5, testnet: false,
    rpcs: ['https://astar.api.onfinality.io/public', 'https://astar-rpc.dwellir.com'],
    wss: 'wss://rpc.astar.network', explorer: 'https://astar.subscan.io' },
  { id: 'acala', name: 'Acala', symbol: 'ACA', decimals: 12, prefix: 10, testnet: false,
    rpcs: ['https://acala-rpc.aca-api.network', 'https://acala-rpc.dwellir.com'],
    wss: 'wss://acala-rpc.aca-api.network', explorer: 'https://acala.subscan.io' },
  { id: 'bifrost', name: 'Bifrost', symbol: 'BNC', decimals: 12, prefix: 6, testnet: false,
    rpcs: ['https://bifrost-rpc.dwellir.com'], wss: 'wss://hk.p.bifrost-rpc.liebi.com/ws',
    explorer: 'https://bifrost.subscan.io' },
  { id: 'hydration', name: 'Hydration', symbol: 'HDX', decimals: 12, prefix: 63, testnet: false,
    rpcs: ['https://rpc.hydradx.cloud', 'https://hydration-rpc.n.dwellir.com'],
    wss: 'wss://rpc.hydradx.cloud', explorer: 'https://hydration.subscan.io' },
];

let readyPromise = null;
export function substrateReady() {
  if (!readyPromise) readyPromise = cryptoWaitReady();
  return readyPromise;
}

function accountFromMiniSecret(miniSecret) {
  const pair = sr25519PairFromSeed(miniSecret);
  const publicKey = pair.publicKey;
  return {
    publicKeyHex: u8aToHex(publicKey),
    addressFor(prefix) { return encodeAddress(publicKey, prefix); },
    // Polkadot.js extension signRaw semantics: message wrapped in
    // <Bytes>...</Bytes> (unless already wrapped) before sr25519 signing.
    signRaw(dataHex) {
      const data = hexToU8a(dataHex);
      const wrapped = u8aWrapBytes(data);
      const sig = sr25519Sign(wrapped, pair);
      return u8aToHex(sig);
    },
    verifyRaw(dataHex, signatureHex) {
      return sr25519Verify(u8aWrapBytes(hexToU8a(dataHex)), hexToU8a(signatureHex), publicKey);
    },
  };
}

export async function deriveSubstrateFromSeed(seed, accountIndex) {
  await substrateReady();
  const idx = Number.isInteger(accountIndex) && accountIndex >= 0 ? accountIndex : 0;
  const miniSecret = blake2AsU8a(
    u8aConcat(seed, stringToU8a('venomeum/substrate/sr25519/v1/' + idx)), 256);
  const account = accountFromMiniSecret(miniSecret);
  miniSecret.fill(0);
  return account;
}

// Standard Polkadot.js path (mnemonic -> mini-secret -> sr25519).
// Used by tests for the known vector; the wallet never re-asks the phrase.
export async function mnemonicAddress(mnemonic, prefix) {
  await substrateReady();
  const account = accountFromMiniSecret(mnemonicToMiniSecret(mnemonic));
  return { publicKeyHex: account.publicKeyHex, address: account.addressFor(prefix == null ? 42 : prefix) };
}

export function ss58Encode(publicKeyHex, prefix) {
  return encodeAddress(hexToU8a(publicKeyHex), prefix);
}
export function ss58Decode(address) {
  const pub = decodeAddress(address);
  return u8aToHex(pub);
}
export function isValidSs58(address) {
  try { decodeAddress(address); return true; } catch (_) { return false; }
}

// System.Account storage key: twox128("System") ++ twox128("Account")
// ++ blake2_128concat(accountId).
export function systemAccountKey(publicKeyHex) {
  const pub = hexToU8a(publicKeyHex);
  return u8aToHex(u8aConcat(
    xxhashAsU8a('System', 128), xxhashAsU8a('Account', 128),
    blake2AsU8a(pub, 128), pub));
}

function u128le(bytes, offset) {
  let v = 0n;
  for (let i = 15; i >= 0; i--) v = (v << 8n) | BigInt(bytes[offset + i]);
  return v;
}
function u32le(bytes, offset) {
  return (bytes[offset] | (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}
// AccountInfo { nonce, consumers, providers, sufficients: u32,
//   data: { free, reserved, frozen, flags: u128 } } (older runtimes:
//   miscFrozen/feeFrozen in the last two slots — same layout).
export function decodeAccountInfo(hex) {
  if (!hex || hex === '0x') return { nonce: 0, free: '0', reserved: '0', frozen: '0' };
  const b = hexToU8a(hex);
  if (b.length < 80) throw new Error('AccountInfo too short: ' + b.length + ' bytes');
  return {
    nonce: u32le(b, 0),
    free: u128le(b, 16).toString(),
    reserved: u128le(b, 32).toString(),
    frozen: u128le(b, 48).toString(),
  };
}

export function formatUnits(raw, decimals) {
  const v = BigInt(raw);
  const d = BigInt(decimals);
  const base = 10n ** d;
  const whole = v / base;
  let frac = (v % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  if (frac.length > 6) frac = frac.slice(0, 6).replace(/0+$/, '');
  return frac ? whole.toString() + '.' + frac : whole.toString();
}

const api = {
  version: '0.4.8', networks: SUBSTRATE_NETWORKS, ready: substrateReady,
  deriveFromSeed: deriveSubstrateFromSeed, mnemonicAddress,
  ss58Encode, ss58Decode, isValidSs58, systemAccountKey,
  decodeAccountInfo, formatUnits,
};
if (typeof window !== 'undefined') window.VenomeumSubstrate = api;
export default api;
