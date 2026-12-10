/* Venomeum Wallet crypto tests — public test vectors only, no real seeds. */
'use strict';
const assert = require('node:assert');
const C = require('../extension/crypto.js');

let count = 0;
function eq(actual, expected, label) { count++; assert.strictEqual(actual, expected, label); console.log('ok', count, '-', label); }
function ok(cond, label) { count++; assert.ok(cond, label); console.log('ok', count, '-', label); }
const hex = (b) => C.bytesToHex(b);

/* --- independent secp256k1 recovery helpers (affine, test-only) --- */
const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G = { x: 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
            y: 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n };
const mod = (a, m) => ((a % m) + m) % m;
function modPow(b, e, m) { let r = 1n; b = mod(b, m); while (e) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }
const invP = (a) => modPow(a, P - 2n, P);
const invN = (a) => modPow(a, N - 2n, N);
function ptAdd(a, b) {
  if (!a) return b; if (!b) return a;
  let lam;
  if (a.x === b.x) {
    if (mod(a.y + b.y, P) === 0n) return null;
    lam = mod(3n * a.x * a.x * invP(2n * a.y), P);
  } else lam = mod((b.y - a.y) * invP(b.x - a.x), P);
  const x = mod(lam * lam - a.x - b.x, P);
  return { x, y: mod(lam * (a.x - x) - a.y, P) };
}
function ptMul(k, pt) { let r = null, a = pt; k = mod(k, N); while (k) { if (k & 1n) r = ptAdd(r, a); a = ptAdd(a, a); k >>= 1n; } return r; }
function ecrecover(hash32, r, s, v) {
  const x = r; // v<2 in our tests
  const alpha = mod(x * x * x + 7n, P);
  let y = modPow(alpha, (P + 1n) / 4n, P);
  if (Number(y & 1n) !== v) y = P - y;
  const R = { x, y };
  const z = BigInt('0x' + hex(hash32));
  const rInv = invN(r);
  const Q = ptMul(rInv, ptAdd(ptMul(s, R), ptMul(mod(-z, N), G)));
  const pub = Buffer.concat([Buffer.from(Q.x.toString(16).padStart(64, '0'), 'hex'),
                             Buffer.from(Q.y.toString(16).padStart(64, '0'), 'hex')]);
  return '0x' + hex(C.keccak256(pub).slice(12));
}
/* minimal RLP decoder for tx parsing */
function rlpDecode(buf, off = 0) {
  const b = buf[off];
  if (b < 0x80) return [buf.slice(off, off + 1), off + 1];
  if (b < 0xb8) { const l = b - 0x80; return [buf.slice(off + 1, off + 1 + l), off + 1 + l]; }
  if (b < 0xc0) { const ll = b - 0xb7; const l = parseInt(hex(buf.slice(off + 1, off + 1 + ll)) || '0', 16);
    return [buf.slice(off + 1 + ll, off + 1 + ll + l), off + 1 + ll + l]; }
  let start, len;
  if (b < 0xf8) { len = b - 0xc0; start = off + 1; }
  else { const ll = b - 0xf7; len = parseInt(hex(buf.slice(off + 1, off + 1 + ll)), 16); start = off + 1 + ll; }
  const items = []; let p = start;
  while (p < start + len) { const [item, next] = rlpDecode(buf, p); items.push(item); p = next; }
  return [items, start + len];
}
const big = (bytes) => bytes.length ? BigInt('0x' + hex(bytes)) : 0n;

