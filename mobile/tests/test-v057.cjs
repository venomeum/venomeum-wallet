/* v0.5.7 hotfix: blank-Home TDZ regression. Public test data, no network.
 * v0.5.2 device bug: header card only, rest pitch black. Root cause:
 * top-level renderFaucets() -> renderDueFaucets() -> const UX declared
 * near script end (TDZ ReferenceError) killed the inline script before
 * boot show(). This suite executes the real assets headlessly (DOM stub)
 * in vault / no-vault / ux.js-missing modes and asserts a view shows. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
const A = path.join(root, 'mobile/app/src/main/assets');
const html = fs.readFileSync(path.join(A, 'index.html'), 'utf8');
const build = fs.readFileSync(path.join(root, 'mobile/scripts/build-apk.sh'), 'utf8');
const provider = fs.readFileSync(path.join(A, 'provider.js'), 'utf8');
let n = 0, fail = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(a === b, m + ' got=' + a + ' want=' + b);

// version + credits
ok(html.includes('Wallet v0.5.7'), 'version label');
ok(html.includes("const VW_VERSION='0.5.7'"), 'vw version');
ok(build.includes('--version-code 39 --version-name 0.5.7'), 'vc39');
ok(build.includes('venomeum-wallet-v0.5.7.apk'), 'apk name');
eq(JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, '0.5.7', 'pkg');
ok(provider.includes("version: '0.5.7'"), 'provider version');
for (const s of ['grok.com', 'gemini.google.com', 'muse.ai', 'claude.ai'])
  ok(html.includes(s), 'credit ' + s);

// Home markup present: balance anchor, dock, due card, bottom nav
for (const s of ['id="vmhBal"', 'quickdock', 'id="actSend"', 'id="actReceive"',
  'id="homeFaucets"', 'id="homeAi"', 'id="dueFaucetsCard"', 'id="dueFaucetsTitle"',
  'id="homeView"', 'id="bottomNav"', 'id="page-wallet"'])
  ok(html.includes(s), 'home markup ' + s);

// Root-cause guards: UX bound early, exactly once, before the
// top-level faucet render that reaches it; fallback stub present.
eq((html.match(/const UX=/g) || []).length, 1, 'single const UX');
ok(html.indexOf('const UX=window.VenomeumUx||{') <
   html.indexOf("safeInit('faucets',renderFaucets)"), 'UX bound before faucet render');
ok(html.indexOf('const UX=') < html.indexOf('function renderDueFaucets'),
  'UX bound before renderDueFaucets definition');
for (const s of ['boot watchdog', 'function safeInit', "safeInit('slide-approve'",
  "safeInit('slide-mainnet'", "safeInit('slide-remove'",
  "safeInit('due-faucets',renderDueFaucets)", "safeInit('faucets',renderFaucets)",
  'dueFaucetsLabel:(count,mode)'])
  ok(html.includes(s), 'guard ' + s);

// ---- headless execution with a minimal DOM stub ----
function makeEl(id) {
  const classes = new Set();
  return { id: id || '', children: [], dataset: {}, style: {}, value: '',
    textContent: '', innerHTML: '', checked: false, disabled: false,
    options: [], files: [], selectedIndex: 0, clientWidth: 360,
    clientHeight: 600, scrollTop: 0, scrollHeight: 0, _classes: classes,
    classList: { add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (c, f) => { if (f === undefined) f = !classes.has(c);
        f ? classes.add(c) : classes.delete(c); return f; },
      contains: c => classes.has(c) },
    addEventListener() {}, removeEventListener() {},
    setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k] ?? null; },
    removeAttribute() {}, querySelector() { return makeEl('q'); },
    querySelectorAll() { return []; }, closest() { return null; },
    getClientRects() { return [{}]; },
    appendChild(c) { this.children.push(c); return c; },
    prepend() {}, remove() {}, scrollIntoView() {}, focus() {},
    click() { if (this.onclick) this.onclick(); },
    getBoundingClientRect() { return { top: 0, left: 0, width: 360, height: 100 }; },
    setPointerCapture() {}, releasePointerCapture() {} };
}
function boot(opts) {
  const els = {};
  for (const m of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)) {
    const el = makeEl(m[1]);
    const cm = m[0].match(/class="([^"]*)"/);
    if (cm) cm[1].split(/\s+/).forEach(c => c && el._classes.add(c));
    els[m[1]] = el;
  }
  const store = new Map();
  const document = { body: makeEl('body'), documentElement: makeEl('html'),
    hidden: false, getElementById: id => els[id] || (els[id] = makeEl(id)),
    querySelector: () => makeEl('qs'), querySelectorAll: () => [],
    createElement: t => makeEl(t), addEventListener() {}, removeEventListener() {} };
  const sandbox = { console: { log() {}, error() {}, warn() {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, TextDecoder, URL, URLSearchParams,
    crypto: require('crypto').webcrypto,
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k), clear: () => store.clear() },
    document, navigator: { userAgent: 'test', vibrate() {},
      clipboard: { writeText: async () => {} } },
    location: { href: 'file:///android_asset/index.html', protocol: 'file:', hostname: '' },
    MutationObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: cb => setTimeout(() => cb(Date.now()), 0),
    cancelAnimationFrame: clearTimeout,
    fetch: async () => { throw new Error('offline test'); },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    alert() {}, confirm: () => false, prompt: () => null, open: () => null,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    history: { pushState() {}, replaceState() {}, back() {} },
    screen: { width: 412, height: 915 }, innerWidth: 412, innerHeight: 915,
    devicePixelRatio: 2.6, addEventListener() {}, removeEventListener() {},
    dispatchEvent() { return true; },
    Event: class { constructor(t) { this.type = t; } },
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    Blob: class {}, FileReader: class {}, Image: class {},
    Audio: class { play() { return Promise.resolve(); } },
    WebSocket: class { close() {} },
    Worker: class { postMessage() {} terminate() {} },
    btoa: s => Buffer.from(s, 'binary').toString('base64'),
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    performance: { now: () => Date.now() }, queueMicrotask };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  if (opts.vault) sandbox.VenomeumNative = {
    loadVault: () => JSON.stringify({ v: 2, activeId: 'w1',
      wallets: [{ id: 'w1', name: 'Wallet 1',
        vault: { salt: '00', iv: '00', ct: '00', iter: 600000 } }] }),
    saveVault: () => true, setSecureScreen() {}, haptic() {},
    notificationPermission: () => 'granted',
    biometricStatus: () => JSON.stringify({ available: false, reason: 'test' }) };
  vm.createContext(sandbox);
  const files = ['crypto.js', 'chains.js', 'tokens.js', 'qrcode.js',
    'bip39-english.js', 'awk-bundle.js', 'substrate-bundle.js',
    'shutter-bundle.js', 'ai-agent.js', 'notifications.js', 'upgrade.js',
    'faucet-center.js', 'ux.js'];
  let threw = null;
  for (const f of files) {
    if (opts.skipUx && f === 'ux.js') continue; // simulated UX failure
    try { vm.runInContext(fs.readFileSync(path.join(A, f), 'utf8'), sandbox, { filename: f }); }
    catch (e) { threw = f + ': ' + e.message; }
  }
  const inline = html.match(/<script>\n([\s\S]*)<\/script><\/body>/)[1];
  try { vm.runInContext(inline, sandbox, { filename: 'inline' }); }
  catch (e) { threw = 'inline: ' + e.message; }
  return { els, threw };
}
const hidden = (r, id) => r.els[id]._classes.has('hidden');

let r = boot({ vault: true });
eq(r.threw, null, 'vault boot no throw');
eq(hidden(r, 'unlockView'), false, 'vault: unlock visible');
eq(hidden(r, 'homeView'), true, 'vault: home hidden until unlock');
ok(/Due faucets: \d+/.test(r.els.dueFaucetsTitle.textContent),
  'vault: due faucets rendered: ' + r.els.dueFaucetsTitle.textContent);

r = boot({});
eq(r.threw, null, 'no-vault boot no throw');
eq(hidden(r, 'importView'), false, 'no-vault: import visible');
eq(hidden(r, 'fullHeader'), false, 'no-vault: header visible');

// Simulated UX failure: ux.js never loads -> fallback stub, core renders.
r = boot({ vault: true, skipUx: true });
eq(r.threw, null, 'ux-missing boot no throw');
eq(hidden(r, 'unlockView'), false, 'ux-missing: unlock still visible');
ok(/Due faucets:/.test(r.els.dueFaucetsTitle.textContent),
  'ux-missing: due card fallback label: ' + r.els.dueFaucetsTitle.textContent);

// v0.5.7 guards
for (const g of ['friendlyError','queueSecureScreen();}catch','updateSecureScreen();',
 'rpc:(rpcs&&rpcs[0])','Array.isArray(c)?c:[]','new Proxy({CATALOG:[]'])
  ok(html.includes(g), 'v057 guard ' + g);
// CSP must allow same-origin scripts on appassets https origin
ok(html.includes("script-src 'self' 'unsafe-inline'"), 'csp self scripts');
ok(!html.includes("script-src file:"), 'csp no file scripts');
// Fixture vault unlock roundtrip via real crypto.js
(async () => {
  const C = require(path.join(A, 'crypto.js'));
  const seed = new Uint8Array(64).fill(7);
  const salt = C.hexToBytes('00112233445566778899aabbccddeeff');
  const key = await C.pbkdf2Sha256('test-password', salt, 600000, 32);
  const enc = await C.aesGcmEncrypt(key, seed);
  const key2 = await C.pbkdf2Sha256('test-password', salt, 600000, 32);
  const dec = await C.aesGcmDecrypt(key2, enc.iv, enc.ciphertext);
  ok(Buffer.from(dec).equals(Buffer.from(seed)), 'fixture vault decrypt');
  const evm = await C.bip32Derive(dec, "m/44'/60'/0'/0/0");
  ok(/^0x[0-9a-fA-F]{40}$/.test(C.evmAddress(evm.privateKey)), 'fixture derive evm');
  console.log(`v057: ${n - fail}/${n} passed`);
process.exit(fail ? 1 : 0); })();
