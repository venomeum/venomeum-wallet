/*
 * Venomeum Wallet v0.1.0 — clean-room crypto module.
 * Original implementation written from public specifications only:
 * Keccak (FIPS 202 / Keccak-f[1600]), secp256k1 (SEC 2), BIP32, BIP39,
 * SLIP-0010, Ed25519 (RFC 8032), RFC 6979, RLP, EIP-155, EIP-1559,
 * EIP-191, EIP-712, EIP-55, Base58 (Bitcoin alphabet).
 * No third-party code. Works as MV3 service-worker script (global
 * VenomeumCrypto via importScripts) and in Node (module.exports).
 * Hash/HMAC/PBKDF2/AES-GCM use WebCrypto (globalThis.crypto.subtle),
 * available in MV3 service workers and Node >= 19.
 */
(function (global) {
  'use strict';

  /* ---------------- byte helpers ---------------- */
  function bytesToHex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  }
  function hexToBytes(hex) {
    if (typeof hex !== 'string') throw new TypeError('hex string expected');
    var h = hex.startsWith('0x') || hex.startsWith('0X') ? hex.slice(2) : hex;
    if (h.length % 2) h = '0' + h;
    if (!/^[0-9a-fA-F]*$/.test(h)) throw new Error('invalid hex');
    var out = new Uint8Array(h.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
    return out;
  }
  function concatBytes() {
    var parts = Array.prototype.slice.call(arguments);
    var len = 0, i;
    for (i = 0; i < parts.length; i++) len += parts[i].length;
    var out = new Uint8Array(len), off = 0;
    for (i = 0; i < parts.length; i++) { out.set(parts[i], off); off += parts[i].length; }
    return out;
  }
  function utf8(str) { return new TextEncoder().encode(String(str)); }
  function toBytes(x) {
    if (x instanceof Uint8Array) return x;
    if (typeof x === 'string') return x.startsWith('0x') ? hexToBytes(x) : utf8(x);
    if (Array.isArray(x)) return Uint8Array.from(x);
    throw new TypeError('bytes expected');
  }
  function bytesToBigInt(bytes) {
    var n = 0n;
    for (var i = 0; i < bytes.length; i++) n = (n << 8n) | BigInt(bytes[i]);
    return n;
  }
  function bigIntToBytes(n, len) {
    if (n < 0n) throw new Error('negative');
    var hex = n.toString(16);
    if (hex.length % 2) hex = '0' + hex;
    var b = n === 0n ? new Uint8Array(0) : hexToBytes(hex);
    if (len === undefined) return b;
    if (b.length > len) throw new Error('integer too large');
    var out = new Uint8Array(len);
    out.set(b, len - b.length);
    return out;
  }
  function toBigIntVal(x) {
    if (typeof x === 'bigint') return x;
    if (typeof x === 'number') return BigInt(x);
    if (typeof x === 'string') return x.startsWith('0x') || x.startsWith('0X') ? BigInt(x) : BigInt(x);
    if (x instanceof Uint8Array) return bytesToBigInt(x);
    if (x === null || x === undefined) return 0n;
    throw new TypeError('integer expected');
  }
  function mod(a, m) { var r = a % m; return r >= 0n ? r : r + m; }
  function modPow(base, exp, m) {
    var result = 1n; base = mod(base, m);
    while (exp > 0n) {
      if (exp & 1n) result = (result * base) % m;
      base = (base * base) % m;
      exp >>= 1n;
    }
    return result;
  }
  function modInv(a, m) { return modPow(mod(a, m), m - 2n, m); } // prime modulus

  /* ---------------- Keccak-256 (Keccak-f[1600], rate 136) ---------------- */
  var KECCAK_RC = [
    0x0000000000000001n,0x0000000000008082n,0x800000000000808an,0x8000000080008000n,
    0x000000000000808bn,0x0000000080000001n,0x8000000080008081n,0x8000000000008009n,
    0x000000000000008an,0x0000000000000088n,0x0000000080008009n,0x000000008000000an,
    0x000000008000808bn,0x800000000000008bn,0x8000000000008089n,0x8000000000008003n,
    0x8000000000008002n,0x8000000000000080n,0x000000000000800an,0x800000008000000an,
    0x8000000080008081n,0x8000000000008080n,0x0000000080000001n,0x8000000080008008n];
  // rotation offsets r[x][y], flattened x+5y
  var KECCAK_ROT = [
    0,1,62,28,27, 36,44,6,55,20, 3,10,43,25,39, 41,45,15,21,8, 18,2,61,56,14];
  var MASK64 = (1n << 64n) - 1n;
  function rotl64(x, n) {
    if (n === 0) return x & MASK64;
    var b = BigInt(n);
    return ((x << b) | (x >> (64n - b))) & MASK64;
  }
  function keccakF(state) { // state: BigInt[25], index x+5y
    for (var round = 0; round < 24; round++) {
      var C = [], D = [], x, y;
      for (x = 0; x < 5; x++) C[x] = state[x] ^ state[x+5] ^ state[x+10] ^ state[x+15] ^ state[x+20];
      for (x = 0; x < 5; x++) D[x] = C[(x+4)%5] ^ rotl64(C[(x+1)%5], 1);
      for (x = 0; x < 5; x++) for (y = 0; y < 5; y++) state[x+5*y] ^= D[x];
      var B = new Array(25);
      for (x = 0; x < 5; x++) for (y = 0; y < 5; y++) {
        // pi: B[y][2x+3y] = rot(A[x][y])
        B[y + 5*((2*x + 3*y) % 5)] = rotl64(state[x+5*y], KECCAK_ROT[x+5*y]);
      }
      for (x = 0; x < 5; x++) for (y = 0; y < 5; y++) {
        state[x+5*y] = B[x+5*y] ^ ((~B[((x+1)%5)+5*y] & MASK64) & B[((x+2)%5)+5*y]);
      }
      state[0] ^= KECCAK_RC[round];
    }
  }
  function keccak256(input) {
    var data = toBytes(input);
    var rate = 136;
    var state = new Array(25).fill(0n);
    // pad10*1 with Keccak domain 0x01 .. 0x80
    var paddedLen = data.length + (rate - (data.length % rate));
    var padded = new Uint8Array(paddedLen);
    padded.set(data);
    padded[data.length] |= 0x01;
    padded[paddedLen - 1] |= 0x80;
    for (var off = 0; off < paddedLen; off += rate) {
      for (var i = 0; i < rate; i++) {
        var lane = (i / 8) | 0;
        state[lane] ^= BigInt(padded[off + i]) << BigInt(8 * (i % 8));
      }
      keccakF(state);
    }
    var out = new Uint8Array(32);
    for (var j = 0; j < 32; j++) {
      out[j] = Number((state[(j/8)|0] >> BigInt(8 * (j % 8))) & 0xffn);
    }
    return out;
  }

  /* ---------------- WebCrypto hashes / HMAC / PBKDF2 ---------------- */
  function subtle() {
    if (!global.crypto || !global.crypto.subtle) throw new Error('WebCrypto subtle unavailable');
    return global.crypto.subtle;
  }
  async function sha256(bytes) {
    return new Uint8Array(await subtle().digest('SHA-256', toBytes(bytes)));
  }
  async function sha512(bytes) {
    return new Uint8Array(await subtle().digest('SHA-512', toBytes(bytes)));
  }
  async function hmac(hash, key, data) {
    var k = await subtle().importKey('raw', toBytes(key), { name: 'HMAC', hash: hash }, false, ['sign']);
    return new Uint8Array(await subtle().sign('HMAC', k, toBytes(data)));
  }
  function hmacSha512(key, data) { return hmac('SHA-512', key, data); }
  function hmacSha256(key, data) { return hmac('SHA-256', key, data); }
  async function pbkdf2(hash, password, salt, iterations, lengthBytes) {
    var pw = typeof password === 'string' ? utf8(password) : toBytes(password);
    var base = await subtle().importKey('raw', pw, 'PBKDF2', false, ['deriveBits']);
    var bits = await subtle().deriveBits(
      { name: 'PBKDF2', hash: hash, salt: toBytes(salt), iterations: iterations },
      base, lengthBytes * 8);
    return new Uint8Array(bits);
  }
  function pbkdf2Sha512(pw, salt, iter, len) { return pbkdf2('SHA-512', pw, salt, iter, len); }
  function pbkdf2Sha256(pw, salt, iter, len) { return pbkdf2('SHA-256', pw, salt, iter, len); }

  /* ---------------- BIP39 ---------------- */
  async function mnemonicToSeed(mnemonic, passphrase) {
    var pass = passphrase === undefined ? '' : passphrase;
    var m = String(mnemonic).normalize('NFKD');
    var salt = ('mnemonic' + String(pass)).normalize('NFKD');
    return pbkdf2Sha512(utf8(m), utf8(salt), 2048, 64);
  }

  /* ---------------- secp256k1 ---------------- */
  var P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
  var N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
  var GX = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
  var GY = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;
  // Jacobian point {x,y,z}; infinity z=0
  function jacDouble(pt) {
    if (pt.z === 0n || pt.y === 0n) return { x: 0n, y: 1n, z: 0n };
    var y2 = mod(pt.y * pt.y, P);
    var s = mod(4n * pt.x * y2, P);
    var m = mod(3n * pt.x * pt.x, P); // a=0
    var x = mod(m * m - 2n * s, P);
    var y = mod(m * (s - x) - 8n * y2 * y2, P);
    var z = mod(2n * pt.y * pt.z, P);
    return { x: x, y: y, z: z };
  }
  function jacAdd(p1, p2) {
    if (p1.z === 0n) return p2;
    if (p2.z === 0n) return p1;
    var z1z1 = mod(p1.z * p1.z, P), z2z2 = mod(p2.z * p2.z, P);
    var u1 = mod(p1.x * z2z2, P), u2 = mod(p2.x * z1z1, P);
    var s1 = mod(p1.y * p2.z * z2z2, P), s2 = mod(p2.y * p1.z * z1z1, P);
    if (u1 === u2) {
      if (s1 !== s2) return { x: 0n, y: 1n, z: 0n };
      return jacDouble(p1);
    }
    var h = mod(u2 - u1, P);
    var r = mod(s2 - s1, P);
    var h2 = mod(h * h, P), h3 = mod(h * h2, P);
    var x = mod(r * r - h3 - 2n * u1 * h2, P);
    var y = mod(r * (u1 * h2 - x) - s1 * h3, P);
    var z = mod(h * p1.z * p2.z, P);
    return { x: x, y: y, z: z };
  }
  function jacToAffine(pt) {
    if (pt.z === 0n) return null;
    var zi = modInv(pt.z, P), zi2 = mod(zi * zi, P);
    return { x: mod(pt.x * zi2, P), y: mod(pt.y * zi2 * zi, P) };
  }
  function scalarMul(k, point) {
    var pt = point || { x: GX, y: GY };
    var result = { x: 0n, y: 1n, z: 0n };
    var addend = { x: pt.x, y: pt.y, z: 1n };
    var scalar = mod(k, N);
    while (scalar > 0n) {
      if (scalar & 1n) result = jacAdd(result, addend);
      addend = jacDouble(addend);
      scalar >>= 1n;
    }
    return jacToAffine(result);
  }
  function privToBigInt(priv) {
    var d = bytesToBigInt(toBytes(priv));
    if (d === 0n || d >= N) throw new Error('invalid private key');
    return d;
  }
  function secp256k1PublicKey(priv) {
    var pt = scalarMul(privToBigInt(priv));
    return concatBytes(new Uint8Array([0x04]), bigIntToBytes(pt.x, 32), bigIntToBytes(pt.y, 32));
  }
  function secp256k1PublicKeyCompressed(priv) {
    var pt = scalarMul(privToBigInt(priv));
    return concatBytes(new Uint8Array([pt.y & 1n ? 0x03 : 0x02]), bigIntToBytes(pt.x, 32));
  }
  function checksumAddress(addrHexLower) {
    var hash = bytesToHex(keccak256(utf8(addrHexLower)));
    var out = '0x';
    for (var i = 0; i < 40; i++) {
      out += parseInt(hash[i], 16) >= 8 ? addrHexLower[i].toUpperCase() : addrHexLower[i];
    }
    return out;
  }
  function evmAddress(priv) {
    var pub = secp256k1PublicKey(priv).slice(1);
    var hash = keccak256(pub);
    return checksumAddress(bytesToHex(hash.slice(12)));
  }

  /* ---------------- BIP32 (secp256k1) ---------------- */
  function parsePath(path) {
    if (typeof path !== 'string') throw new TypeError('path string expected');
    var parts = path.split('/').filter(function (s) { return s.length; });
    if (parts[0] === 'm' || parts[0] === 'M') parts.shift();
    return parts.map(function (part) {
      var hardened = /['hH]$/.test(part);
      var num = parseInt(hardened ? part.slice(0, -1) : part, 10);
      if (!Number.isInteger(num) || num < 0 || num >= 0x80000000) throw new Error('bad path component: ' + part);
      return { index: num, hardened: hardened };
    });
  }
  function ser32(i) {
    return new Uint8Array([(i >>> 24) & 0xff, (i >>> 16) & 0xff, (i >>> 8) & 0xff, i & 0xff]);
  }
  async function bip32Derive(seed, path) {
    var I = await hmacSha512(utf8('Bitcoin seed'), toBytes(seed));
    var k = I.slice(0, 32), c = I.slice(32);
    if (bytesToBigInt(k) === 0n || bytesToBigInt(k) >= N) throw new Error('invalid master key');
    var steps = parsePath(path || 'm');
    for (var s = 0; s < steps.length; s++) {
      var step = steps[s];
      var data;
      if (step.hardened) {
        data = concatBytes(new Uint8Array([0]), k, ser32(step.index + 0x80000000));
      } else {
        data = concatBytes(secp256k1PublicKeyCompressed(k), ser32(step.index));
      }
      I = await hmacSha512(c, data);
      var il = bytesToBigInt(I.slice(0, 32));
      if (il >= N) throw new Error('invalid child key (IL >= n)');
      var child = mod(il + bytesToBigInt(k), N);
      if (child === 0n) throw new Error('invalid child key (zero)');
      k = bigIntToBytes(child, 32);
      c = I.slice(32);
    }
    return { privateKey: k, chainCode: c };
  }

  /* ---------------- SLIP-0010 Ed25519 ---------------- */
  async function slip10Ed25519(seed, path) {
    var I = await hmacSha512(utf8('ed25519 seed'), toBytes(seed));
    var k = I.slice(0, 32), c = I.slice(32);
    var steps = parsePath(path || 'm');
    for (var s = 0; s < steps.length; s++) {
      if (!steps[s].hardened) throw new Error('SLIP-0010 ed25519: hardened derivation only');
      var data = concatBytes(new Uint8Array([0]), k, ser32(steps[s].index + 0x80000000));
      I = await hmacSha512(c, data);
      k = I.slice(0, 32); c = I.slice(32);
    }
    return k;
  }

  /* ---------------- ECDSA + RFC 6979 (HMAC-SHA256) ---------------- */
  async function rfc6979(privBytes, hash32, attempt) {
    // RFC 6979 section 3.2 with qlen=256, holen=32; extra entropy via
    // appended counter only used if a candidate is rejected (r/s = 0).
    var d = privToBigInt(privBytes);
    var x = bigIntToBytes(d, 32);
    var h1 = bigIntToBytes(mod(bytesToBigInt(hash32), N), 32); // bits2octets
    var V = new Uint8Array(32).fill(0x01);
    var K = new Uint8Array(32).fill(0x00);
    var seedMaterial = attempt
      ? concatBytes(x, h1, new Uint8Array([attempt & 0xff]))
      : concatBytes(x, h1);
    K = await hmacSha256(K, concatBytes(V, new Uint8Array([0x00]), seedMaterial));
    V = await hmacSha256(K, V);
    K = await hmacSha256(K, concatBytes(V, new Uint8Array([0x01]), seedMaterial));
    V = await hmacSha256(K, V);
    for (;;) {
      V = await hmacSha256(K, V);
      var candidate = bytesToBigInt(V);
      if (candidate >= 1n && candidate < N) return candidate;
      K = await hmacSha256(K, concatBytes(V, new Uint8Array([0x00])));
      V = await hmacSha256(K, V);
    }
  }
  async function ecdsaSign(priv, hash32) {
    var hash = toBytes(hash32);
    if (hash.length !== 32) throw new Error('hash32 must be 32 bytes');
    var d = privToBigInt(priv);
    var z = bytesToBigInt(hash);
    for (var attempt = 0; attempt < 100; attempt++) {
      var k = await rfc6979(toBytes(priv), hash, attempt);
      var R = scalarMul(k);
      var r = mod(R.x, N);
      if (r === 0n) continue;
      var s = mod(modInv(k, N) * mod(z + r * d, N), N);
      if (s === 0n) continue;
      var v = Number(R.y & 1n);
      if (R.x >= N) v |= 2; // vanishingly rare; kept for completeness
      if (s > N / 2n) { s = N - s; v ^= 1; } // low-s (EIP-2)
      return { r: bigIntToBytes(r, 32), s: bigIntToBytes(s, 32), v: v };
    }
    throw new Error('ecdsaSign failed');
  }
  async function personalSign(priv, messageBytes) {
    var msg = toBytes(messageBytes);
    var prefix = utf8('\x19Ethereum Signed Message:\n' + msg.length);
    var sig = await ecdsaSign(priv, keccak256(concatBytes(prefix, msg)));
    return '0x' + bytesToHex(concatBytes(sig.r, sig.s, new Uint8Array([27 + (sig.v & 1)])));
  }

  /* ---------------- RLP ---------------- */
  function rlpEncode(item) {
    if (Array.isArray(item)) {
      var payload = concatBytes.apply(null, item.map(rlpEncode));
      return concatBytes(rlpLength(payload.length, 0xc0), payload);
    }
    var bytes;
    if (item instanceof Uint8Array) bytes = item;
    else if (typeof item === 'bigint' || typeof item === 'number') {
      var v = toBigIntVal(item);
      if (v < 0n) throw new Error('RLP: negative');
      bytes = v === 0n ? new Uint8Array(0) : bigIntToBytes(v);
    } else if (typeof item === 'string') {
      bytes = item.startsWith('0x') ? hexToBytes(item) : utf8(item);
    } else if (item === null || item === undefined) bytes = new Uint8Array(0);
    else throw new TypeError('RLP: unsupported item');
    if (bytes.length === 1 && bytes[0] < 0x80) return bytes;
    return concatBytes(rlpLength(bytes.length, 0x80), bytes);
  }
  function rlpLength(len, offset) {
    if (len <= 55) return new Uint8Array([offset + len]);
    var lenBytes = bigIntToBytes(BigInt(len));
    return concatBytes(new Uint8Array([offset + 55 + lenBytes.length]), lenBytes);
  }

  /* ---------------- Ethereum transactions ---------------- */
  function txToBytes(to) {
    if (to === null || to === undefined || to === '' || to === '0x') return new Uint8Array(0);
    var b = toBytes(to);
    if (b.length !== 20) throw new Error('to must be 20 bytes');
    return b;
  }
  function txDataBytes(data) {
    if (data === null || data === undefined || data === '' || data === '0x') return new Uint8Array(0);
    return toBytes(data);
  }
  function accessListRlp(accessList) {
    return (accessList || []).map(function (entry) {
      var address, keys;
      if (Array.isArray(entry)) { address = entry[0]; keys = entry[1] || []; }
      else { address = entry.address; keys = entry.storageKeys || []; }
      return [txToBytes(address), keys.map(function (k) { return bigIntToBytes(toBigIntVal(k), 32); })];
    });
  }
  async function signEip1559(priv, tx) {
    var fields = [
      toBigIntVal(tx.chainId), toBigIntVal(tx.nonce),
      toBigIntVal(tx.maxPriorityFeePerGas), toBigIntVal(tx.maxFeePerGas),
      toBigIntVal(tx.gasLimit), txToBytes(tx.to), toBigIntVal(tx.value || 0),
      txDataBytes(tx.data), accessListRlp(tx.accessList)];
    var signingPayload = concatBytes(new Uint8Array([0x02]), rlpEncode(fields));
    var hash = keccak256(signingPayload);
    var sig = await ecdsaSign(priv, hash);
    var signed = fields.concat([BigInt(sig.v & 1), bytesToBigInt(sig.r), bytesToBigInt(sig.s)]);
    var raw = concatBytes(new Uint8Array([0x02]), rlpEncode(signed));
    return { raw: '0x' + bytesToHex(raw), hash: '0x' + bytesToHex(keccak256(raw)) };
  }
  async function signLegacy(priv, tx) {
    var base = [
      toBigIntVal(tx.nonce), toBigIntVal(tx.gasPrice), toBigIntVal(tx.gasLimit),
      txToBytes(tx.to), toBigIntVal(tx.value || 0), txDataBytes(tx.data)];
    var chainId = tx.chainId === undefined || tx.chainId === null ? null : toBigIntVal(tx.chainId);
    var signingFields = chainId === null ? base : base.concat([chainId, 0n, 0n]);
    var hash = keccak256(rlpEncode(signingFields));
    var sig = await ecdsaSign(priv, hash);
    var v = chainId === null
      ? BigInt(27 + (sig.v & 1))
      : chainId * 2n + 35n + BigInt(sig.v & 1);
    var raw = rlpEncode(base.concat([v, bytesToBigInt(sig.r), bytesToBigInt(sig.s)]));
    return { raw: '0x' + bytesToHex(raw), hash: '0x' + bytesToHex(keccak256(raw)) };
  }

  /* ---------------- EIP-712 ---------------- */
  function eip712BaseType(type) { return type.replace(/(\[\d*\])+$/, ''); }
  function eip712Deps(types, primary, found) {
    found = found || {};
    var fields = types[primary];
    if (!fields) return found;
    fields.forEach(function (f) {
      var base = eip712BaseType(f.type);
      if (types[base] && !found[base]) { found[base] = true; eip712Deps(types, base, found); }
    });
    return found;
  }
  function eip712EncodeType(types, primary) {
    var deps = Object.keys(eip712Deps(types, primary)).filter(function (d) { return d !== primary; }).sort();
    return [primary].concat(deps).map(function (name) {
      return name + '(' + types[name].map(function (f) { return f.type + ' ' + f.name; }).join(',') + ')';
    }).join('');
  }
  function eip712EncodeValue(types, type, value) {
    var arrayMatch = type.match(/^(.*)\[(\d*)\]$/);
    if (arrayMatch) {
      if (!Array.isArray(value)) throw new Error('EIP-712: array expected for ' + type);
      var inner = arrayMatch[1];
      return keccak256(concatBytes.apply(null,
        value.map(function (v) { return eip712EncodeValue(types, inner, v); })));
    }
    if (types[type]) return eip712HashStruct(types, type, value);
    if (type === 'string') return keccak256(utf8(String(value)));
    if (type === 'bytes') return keccak256(toBytes(value));
    if (type === 'address') return bigIntToBytes(toBigIntVal(value), 32);
    if (type === 'bool') return bigIntToBytes(value ? 1n : 0n, 32);
    var bytesN = type.match(/^bytes(\d+)$/);
    if (bytesN) {
      var b = toBytes(value), n = parseInt(bytesN[1], 10);
      if (b.length !== n) throw new Error('EIP-712: ' + type + ' length mismatch');
      var out = new Uint8Array(32); out.set(b); return out;
    }
    var intMatch = type.match(/^(u?int)(\d*)$/);
    if (intMatch) {
      var v = toBigIntVal(value);
      return bigIntToBytes(mod(v, 1n << 256n), 32); // two's complement for negatives
    }
    throw new Error('EIP-712: unsupported type ' + type);
  }
  function eip712HashStruct(types, primary, data) {
    var typeHash = keccak256(utf8(eip712EncodeType(types, primary)));
    var parts = [typeHash];
    (types[primary] || []).forEach(function (f) {
      parts.push(eip712EncodeValue(types, f.type, data ? data[f.name] : undefined));
    });
    return keccak256(concatBytes.apply(null, parts));
  }
  function eip712DomainSeparator(typedData) {
    var types = Object.assign({}, typedData.types || {});
    if (!types.EIP712Domain) {
      var domain = typedData.domain || {};
      var fieldDefs = [
        ['name', 'string'], ['version', 'string'], ['chainId', 'uint256'],
        ['verifyingContract', 'address'], ['salt', 'bytes32']];
      types.EIP712Domain = fieldDefs
        .filter(function (fd) { return domain[fd[0]] !== undefined; })
        .map(function (fd) { return { name: fd[0], type: fd[1] }; });
    }
    return eip712HashStruct(types, 'EIP712Domain', typedData.domain || {});
  }
  function eip712Hash(typedData) {
    var domainSep = eip712DomainSeparator(typedData);
    var structHash = eip712HashStruct(typedData.types, typedData.primaryType, typedData.message);
    return keccak256(concatBytes(new Uint8Array([0x19, 0x01]), domainSep, structHash));
  }

  /* ---------------- Ed25519 (RFC 8032, extended coordinates) ---------------- */
  var ED_P = (1n << 255n) - 19n;
  var ED_L = (1n << 252n) + 27742317777372353535851937790883648493n;
  var ED_D = mod(-121665n * modInv(121666n, ED_P), ED_P);
  var ED_I = modPow(2n, (ED_P - 1n) / 4n, ED_P);
  function edRecoverX(y) {
    var xx = mod((y * y - 1n) * modInv(ED_D * y * y + 1n, ED_P), ED_P);
    var x = modPow(xx, (ED_P + 3n) / 8n, ED_P);
    if (mod(x * x - xx, ED_P) !== 0n) x = mod(x * ED_I, ED_P);
    if (x & 1n) x = ED_P - x; // base point x is even
    return x;
  }
  var ED_BY = mod(4n * modInv(5n, ED_P), ED_P);
  var ED_BX = edRecoverX(ED_BY);
  function edPoint(x, y) { return { X: x, Y: y, Z: 1n, T: mod(x * y, ED_P) }; }
  var ED_B = edPoint(ED_BX, ED_BY);
  var ED_IDENTITY = { X: 0n, Y: 1n, Z: 1n, T: 0n };
  function edAdd(p1, p2) {
    var A = mod((p1.Y - p1.X) * (p2.Y - p2.X), ED_P);
    var Bv = mod((p1.Y + p1.X) * (p2.Y + p2.X), ED_P);
    var C = mod(2n * ED_D * p1.T * p2.T, ED_P);
    var D = mod(2n * p1.Z * p2.Z, ED_P);
    var E = mod(Bv - A, ED_P), F = mod(D - C, ED_P), G = mod(D + C, ED_P), H = mod(Bv + A, ED_P);
    return { X: mod(E * F, ED_P), Y: mod(G * H, ED_P), T: mod(E * H, ED_P), Z: mod(F * G, ED_P) };
  }
  function edScalarMul(scalar, point) {
    var result = ED_IDENTITY, addend = point || ED_B, s = scalar;
    while (s > 0n) {
      if (s & 1n) result = edAdd(result, addend);
      addend = edAdd(addend, addend);
      s >>= 1n;
    }
    return result;
  }
  function edEncodePoint(pt) {
    var zi = modInv(pt.Z, ED_P);
    var x = mod(pt.X * zi, ED_P), y = mod(pt.Y * zi, ED_P);
    var bytes = bigIntToBytes(y, 32).reverse(); // little-endian
    if (x & 1n) bytes[31] |= 0x80;
    return bytes;
  }
  function edDecodePoint(bytes) {
    var b = Uint8Array.from(bytes);
    var sign = (b[31] & 0x80) !== 0;
    b[31] &= 0x7f;
    var y = bytesToBigInt(Uint8Array.from(b).reverse());
    if (y >= ED_P) throw new Error('ed25519: invalid point');
    var x = edRecoverX(y);
    // edRecoverX returns even x; flip if sign bit set
    if (((x & 1n) === 1n) !== sign) x = ED_P - x;
    // verify on curve: -x^2 + y^2 = 1 + d x^2 y^2
    if (mod(-x * x + y * y - 1n - ED_D * x * x * y * y, ED_P) !== 0n) {
      throw new Error('ed25519: point not on curve');
    }
    return edPoint(x, y);
  }
  function leBytesToBigInt(bytes) { return bytesToBigInt(Uint8Array.from(bytes).reverse()); }
  function bigIntToLeBytes(n, len) { return bigIntToBytes(n, len).reverse(); }
  async function edExpand(seed32) {
    var seed = toBytes(seed32);
    if (seed.length !== 32) throw new Error('ed25519 seed must be 32 bytes');
    var h = await sha512(seed);
    var aBytes = Uint8Array.from(h.slice(0, 32));
    aBytes[0] &= 248; aBytes[31] &= 63; aBytes[31] |= 64; // clamp
    return { a: leBytesToBigInt(aBytes), prefix: h.slice(32), hash: h };
  }
  async function ed25519PublicKey(seed32) {
    var ex = await edExpand(seed32);
    return edEncodePoint(edScalarMul(ex.a));
  }
  async function ed25519Sign(seed32, msg) {
    var message = toBytes(msg);
    var ex = await edExpand(seed32);
    var pub = edEncodePoint(edScalarMul(ex.a));
    var rHash = await sha512(concatBytes(ex.prefix, message));
    var r = mod(leBytesToBigInt(rHash), ED_L);
    var R = edEncodePoint(edScalarMul(r));
    var kHash = await sha512(concatBytes(R, pub, message));
    var k = mod(leBytesToBigInt(kHash), ED_L);
    var S = mod(r + k * ex.a, ED_L);
    return concatBytes(R, bigIntToLeBytes(S, 32));
  }
  async function ed25519Verify(pub32, msg, sig64) {
    try {
      var pub = toBytes(pub32), sig = toBytes(sig64), message = toBytes(msg);
      if (pub.length !== 32 || sig.length !== 64) return false;
      var Rbytes = sig.slice(0, 32);
      var S = leBytesToBigInt(sig.slice(32));
      if (S >= ED_L) return false;
      var A = edDecodePoint(pub);
      var R = edDecodePoint(Rbytes);
      var kHash = await sha512(concatBytes(Rbytes, pub, message));
      var k = mod(leBytesToBigInt(kHash), ED_L);
      var left = edEncodePoint(edScalarMul(S));
      var right = edEncodePoint(edAdd(R, edScalarMul(k, A)));
      return bytesToHex(left) === bytesToHex(right);
    } catch (e) { return false; }
  }

  /* ---------------- Base58 ---------------- */
  var B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  function base58Encode(bytes) {
    var input = toBytes(bytes);
    var zeros = 0;
    while (zeros < input.length && input[zeros] === 0) zeros++;
    var digits = [0];
    for (var i = zeros; i < input.length; i++) {
      var carry = input[i];
      for (var j = 0; j < digits.length; j++) {
        carry += digits[j] << 8;
        digits[j] = carry % 58;
        carry = (carry / 58) | 0;
      }
      while (carry) { digits.push(carry % 58); carry = (carry / 58) | 0; }
    }
    var out = '1'.repeat(zeros);
    if (!(input.length === zeros)) {
      for (var k = digits.length - 1; k >= 0; k--) out += B58[digits[k]];
    }
    return out;
  }
  function base58Decode(str) {
    var zeros = 0;
    while (zeros < str.length && str[zeros] === '1') zeros++;
    var bytes = [0];
    for (var i = zeros; i < str.length; i++) {
      var val = B58.indexOf(str[i]);
      if (val < 0) throw new Error('invalid base58 character');
      var carry = val;
      for (var j = 0; j < bytes.length; j++) {
        carry += bytes[j] * 58;
        bytes[j] = carry & 0xff;
        carry >>= 8;
      }
      while (carry) { bytes.push(carry & 0xff); carry >>= 8; }
    }
    var body = (str.length === zeros) ? [] : bytes.reverse();
    var out = new Uint8Array(zeros + body.length);
    out.set(body, zeros);
    return out;
  }

  /* ---------------- Solana ---------------- */
  async function solanaAddress(seed64) {
    var seed32 = await slip10Ed25519(toBytes(seed64), "m/44'/501'/0'/0'");
    var pub = await ed25519PublicKey(seed32);
    return base58Encode(pub);
  }
  async function solanaKeypairSeed(seed64) {
    return slip10Ed25519(toBytes(seed64), "m/44'/501'/0'/0'");
  }

  /* ---------------- AES-GCM vault ---------------- */
  async function aesKey(keyBytes) {
    var k = toBytes(keyBytes);
    if (![16, 24, 32].includes(k.length)) throw new Error('AES key must be 16/24/32 bytes');
    return subtle().importKey('raw', k, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
  async function aesGcmEncrypt(keyBytes, plaintext) {
    var iv = global.crypto.getRandomValues(new Uint8Array(12));
    var key = await aesKey(keyBytes);
    var ct = await subtle().encrypt({ name: 'AES-GCM', iv: iv }, key, toBytes(plaintext));
    return { iv: iv, ciphertext: new Uint8Array(ct) };
  }
  async function aesGcmDecrypt(keyBytes, iv, ciphertext) {
    if (ciphertext === undefined && iv && typeof iv === 'object' && iv.ciphertext) {
      ciphertext = iv.ciphertext; iv = iv.iv;
    }
    var key = await aesKey(keyBytes);
    var pt = await subtle().decrypt(
      { name: 'AES-GCM', iv: toBytes(iv) }, key, toBytes(ciphertext));
    return new Uint8Array(pt);
  }

  var api = {
    bytesToHex: bytesToHex, hexToBytes: hexToBytes, concatBytes: concatBytes, utf8: utf8,
    keccak256: keccak256,
    sha256: sha256, sha512: sha512, hmacSha512: hmacSha512, hmacSha256: hmacSha256,
    pbkdf2Sha512: pbkdf2Sha512, pbkdf2Sha256: pbkdf2Sha256,
    mnemonicToSeed: mnemonicToSeed,
    bip32Derive: bip32Derive, slip10Ed25519: slip10Ed25519,
    secp256k1PublicKey: secp256k1PublicKey,
    secp256k1PublicKeyCompressed: secp256k1PublicKeyCompressed,
    evmAddress: evmAddress,
    ecdsaSign: ecdsaSign, personalSign: personalSign,
    rlpEncode: rlpEncode, signEip1559: signEip1559, signLegacy: signLegacy,
    eip712Hash: eip712Hash, eip712DomainSeparator: eip712DomainSeparator,
    eip712HashStruct: eip712HashStruct, eip712EncodeType: eip712EncodeType,
    ed25519PublicKey: ed25519PublicKey, ed25519Sign: ed25519Sign, ed25519Verify: ed25519Verify,
    base58Encode: base58Encode, base58Decode: base58Decode,
    solanaAddress: solanaAddress, solanaKeypairSeed: solanaKeypairSeed,
    aesGcmEncrypt: aesGcmEncrypt, aesGcmDecrypt: aesGcmDecrypt
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.VenomeumCrypto = api;
})(typeof self !== 'undefined' ? self : globalThis);