(async () => {
  /* helpers */
  eq(hex(C.hexToBytes('0xdeadBEEF')), 'deadbeef', 'hex roundtrip');
  eq(hex(C.concatBytes(C.utf8('ab'), C.utf8('c'))), hex(C.utf8('abc')), 'concatBytes/utf8');

  /* keccak256 */
  eq(hex(C.keccak256(new Uint8Array(0))),
     'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470', 'keccak256 empty');
  eq(hex(C.keccak256(C.utf8('abc'))),
     '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45', 'keccak256 abc');
  ok(C.keccak256(new Uint8Array(200).fill(0x61)).length === 32 &&
     hex(C.keccak256(new Uint8Array(200).fill(0x61))) !== hex(C.keccak256(new Uint8Array(135).fill(0x61))),
     'keccak256 multi-block (>136B)');

  /* sha2 / pbkdf2 */
  eq(hex(await C.sha256(C.utf8('abc'))),
     'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'sha256 abc');
  eq(hex(await C.sha512(C.utf8('abc'))),
     'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
     'sha512 abc');
  eq(hex(await C.pbkdf2Sha256('password', C.utf8('salt'), 1, 32)),
     '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b', 'pbkdf2-sha256 vector');

  /* BIP39 TREZOR vector */
  const mnemonic = Array(11).fill('abandon').concat('about').join(' ');
  const seedTrezor = await C.mnemonicToSeed(mnemonic, 'TREZOR');
  eq(hex(seedTrezor),
     'c55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04',
     'BIP39 abandon..about / TREZOR seed');
  const seed = await C.mnemonicToSeed(mnemonic);
  ok(seed.length === 64 && hex(seed) !== hex(seedTrezor), 'BIP39 no-passphrase seed differs');

  /* BIP32 test vector 1 */
  const tvSeed = C.hexToBytes('000102030405060708090a0b0c0d0e0f');
  const master = await C.bip32Derive(tvSeed, 'm');
  eq(hex(master.privateKey), 'e8f32e723decf4051aefac8e2c93c9c5b214313817cdb01a1494b917c8436b35', 'BIP32 tv1 master priv');
  eq(hex(master.chainCode), '873dff81c02f525623fd1fe5167eac3a55a049de3d314bb42ee227ffed37d508', 'BIP32 tv1 master chain');
  const m0h = await C.bip32Derive(tvSeed, "m/0'");
  eq(hex(m0h.privateKey), 'edb2e14f9ee77d26dd93b4ecede8d16ed408ce149b6cd80b0715a2d911a0afea', "BIP32 tv1 m/0' priv");

  /* EVM derivation, known address for abandon..about */
  const evm = await C.bip32Derive(seed, "m/44'/60'/0'/0/0");
  // NB: task brief wrote ...D41ec34... but EIP-55 checksum gives ...D41EC34...
  // (keccak of lowercase addr has nibbles e,8 at those positions, both >=8).
  eq(C.evmAddress(evm.privateKey), '0x9858EfFD232B4033E47d90003D41EC34EcaEda94',
     "EVM m/44'/60'/0'/0/0 abandon..about address");
  ok(C.secp256k1PublicKey(evm.privateKey).length === 65 &&
     C.secp256k1PublicKey(evm.privateKey)[0] === 0x04, 'secp256k1 uncompressed pubkey shape');
  eq(C.evmAddress(C.hexToBytes('00'.repeat(31) + '01')),
     '0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf', 'privkey=1 address (EIP-55)');

  /* ECDSA RFC6979 determinism + low-s + recovery */
  const hash = C.keccak256(C.utf8('venomeum test'));
  const sig1 = await C.ecdsaSign(evm.privateKey, hash);
  const sig2 = await C.ecdsaSign(evm.privateKey, hash);
  eq(hex(sig1.r) + hex(sig1.s), hex(sig2.r) + hex(sig2.s), 'RFC6979 deterministic');
  ok(big(sig1.s) <= N / 2n, 'low-s');
  eq(ecrecover(hash, big(sig1.r), big(sig1.s), sig1.v & 1),
     C.evmAddress(evm.privateKey).toLowerCase(), 'ecdsa ecrecover matches signer');

  /* personal_sign EIP-191 */
  const msg = C.utf8('hello venomeum');
  const psig = await C.personalSign(evm.privateKey, msg);
  ok(/^0x[0-9a-f]{130}$/.test(psig), 'personal_sign 65-byte hex');
  const pBytes = C.hexToBytes(psig);
  const pHash = C.keccak256(C.concatBytes(C.utf8('\x19Ethereum Signed Message:\n' + msg.length), msg));
  eq(ecrecover(pHash, big(pBytes.slice(0, 32)), big(pBytes.slice(32, 64)), pBytes[64] - 27),
     C.evmAddress(evm.privateKey).toLowerCase(), 'personal_sign ecrecover matches signer');

  /* RLP vectors */
  eq(hex(C.rlpEncode(C.utf8('dog'))), '83646f67', 'RLP "dog"');
  eq(hex(C.rlpEncode(new Uint8Array(0))), '80', 'RLP empty string');
  eq(hex(C.rlpEncode([])), 'c0', 'RLP empty list');
  eq(hex(C.rlpEncode(1024n)), '820400', 'RLP 1024');
  eq(hex(C.rlpEncode([[], [[]], [[], [[]]]])), 'c7c0c1c0c3c0c1c0', 'RLP nested lists');
  eq(hex(C.rlpEncode(0n)), '80', 'RLP zero = empty');

  /* EIP-155 legacy example from the EIP */
  const legacy = await C.signLegacy(C.hexToBytes('46'.repeat(32)), {
    chainId: 1, nonce: 9, gasPrice: 20000000000n, gasLimit: 21000,
    to: '0x3535353535353535353535353535353535353535', value: 1000000000000000000n, data: '0x' });
  eq(legacy.raw,
     '0xf86c098504a817c800825208943535353535353535353535353535353535353535880de0b6b3a76400008025a028ef61340bd939bc2195fe537567866003e1a15d3c71ff63e1590620aa636276a067cbe9d8997f761aecb703304b3800ccf555c9f3dc64214b297fb1966a3b6d83',
     'EIP-155 example signed tx exact');
  eq(legacy.hash, '0x' + hex(C.keccak256(C.hexToBytes(legacy.raw))), 'legacy tx hash = keccak(raw)');

  /* EIP-1559 sign + parse + recover */
  const tx1559 = { chainId: 5042002, nonce: 3, maxPriorityFeePerGas: 1000000000n,
    maxFeePerGas: 2000000000n, gasLimit: 21000,
    to: '0x3535353535353535353535353535353535353535', value: 12345n, data: '0x',
    accessList: [{ address: '0x0000000000000000000000000000000000000001',
                   storageKeys: ['0x' + '00'.repeat(31) + '01'] }] };
  const signed = await C.signEip1559(evm.privateKey, tx1559);
  const rawBytes = C.hexToBytes(signed.raw);
  eq(rawBytes[0], 0x02, 'EIP-1559 type byte 0x02');
  const [fields] = rlpDecode(rawBytes, 1);
  eq(fields.length, 12, 'EIP-1559 signed field count');
  eq(big(fields[0]), 5042002n, 'EIP-1559 chainId roundtrip');
  eq(big(fields[1]), 3n, 'EIP-1559 nonce roundtrip');
  ok(big(fields[9]) === 0n || big(fields[9]) === 1n, 'EIP-1559 yParity 0/1');
  ok(big(fields[10]) > 0n && big(fields[11]) > 0n && big(fields[11]) <= N / 2n, 'EIP-1559 r/s sane, low-s');
  eq(signed.hash, '0x' + hex(C.keccak256(rawBytes)), 'EIP-1559 hash = keccak(raw)');
  const signingFields = [5042002n, 3n, 1000000000n, 2000000000n, 21000n,
    C.hexToBytes(tx1559.to), 12345n, new Uint8Array(0),
    [[C.hexToBytes(tx1559.accessList[0].address), [C.hexToBytes(tx1559.accessList[0].storageKeys[0])]]]];
  const signHash = C.keccak256(C.concatBytes(new Uint8Array([2]), C.rlpEncode(signingFields)));
  eq(ecrecover(signHash, big(fields[10]), big(fields[11]), Number(big(fields[9]))),
     C.evmAddress(evm.privateKey).toLowerCase(), 'EIP-1559 ecrecover matches signer');
  const signed2 = await C.signEip1559(evm.privateKey, tx1559);
  eq(signed2.raw, signed.raw, 'EIP-1559 deterministic (RFC6979)');

  /* EIP-712 Ether Mail example (spec): encodeType exact + self-consistency.
     Hash constants are NOT asserted from memory (per task instruction). */
  const mail = {
    types: {
      EIP712Domain: [
        { name: 'name', type: 'string' }, { name: 'version', type: 'string' },
        { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }],
      Person: [{ name: 'name', type: 'string' }, { name: 'wallet', type: 'address' }],
      Mail: [{ name: 'from', type: 'Person' }, { name: 'to', type: 'Person' },
             { name: 'contents', type: 'string' }] },
    primaryType: 'Mail',
    domain: { name: 'Ether Mail', version: '1', chainId: 1,
              verifyingContract: '0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC' },
    message: {
      from: { name: 'Cow', wallet: '0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826' },
      to: { name: 'Bob', wallet: '0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB' },
      contents: 'Hello, Bob!' } };
  eq(C.eip712EncodeType(mail.types, 'Mail'),
     'Mail(Person from,Person to,string contents)Person(string name,address wallet)',
     'EIP-712 encodeType Ether Mail');
  const h1 = C.eip712Hash(mail);
  ok(h1.length === 32, 'EIP-712 hash 32 bytes');
  eq(hex(C.eip712Hash(mail)), hex(h1), 'EIP-712 deterministic');
  const mail2 = JSON.parse(JSON.stringify(mail)); mail2.message.contents = 'Hello, Alice!';
  ok(hex(C.eip712Hash(mail2)) !== hex(h1), 'EIP-712 hash changes with contents');
  const mail3 = JSON.parse(JSON.stringify(mail)); mail3.domain.chainId = 2;
  ok(hex(C.eip712Hash(mail3)) !== hex(h1), 'EIP-712 hash changes with domain chainId');
  ok(hex(C.eip712DomainSeparator(mail)) !== hex(C.eip712HashStruct(mail.types, 'Mail', mail.message)),
     'EIP-712 domain separator != struct hash');
  /* arrays + bytes32 + int negative + inferred domain */
  const arrData = {
    types: { Thing: [{ name: 'vals', type: 'uint256[]' }, { name: 'tag', type: 'bytes32' },
                     { name: 'delta', type: 'int256' }, { name: 'flag', type: 'bool' },
                     { name: 'blob', type: 'bytes' }] },
    primaryType: 'Thing',
    domain: { name: 'Test', chainId: 1 },
    message: { vals: [1n, 2n, 3n], tag: '0x' + '11'.repeat(32), delta: -5n, flag: true, blob: '0xdead' } };
  const ah = C.eip712Hash(arrData);
  ok(ah.length === 32 && hex(C.eip712Hash(arrData)) === hex(ah), 'EIP-712 arrays/bytes32/int/bool/bytes + inferred domain');
  const arr2 = { ...arrData, message: { ...arrData.message, vals: [1n, 2n, 4n] } };
  ok(hex(C.eip712Hash(arr2)) !== hex(ah), 'EIP-712 array element changes hash');

  /* Ed25519 RFC 8032 test vector 1 */
  const edSeed = C.hexToBytes('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60');
  eq(hex(await C.ed25519PublicKey(edSeed)),
     'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', 'Ed25519 RFC8032 pubkey');
  const edSig = await C.ed25519Sign(edSeed, new Uint8Array(0));
  eq(hex(edSig),
     'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b',
     'Ed25519 RFC8032 signature (empty msg)');
  ok(await C.ed25519Verify(await C.ed25519PublicKey(edSeed), new Uint8Array(0), edSig),
     'Ed25519 verify accepts');
  ok(!(await C.ed25519Verify(await C.ed25519PublicKey(edSeed), C.utf8('x'), edSig)),
     'Ed25519 verify rejects wrong msg');

  /* SLIP-0010 + Solana */
  const solSeed = await C.slip10Ed25519(seed, "m/44'/501'/0'/0'");
  ok(solSeed.length === 32, 'SLIP-0010 seed 32 bytes');
  eq(hex(await C.slip10Ed25519(seed, "m/44'/501'/0'/0'")), hex(solSeed), 'SLIP-0010 deterministic');
  let threw = false;
  try { await C.slip10Ed25519(seed, "m/44'/501'/0'/0"); } catch (e) { threw = true; }
  ok(threw, 'SLIP-0010 rejects non-hardened');
  const solAddr = await C.solanaAddress(seed);
  ok(solAddr.length >= 32 && solAddr.length <= 44, 'Solana address base58 length sane: ' + solAddr);
  eq(C.base58Decode(solAddr).length, 32, 'Solana address decodes to 32 bytes');
  eq(await C.solanaAddress(seed), solAddr, 'Solana derivation deterministic');
  eq(solAddr, C.base58Encode(await C.ed25519PublicKey(solSeed)), 'Solana address = base58(ed25519 pub)');

  /* Base58 */
  eq(C.base58Encode(C.utf8('hello world')), 'StV1DL6CwTryKyV', 'base58 "hello world"');
  eq(hex(C.base58Decode('StV1DL6CwTryKyV')), hex(C.utf8('hello world')), 'base58 decode roundtrip');
  eq(C.base58Encode(new Uint8Array([0, 0, 1])), '112', 'base58 leading zeros');
  eq(hex(C.base58Decode('112')), '000001', 'base58 leading-zero decode');

  /* AES-GCM vault roundtrip */
  const vaultKey = await C.pbkdf2Sha256('correct horse', C.utf8('salt1234'), 100000, 32);
  const enc = await C.aesGcmEncrypt(vaultKey, C.utf8('vault plaintext'));
  ok(enc.iv.length === 12 && enc.ciphertext.length > 15, 'AES-GCM iv/ciphertext shape');
  eq(new TextDecoder().decode(await C.aesGcmDecrypt(vaultKey, enc.iv, enc.ciphertext)),
     'vault plaintext', 'AES-GCM roundtrip (iv,ct args)');
  eq(new TextDecoder().decode(await C.aesGcmDecrypt(vaultKey, enc)),
     'vault plaintext', 'AES-GCM roundtrip (object arg)');
  let aesThrew = false;
  try { await C.aesGcmDecrypt(await C.sha256(C.utf8('wrong')), enc.iv, enc.ciphertext); }
  catch (e) { aesThrew = true; }
  ok(aesThrew, 'AES-GCM wrong key rejected');
  const enc2 = await C.aesGcmEncrypt(vaultKey, C.utf8('vault plaintext'));
  ok(hex(enc2.iv) !== hex(enc.iv), 'AES-GCM fresh IV per encryption');

  console.log('\nALL PASS (' + count + ' assertions)');
})().catch((e) => { console.error('FAIL:', e); process.exit(1); });
