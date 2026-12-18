// Venomeum Wallet — Shutter seal + Zcash transparent address (v0.4.9).
// EXPERIMENTAL: @anywalletkit/shutter 0.1.0 (Apache-2.0, exact-pinned,
// unaudited upstream, beta 0.x). Pure TS BLS12-381 IBE via @noble/curves.
// Seal/open only (Chiado testnet default, Gnosis mainnet API identity —
// registration via Shutter API costs no gas; mainnet rate limits apply).
// Encrypted-mempool send is NOT included (Gnosis mempool decommissioned
// 2026-11-25). Ciphertext never leaves the device except the identity
// registration the API performs; decryption keys are pairing-verified
// by the package before use. No telemetry in this module; the only
// network endpoints are the two Shutter API bases in the package.
import {
  ShutterApi, SHUTTER_CHIADO, SHUTTER_GNOSIS, seal, openText,
  ShutterNotYetRevealedError, encrypt, decrypt, verifyDecryptionKey,
  deriveIdentity,
} from '@anywalletkit/shutter';
import { sha256 } from '@noble/hashes/sha2.js';
import { ripemd160 } from '@noble/hashes/legacy.js';

export const SHUTTER_NETWORKS = {
  chiado: { id: 'chiado', name: 'Chiado testnet', testnet: true, preset: SHUTTER_CHIADO },
  gnosis: { id: 'gnosis', name: 'Gnosis mainnet', testnet: false, preset: SHUTTER_GNOSIS },
};

function apiFor(networkId) {
  const net = SHUTTER_NETWORKS[networkId] || SHUTTER_NETWORKS.chiado;
  // Chiado API can be slow (>15s package default seen 2026-12-18).
  return new ShutterApi({ ...net.preset, timeoutMs: 120000 });
}

// Guard: never seal secrets. Blocks 12/24-word seed-like lists and
// obvious key material. This is a safety net, not a guarantee.
export function guardSealInput(text) {
  const t = String(text || '').trim();
  if (!t) return 'Write a short note first.';
  if (t.length > 2000) return 'Note too long (max 2000 characters).';
  const words = t.toLowerCase().split(/\s+/).filter(Boolean);
  if ((words.length === 12 || words.length === 24) &&
      words.every((w) => /^[a-z]{3,8}$/.test(w))) {
    return 'Refused: that looks like a seed phrase. Never seal a seed, private key or password — Shutter notes become public at reveal time.';
  }
  if (/^(0x)?[0-9a-fA-F]{64}$/.test(t) || /xprv|BEGIN .*PRIVATE KEY/.test(t)) {
    return 'Refused: that looks like a private key. Never seal keys or passwords.';
  }
  return null;
}

export async function shutterSeal(networkId, message, revealAt) {
  const err = guardSealInput(message);
  if (err) throw new Error(err);
  if (!Number.isSafeInteger(revealAt) || revealAt <= Math.floor(Date.now() / 1000)) {
    throw new Error('Reveal time must be in the future.');
  }
  const api = apiFor(networkId);
  const sealed = await seal({ api, message: String(message), revealAt });
  return { ...sealed, venomeumNetwork: networkId || 'chiado' };
}

export async function shutterOpen(sealed) {
  const networkId = (sealed && sealed.venomeumNetwork) || 'chiado';
  const api = apiFor(networkId);
  return openText(sealed, api);
}

// ---- Zcash transparent P2PKH address (Base58Check) ----
// Version bytes: mainnet 0x1CB8 (t1…), testnet 0x1D25 (tm…).
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function base58Encode(bytes) {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  return '1'.repeat(zeros) + out;
}
export function base58Decode(str) {
  let n = 0n;
  for (const ch of str) {
    const i = B58.indexOf(ch);
    if (i < 0) throw new Error('invalid base58 character');
    n = n * 58n + BigInt(i);
  }
  let hex = n === 0n ? '' : n.toString(16);
  if (hex.length % 2) hex = '0' + hex;
  const body = hex ? Uint8Array.from(hex.match(/../g).map((h) => parseInt(h, 16))) : new Uint8Array(0);
  let zeros = 0;
  while (zeros < str.length && str[zeros] === '1') zeros++;
  const out = new Uint8Array(zeros + body.length);
  out.set(body, zeros);
  return out;
}
export function zcashAddressFromPubkey(compressedPubkey, testnet) {
  const hash160 = ripemd160(sha256(compressedPubkey));
  const version = testnet ? [0x1d, 0x25] : [0x1c, 0xb8];
  const payload = new Uint8Array([...version, ...hash160]);
  const checksum = sha256(sha256(payload)).slice(0, 4);
  return base58Encode(new Uint8Array([...payload, ...checksum]));
}
export function zcashDecode(address) {
  const raw = base58Decode(address);
  if (raw.length !== 26) throw new Error('bad Zcash address length');
  const payload = raw.slice(0, 22);
  const checksum = sha256(sha256(payload)).slice(0, 4);
  for (let i = 0; i < 4; i++) {
    if (raw[22 + i] !== checksum[i]) throw new Error('bad Zcash checksum');
  }
  const version = (raw[0] << 8) | raw[1];
  return {
    version,
    testnet: version === 0x1d25,
    mainnet: version === 0x1cb8,
    hash160: [...raw.slice(2, 22)].map((b) => b.toString(16).padStart(2, '0')).join(''),
  };
}

const api = {
  version: '0.4.9', networks: SHUTTER_NETWORKS,
  seal: shutterSeal, open: shutterOpen, guardSealInput,
  isNotYetRevealed: (e) => e instanceof ShutterNotYetRevealedError ||
    (e && e.name === 'ShutterNotYetRevealedError'),
  // low-level, for tests/vectors
  encrypt, decrypt, verifyDecryptionKey, deriveIdentity,
  zcashAddressFromPubkey, zcashDecode, base58Encode, base58Decode,
};
if (typeof window !== 'undefined') window.VenomeumShutter = api;
export default api;
