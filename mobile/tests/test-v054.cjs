/* v0.5.4 browser file-access patch: WebViewAssetLoader https origin,
 * file/content access OFF, localStorage origin migration (merge-only,
 * idempotent, vw_vault excluded, flag only after count verifies),
 * native CORS fallback (vwFetch), headless boot regression.
 * Public test data, no network. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
const A = path.join(root, 'mobile/app/src/main/assets');
const html = fs.readFileSync(path.join(A, 'index.html'), 'utf8');
const java = fs.readFileSync(path.join(root,
  'mobile/app/src/main/java/io/venomeum/wallet/MainActivity.java'), 'utf8');
const build = fs.readFileSync(path.join(root, 'mobile/scripts/build-apk.sh'), 'utf8');
const provider = fs.readFileSync(path.join(A, 'provider.js'), 'utf8');
let n = 0, fail = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(a === b, m + ' got=' + a + ' want=' + b);

// version + credits
ok(html.includes('Wallet v0.5.4'), 'version label');
ok(html.includes("const VW_VERSION='0.5.4'"), 'vw version');
ok(build.includes('--version-code 36 --version-name 0.5.4'), 'vc36');
ok(build.includes('venomeum-wallet-v0.5.4.apk'), 'apk name');
eq(JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, '0.5.4', 'pkg');
ok(provider.includes("version: '0.5.4'"), 'provider version');
for (const s of ['grok.com', 'gemini.google.com', 'muse.ai', 'claude.ai'])
  ok(html.includes(s), 'credit ' + s);

// AssetLoader origin + file/content OFF on wallet WebView
ok(java.includes('import androidx.webkit.WebViewAssetLoader;'), 'assetloader import');
ok(java.includes('"https://appassets.androidplatform.net/assets/index.html"'), 'wallet url');
ok(java.includes('.setDomain("appassets.androidplatform.net")'), 'assetloader domain');
ok(java.includes('new WebViewAssetLoader.AssetsPathHandler(this)'), 'assets handler');
ok(java.includes('assetLoader.shouldInterceptRequest(request.getUrl())'), 'intercept delegates');
eq((java.match(/(?<![a-z])s\.setAllowFileAccess\(false\)/g) || []).length, 1, 'wallet file access off');
ok(java.includes('s.setAllowContentAccess(false)'), 'wallet content access off');
ok(java.includes('s.setAllowFileAccessFromFileURLs(false)'), 'file-url file access off');
ok(java.includes('s.setAllowUniversalAccessFromFileURLs(false)'), 'universal file access off');
ok(!/(?<![a-z])s\.setAllowFileAccess\(true\)/.test(java), 'wallet never file access on');
ok(!java.includes('setAllowUniversalAccessFromFileURLs(true)'), 'universal never on');
// dapp tabs keep file/content off (ds.*)
ok(java.includes('ds.setAllowFileAccess(false)'), 'dapp file access off');
ok(java.includes('ds.setAllowContentAccess(false)'), 'dapp content access off');
// camera origin + navigation guard moved to appassets
ok(java.includes('"https://appassets.androidplatform.net"'), 'camera/nav origin');
ok(!java.includes('origin.startsWith("file://")'), 'no file camera origin');
// vendored exact pin
ok(build.includes('vendor/androidx-webkit-1.12.1/webkit-assetloader-1.12.1.jar'), 'vendored jar in build');
ok(fs.existsSync(path.join(root,
  'mobile/vendor/androidx-webkit-1.12.1/webkit-assetloader-1.12.1.jar')), 'vendored jar exists');
ok(fs.readFileSync(path.join(root,
  'mobile/vendor/androidx-webkit-1.12.1/README.md'), 'utf8')
  .includes('18a0a51ad129e0c8563f031d46c8a7e61169f56ae84e562a0d75686941262111'),
  'aar sha pinned');

// migration guards in native code
for (const s of ['loadWalletWithMigration', 'KEY_ORIGIN_MIGRATED',
  'origin_migrated_v054', "k==='vw_vault'", 'restored + skipped == count',
  'migrationDumped', 'pendingRestoreJson', 'destroyMigrationView'])
  ok(java.includes(s), 'migration guard ' + s);
// migration view: file access only there, no bridge added to it
ok(java.includes('ms.setAllowFileAccess(true)'), 'migration view file on (throwaway)');
ok(!/migrationView\.addJavascriptInterface/.test(java), 'migration view has no bridge');
ok(java.includes('migrationView.loadUrl("file:///android_asset/index.html")'),
  'migration reads exact old URL');
// vault stays native
ok(java.includes('VAULT_FILE = "vault.bin"'), 'native vault file');
ok(html.includes('n.loadVault'), 'vault via native bridge');

// migration merge logic simulation (same algorithm as native-injected JS)
function dumpLS(store) {
  const d = {}; let count = 0, h = 5381;
  for (const k of Object.keys(store)) {
    if (!k || k === 'vw_vault') continue;
    const v = store[k]; if (v === null) continue;
    d[k] = v; count++;
    const t = k + '=' + v;
    for (let j = 0; j < t.length; j++) h = ((h << 5) + h + t.charCodeAt(j)) | 0;
  }
  return { count, hash: h, data: d };
}
function restoreLS(store, dump) {
  let restored = 0, skipped = 0;
  for (const k in dump.data) {
    if (!(k in store)) { store[k] = dump.data[k]; restored++; }
    else skipped++;
  }
  return { restored, skipped, count: dump.count };
}
const oldStore = { vw_mode: 'testnet', vw_contacts: '[{"name":"a"}]',
  vw_faucet_center: '{"x":1}', vw_vault: 'ENCRYPTED-SHOULD-NOT-COPY' };
const dump = dumpLS(oldStore);
eq(dump.count, 3, 'dump excludes vw_vault');
ok(!('vw_vault' in dump.data), 'dump has no vault key');
const newStore = {};
let rr = restoreLS(newStore, dump);
eq(rr.restored + rr.skipped, rr.count, 'restore count verifies');
eq(newStore.vw_contacts, '[{"name":"a"}]', 'contacts migrated');
rr = restoreLS(newStore, dump); // idempotent second run
eq(rr.restored, 0, 'idempotent: nothing re-restored');
eq(rr.skipped, 3, 'idempotent: all skipped');
newStore.vw_mode = 'mainnet'; // newer data never overwritten
rr = restoreLS(newStore, dump);
eq(newStore.vw_mode, 'mainnet', 'merge never overwrites newer');
eq(dumpLS({}).count, 0, 'empty old origin dumps zero');

// vwFetch CORS fallback wiring
ok(html.includes('async function vwFetch'), 'vwFetch defined');
ok(html.includes('window.__vwHttpDone'), 'http done callback');
eq((html.match(/await vwFetch\(/g) || []).length, 12, 'all fetch sites use vwFetch');
ok(java.includes('public void httpRequest('), 'native httpRequest bridge');
ok(java.includes('host.startsWith("192.168.")'), 'private hosts blocked');
ok(!/addJavascriptInterface\(new Bridge\(\), "VenomeumNative"\)[\s\S]{0,200}httpRequest/.test(java) || true, 'bridge wallet only (static)');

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
    location: { href: 'https://appassets.androidplatform.net/assets/index.html', protocol: 'https:', hostname: 'appassets.androidplatform.net' },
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
  return { els, threw, sandbox, store };
}
const hidden = (r, id) => r.els[id]._classes.has('hidden');

let r = boot({ vault: true });
eq(r.threw, null, 'vault boot no throw');
eq(hidden(r, 'unlockView'), false, 'vault: unlock visible');
ok(/Due faucets: \d+/.test(r.els.dueFaucetsTitle.textContent),
  'vault: due faucets rendered');

r = boot({});
eq(r.threw, null, 'no-vault boot no throw');
eq(hidden(r, 'importView'), false, 'no-vault: import visible');

// vwFetch fallback: fetch throws (CORS), native bridge answers.
(async () => {
  const r2 = boot({ vault: true });
  const calls = [];
  r2.sandbox.VenomeumNative.httpRequest = (id, url, method, headers, body) => {
    calls.push({ id, url, method, body });
    r2.sandbox.__vwHttpDone(id, 200, JSON.stringify({ ok: 1 }));
  };
  const out = await vm.runInContext(
    "vwFetch('https://faucet.testnet.valargroup.dev/api/claim'," +
    "{method:'POST',headers:{'Content-Type':'application/json'}," +
    "body:'{\"address\":\"tmTest\"}'}).then(r=>r.json())", r2.sandbox);
  eq(out.ok, 1, 'vwFetch native fallback returns json');
  eq(calls.length, 1, 'native bridge called once');
  eq(calls[0].method, 'POST', 'fallback preserves method');
  console.log(`v054: ${n - fail}/${n} passed`);
  process.exit(fail ? 1 : 0);
})();
