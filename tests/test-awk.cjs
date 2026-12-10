// AWK integration tests: derivation vectors (public abandon mnemonic),
// signing recovery, checksum validation, bundle egress policy.
const fs = require('fs'), path = require('path'), assert = require('assert');
let n = 0; const ok = (c, m) => { assert(c, m); console.log('ok', ++n, '-', m); };
global.self = global;
require('../extension/crypto.js'); const C = VenomeumCrypto;
require('../extension/awk-bundle.js'); const A = VenomeumAWK;
const M = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
(async () => {
  ok(A.isValidMnemonic(M) === true, 'AWK validates abandon mnemonic');
  ok(A.isValidMnemonic(M.replace(/about$/, 'abandon')) === false, 'AWK rejects bad checksum');
  const seed = await A.seedFromMnemonic(M);
  const seedOurs = await C.mnemonicToSeed(M);
  ok(Buffer.from(seed).equals(Buffer.from(seedOurs)), 'AWK seed == v0.1 seed bytes');
  const w = await A.createWallet(seed, { evmChains: { 5042002: 'https://arc-testnet.drpc.org' } });
  ok(w.addresses.evm === '0x9858EfFD232B4033E47d90003D41EC34EcaEda94', 'EVM vector m/44\'/60\'/0\'/0/0');
  ok(w.addresses.solana === 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk', 'Solana vector (Phantom path, == v0.1)');
  ok(w.addresses.btc === 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', 'BTC BIP-84 vector');
  ok(/^tb1q/.test(w.addresses.btcTestnet), 'BTC testnet tb1q');
  ok(/^UQ/.test(w.addresses.ton), 'TON V5R1 UQ address');
  ok(/^T/.test(w.addresses.tron) && w.addresses.tron.length === 34, 'TRON T address');
  ok(/^[0-9a-f]{64}$/.test(w.addresses.near), 'NEAR implicit address');
  ok(/^tm/.test(w.addresses.zcashTestnet), 'Zcash testnet tm address');
  // personal_sign via AWK == v0.1 signature (RFC6979 deterministic)
  const msg = new TextEncoder().encode('venomeum awk test');
  const sig = await w.evmSignMessage(5042002, msg);
  const evm = await C.bip32Derive(seedOurs, "m/44'/60'/0'/0/0");
  ok(sig === await C.personalSign(evm.privateKey, msg), 'AWK personal_sign == v0.1 signature');
  // typed data
  const td = { domain: { name: 'Venomeum', version: '1', chainId: 5042002 },
    types: { EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }],
             Mail: [{ name: 'contents', type: 'string' }] },
    primaryType: 'Mail', message: { contents: 'hi' } };
  const tsig = await w.evmSignTypedData(5042002, td);
  const hash = C.eip712Hash(td); const { r, s, v } = await C.ecdsaSign(evm.privateKey, hash);
  ok(tsig === '0x' + C.bytesToHex(r) + C.bytesToHex(s) + (v + 27).toString(16).padStart(2, '0'), 'AWK EIP-712 == v0.1 signature');
  // solana sign == v0.1
  const ssig = await w.solanaSignMessage(msg);
  const solSeed = await C.slip10Ed25519(seedOurs, "m/44'/501'/0'/0'");
  ok(Buffer.from(ssig).equals(Buffer.from(await C.ed25519Sign(solSeed, msg))), 'AWK Solana sign == v0.1');
  w.dispose();
  // bundle egress: no telemetry endpoints; default indexer hosts present in
  // code but NOT in host_permissions (blocked by MV3), managers offline.
  const bundle = fs.readFileSync(path.join(__dirname, '..', 'extension', 'awk-bundle.js'), 'utf8');
  ok(!/sentry\.io|posthog|mixpanel|google-analytics|segment\.io/.test(bundle), 'no telemetry endpoints in bundle');
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'extension', 'manifest.json'), 'utf8'));
  ok(!man.host_permissions.some(h => /tonapi|toncenter|mempool|blockchair/.test(h)), 'AWK default indexers not granted host permission');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  ok(Object.entries(A.versions).every(([k, v]) => pkg.dependencies[k] === v), 'AWK versions pinned exact in package.json');
  const bg = fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8');
  ok(bg.includes("importScripts('crypto.js', 'awk-bundle.js')"), 'background loads AWK bundle');
  ok(!/evmPriv|solanaSeed/.test(bg), 'no hand-rolled key material left in background');
  console.log('\nALL PASS (' + n + ' assertions)');
})().catch((e) => { console.error(e); process.exit(1); });
