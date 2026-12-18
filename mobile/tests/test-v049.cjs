/* v0.4.9: Shutter seal (experimental) + Zcash transparent + Flop
 * injectedWeb3 connect fix. Public test data only, no network. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'mobile/app/src/main/assets/index.html'), 'utf8');
const provider = fs.readFileSync(path.join(root, 'mobile/app/src/main/assets/provider.js'), 'utf8');
const build = fs.readFileSync(path.join(root, 'mobile/scripts/build-apk.sh'), 'utf8');
const java = fs.readFileSync(path.join(root, 'mobile/app/src/main/java/io/venomeum/wallet/MainActivity.java'), 'utf8');
const bundle = fs.readFileSync(path.join(root, 'mobile/app/src/main/assets/shutter-bundle.js'), 'utf8');
let n = 0, fail = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(a === b, m + ' got=' + a + ' want=' + b);

// version
ok(html.includes('Wallet v0.4.9'), 'version label');
ok(html.includes("const VW_VERSION='0.4.9'"), 'vw version');
ok(build.includes('--version-code 31 --version-name 0.4.9'), 'vc31');
ok(build.includes('venomeum-wallet-v0.4.9.apk'), 'apk name');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json')));
eq(pkg.version, '0.4.9', 'pkg version');
eq(pkg.dependencies['@anywalletkit/shutter'], '0.1.0', 'shutter exact pin');

// UI wiring + honest limits
for (const s of ['shutter-bundle.js', 'id="shutterBtn"', 'id="shutterPanel"',
  'id="shutterNote"', 'id="shutterSealBtn"', 'id="shutterOpenBtn"',
  'Experimental, unaudited upstream', 'Chiado testnet (default, free)',
  'Encrypted-mempool sending is NOT included',
  'NEVER seal a seed phrase, private key or password',
  'No privacy or earnings guarantee',
  'id="zcashBtn"', 'id="zcashPanel"', 'id="zcashList"',
  "m/44'/133'/0'/0/index", 'no shielded (Sapling/Orchard)',
  'no Bonsai post-quantum signing, no send yet',
  'NU8 activated on mainnet 2026-12-17 at block 3,685,000',
  'https://faucet.testnet.valargroup.dev', '0.125 TAZ/day',
  'https://testnet.zecblock.com', 'https://zakura.com/bonsai-testnet',
  'Zcash testnet faucet'])
  ok(html.includes(s), 'html ' + s);
ok(html.includes('Gnosis mainnet sealing needs Mainnet (REAL VALUE) mode'), 'gnosis mode gate');
ok(!/telemetry|sentry|google-analytics|mixpanel|posthog/i.test(bundle), 'shutter bundle no telemetry');
const urls = [...new Set(bundle.match(/https?:\/\/[A-Za-z0-9./_-]+/g) || [])];
ok(urls.every(u => u.includes('shutter.network')), 'shutter bundle egress only shutter api: ' + urls.join(','));

// Flop fix: native approval list + injection points
for (const m of ['substrate_enable', 'substrate_signRaw', 'substrate_signPayload'])
  ok(java.includes('method.equals("' + m + '")'), 'java approval ' + m);
ok((java.match(/injectProvider\(v\)/g) || []).length >= 3, 'inject started+commit+finished');
ok(provider.includes("version: '0.4.9'"), 'provider version');
ok(provider.includes('a && a.length ? a : accounts'), 'accounts.get fallback');

(async () => {
  // Load shutter bundle in a sandbox window
  const sandbox = { console, TextEncoder, TextDecoder, crypto, setTimeout, clearTimeout, fetch };
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(bundle, sandbox);
  const B = sandbox.VenomeumShutter;
  ok(!!B, 'VenomeumShutter exposed');
  eq(B.version, '0.4.9', 'bridge version');

  // input guards
  ok(!!B.guardSealInput('abandon ability able about above absent absorb abstract absurd abuse access accident'), '12-word seed blocked');
  ok(!!B.guardSealInput('word '.repeat(24).trim()), '24-word blocked');
  ok(!!B.guardSealInput('0x' + 'ab'.repeat(32)), 'privkey blocked');
  eq(B.guardSealInput('ETH closes above 5k'), null, 'normal note ok');
  ok(!!B.guardSealInput(''), 'empty blocked');
  ok(!!B.guardSealInput('x'.repeat(2001)), 'too long blocked');

  // offline IBE encrypt shape + identity derivation (keyper key needed to decrypt;
  // live Chiado seal/open verified separately 2026-12-18)
  const identity = B.deriveIdentity('0x' + '11'.repeat(32), '0xd150bbf86C686de1a25820A94c2C2397e0bC54ab');
  ok(/^0x[0-9a-f]{64}$/.test(identity), 'deriveIdentity shape');

  // Zcash address vectors: privkey=1 compressed pubkey, known hash160
  // 751e76e8199196d454941c45d1b3a323f1433bd6 (BTC 1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH)
  const pub1 = Uint8Array.from(Buffer.from(
    '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798', 'hex'));
  const t1 = B.zcashAddressFromPubkey(pub1, false);
  const tm = B.zcashAddressFromPubkey(pub1, true);
  ok(t1.startsWith('t1'), 'mainnet t1 prefix ' + t1);
  ok(tm.startsWith('tm'), 'testnet tm prefix ' + tm);
  const d1 = B.zcashDecode(t1), dm = B.zcashDecode(tm);
  eq(d1.version, 0x1cb8, 'mainnet version bytes');
  eq(dm.version, 0x1d25, 'testnet version bytes');
  eq(d1.hash160, '751e76e8199196d454941c45d1b3a323f1433bd6', 'hash160 vector');
  eq(dm.hash160, d1.hash160, 'same hash160 both nets');
  let threw = false;
  try { B.zcashDecode(t1.slice(0, -1) + (t1.endsWith('a') ? 'b' : 'a')); } catch (e) { threw = true; }
  ok(threw, 'bad checksum rejected');

  // derivation path via wallet crypto.js: abandon…about seed
  const C = require(path.join(root, 'mobile/app/src/main/assets/crypto.js'));
  const seed = await C.mnemonicToSeed('abandon '.repeat(11) + 'about');
  const node = await C.bip32Derive(seed, "m/44'/133'/0'/0/0");
  const pub = C.secp256k1PublicKeyCompressed(node.privateKey);
  const addrT = B.zcashAddressFromPubkey(pub, true);
  const addrM = B.zcashAddressFromPubkey(pub, false);
  ok(addrT.startsWith('tm') && addrM.startsWith('t1'), 'derived tm/t1 ' + addrT + ' ' + addrM);
  eq(B.zcashDecode(addrT).hash160, B.zcashDecode(addrM).hash160, 'derived same hash160');
  eq(addrT,'tmPLGq3RDkLhRcpr4jFXaNZMAHHXiVerN4Z','abandon tm vector');
  eq(addrM,'t1XVXWCvpMgBvUaed4XDqWtgQgJSu1Ghz7F','abandon t1 vector');

  // ---- Faucet detection mock harness (faucet.flop.network sequence) ----
  // Simulate provider.js in a page + bridge to a mock wallet handler.
  const page = { console, TextEncoder, TextDecoder, crypto, setTimeout, clearTimeout,
    location: { origin: 'https://faucet.flop.network' }, btoa, atob };
  page.window = page; page.globalThis = page; page.self = page;
  page.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  page.dispatchEvent = () => true;
  page.addEventListener = () => {};
  const SS58 = '5DQhLK5HJtL8jxfcuYrcBH7iCcBtXoR7uoJXi4jovUUFgvrB';
  let authorized = false, locked = false;
  page.VenomeumDapp = {
    postMessage(json) {
      const req = JSON.parse(json);
      const reply = (payload) => setTimeout(() =>
        page.__vwResolve(req.id, JSON.stringify(payload)), 0);
      if (req.method === 'substrate_enable') {
        if (locked) return reply({ error: { code: 4100, message: 'Wallet locked' } });
        authorized = true; // approval sheet approved
        return reply({ result: { accounts: [{ address: SS58, name: 'Venomeum Wallet', type: 'sr25519' }] } });
      }
      if (req.method === 'substrate_accounts')
        return reply({ result: authorized && !locked
          ? [{ address: SS58, name: 'Venomeum Wallet', type: 'sr25519' }] : [] });
      if (req.method === 'substrate_signRaw') {
        if (locked) return reply({ error: { code: 4100, message: 'Wallet locked' } });
        if (!authorized) return reply({ error: { code: 4100, message: 'not connected' } });
        const p = req.params[0];
        if (p.address !== SS58 || p.type !== 'bytes' || !/^0x[0-9a-f]+$/.test(p.data))
          return reply({ error: { code: 4001, message: 'bad payload' } });
        return reply({ result: { id: 1, signature: '0x' + 'cd'.repeat(64) } });
      }
      if (req.method === 'substrate_signPayload')
        return reply({ error: { code: 4200, message: 'extrinsic signing not supported' } });
      return reply({ error: { code: 4200, message: 'unsupported' } });
    },
  };
  vm.createContext(page);
  vm.runInContext(provider, page);
  ok(!!(page.injectedWeb3 && page.injectedWeb3['venomeum-wallet']), 'injectedWeb3 venomeum-wallet present');
  // exact faucet sequence: waitForExtensions -> enable("FLOP Faucet") ->
  // signer.signRaw typeof -> accounts.get() -> genesisHash filter -> signRaw
  const genesis = '0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
  const wallets = [];
  for (const [source, extension] of Object.entries(page.injectedWeb3)) {
    const { accounts, signer } = await extension.enable('FLOP Faucet');
    ok(typeof signer.signRaw === 'function', 'faucet: signRaw is function');
    for (const { address, name, genesisHash } of await accounts.get()) {
      if (genesisHash && genesisHash !== genesis) continue;
      if (!/^[1-9A-HJ-NP-Za-km-z]{1,64}$/.test(address)) continue;
      wallets.push({ source, name, address, signRaw: (i) => signer.signRaw(i) });
    }
    // subscribe callback
    let subbed = null;
    const unsub = accounts.subscribe((a) => { subbed = a; });
    ok(Array.isArray(subbed) && subbed[0].address === SS58, 'subscribe delivers account');
    ok(typeof unsub === 'function', 'subscribe returns unsubscribe');
  }
  eq(wallets.length, 1, 'faucet finds 1 wallet');
  eq(wallets[0].address, SS58, 'faucet wallet address');
  const payload = 'flop-faucet-agent/v1|' + genesis + '|' + SS58 + '|123';
  const hex = '0x' + [...new TextEncoder().encode(payload)]
    .map(b => b.toString(16).padStart(2, '0')).join('');
  const { signature } = await wallets[0].signRaw({ address: SS58, data: hex, type: 'bytes' });
  ok(/^0x[0-9a-f]{128}$/.test(signature), 'signRaw returns signature');
  // locked reject
  locked = true;
  let lockErr = null;
  try { await page.injectedWeb3['venomeum-wallet'].enable('FLOP Faucet'); }
  catch (e) { lockErr = e; }
  ok(!!lockErr && lockErr.code === 4100, 'locked enable rejects 4100');
  locked = false; authorized = false;
  let unauthErr = null;
  try {
    const { signer } = await page.injectedWeb3['venomeum-wallet'].enable('FLOP Faucet');
    authorized = false; // simulate revoked after enable
    await signer.signRaw({ address: SS58, data: hex, type: 'bytes' });
  } catch (e) { unauthErr = e; }
  ok(!!unauthErr, 'unauthorized signRaw rejects');

  // credits + gates kept
  ok(html.includes('muse.ai') && html.includes('gemini.google.com'), 'credits');
  ok(html.includes('claude.ai auditor') && html.includes('zync NFSW GhostBird'), 'credits2');
  ok(!html.includes('<script src="drive-backup.js">'), 'drive still gated');

  console.log(`v0.4.9: ${n - fail}/${n} green`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
