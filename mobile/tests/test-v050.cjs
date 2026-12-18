/* v0.5.0 Faucet Auto-Claim Center. Public test data, no network. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'mobile/app/src/main/assets/index.html'), 'utf8');
const fcSrc = fs.readFileSync(path.join(root, 'mobile/app/src/main/assets/faucet-center.js'), 'utf8');
const build = fs.readFileSync(path.join(root, 'mobile/scripts/build-apk.sh'), 'utf8');
const provider = fs.readFileSync(path.join(root, 'mobile/app/src/main/assets/provider.js'), 'utf8');
const FC = require(path.join(root, 'mobile/app/src/main/assets/faucet-center.js'));
let n = 0, fail = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(a === b, m + ' got=' + a + ' want=' + b);
const DAY = 86400000, HOUR = 3600000, NOW = 1797604800000;

// version
ok(html.includes('Wallet v0.5.0'), 'version label');
ok(html.includes("const VW_VERSION='0.5.0'"), 'vw version');
ok(build.includes('--version-code 32 --version-name 0.5.0'), 'vc32');
ok(build.includes('venomeum-wallet-v0.5.0.apk'), 'apk name');
eq(JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, '0.5.0', 'pkg');
ok(provider.includes("version: '0.5.0'"), 'provider version');

// UI: DRIP, no paste fields in panel, honest labels
for (const s of ['Faucet Auto-Claim Center', 'id="dripBtn"', 'DRIP — claim all due',
  'No paste fields', 'never auto-signed', 'never bypassed', 'Testnet only: DRIP refuses in Mainnet mode',
  'no background guarantee', 'Auto-DRIP on app open (default off)',
  'Approval required — you sign each claim', 'Manual — captcha / proof-of-work / human check',
  'id="faucetLogCopy"', 'faucet-center.js', 'maybeAutoDrip'])
  ok(html.includes(s), 'html ' + s);
const panel = html.slice(html.indexOf('id="faucetPanel"'), html.indexOf('id="airdropPanel"'));
ok(!/<input[^>]+placeholder="[^"]*(address|0x|tm)/i.test(panel), 'no address paste input in panel');
ok(!panel.includes('Paste your'), 'no paste instruction in panel');

// catalog classification (verified live 2026-12-18)
const auto = FC.CATALOG.filter(f => f.kind === 'auto').map(f => f.id);
eq(JSON.stringify(auto), JSON.stringify(['zcash-taz']), 'only zcash auto');
eq(FC.byId('flop').kind, 'approval', 'flop approval');
for (const id of ['arc-circle', 'litvm', 'dogeos', 'robinhood', 'sei-giga',
  'sui-testnet', 'sui-devnet', 'near-testnet', 'solana-devnet', 'paseo', 'westend'])
  eq(FC.byId(id).kind, 'manual', id + ' manual');
eq(FC.byId('arc-circle').cooldownMs, 2 * HOUR, 'circle 2h cooldown');
eq(FC.byId('sei-giga').url, 'https://faucet.giga-testnet-1.platform.sei.io/', 'sei url');
eq(FC.byId('dogeos').url, 'https://faucet.testnet.dogeos.com/', 'dogeos url');
ok(FC.CATALOG.every(f => /^https:\/\//.test(f.url)), 'all https urls');

// guards: mainnet refusal, sign/manual never auto
ok(FC.canAuto(FC.byId('zcash-taz'), 'testnet'), 'zcash auto testnet');
ok(!FC.canAuto(FC.byId('zcash-taz'), 'mainnet'), 'mainnet refusal');
ok(!FC.canAuto(FC.byId('flop'), 'testnet'), 'sign-required never auto');
ok(!FC.canAuto(FC.byId('arc-circle'), 'testnet'), 'captcha manual-only');
eq(FC.dueAuto(FC.defaultState(), NOW, 'mainnet').length, 0, 'no due mainnet');
eq(FC.dueAuto(FC.defaultState(), NOW, 'testnet').length, 1, 'zcash due fresh');

// cooldown math
let st = FC.recordClaim(FC.defaultState(), FC.byId('zcash-taz'), 'tx abc', NOW);
eq(st.nextEligible['zcash-taz'], NOW + DAY, 'next eligible +24h');
ok(!FC.isDue(FC.byId('zcash-taz'), st, NOW + DAY - 1, 'testnet'), 'not due before cooldown');
ok(FC.isDue(FC.byId('zcash-taz'), st, NOW + DAY, 'testnet'), 'due at cooldown');
eq(st.status['zcash-taz'], 'claimed', 'status claimed');

// backoff: retry_after honored, exponential capped
eq(FC.backoffMs(429, 3600, 0), 3600000, 'retry_after honored');
eq(FC.backoffMs(503, 32, 5), 32000, 'retry_after beats attempt');
eq(FC.backoffMs(503, 0, 0), 60000, 'backoff 1m');
eq(FC.backoffMs(503, 0, 2), 240000, 'backoff 4m');
eq(FC.backoffMs(429, 0, 99), HOUR, 'backoff cap 1h');
eq(FC.parseRetryAfter({ get: () => '120' }, null), 120, 'parse header');
eq(FC.parseRetryAfter(null, { retry_after: 45 }), 45, 'parse body');
let rl = FC.recordRateLimited(FC.defaultState(), FC.byId('zcash-taz'), 429, 3600, 0, NOW);
eq(rl.nextEligible['zcash-taz'], NOW + 3600000, 'rate-limited next');
eq(rl.status['zcash-taz'], 'rate-limited', 'rate-limited status');

// state persistence shape + defaults OFF
const d = FC.defaultState();
eq(d.autoOnOpen, false, 'auto-on-open default off');
const rt = FC.normalizeState(JSON.parse(JSON.stringify(st)));
eq(rt.lastClaim['zcash-taz'], NOW, 'state roundtrip');
eq(FC.normalizeState(null).log.length, 0, 'null state safe');
eq(FC.normalizeState({ log: 'x' }).log.length, 0, 'bad log safe');

// log format + no secrets
const log = FC.exportLog(st);
ok(log.includes('Zcash testnet') && log.includes('claimed') && log.includes('tx abc'), 'log format');
ok(!/seed|mnemonic|private.?key/i.test(log), 'log no secrets');
ok(!/seed|mnemonic|privateKey/.test(fcSrc.replace(/No seed,|no seed|seed\/keys/g, '')), 'center no key handling');

// countdown + short addr
eq(FC.fmtCountdown(0), 'ready now', 'fmt ready');
eq(FC.fmtCountdown(90000), 'in 2 min', 'fmt min');
eq(FC.fmtCountdown(2 * HOUR + 30 * 60000), 'in 2h 30m', 'fmt h');
eq(FC.shortAddr('tmAJp86Hcj229Qd7vt4FHEnnbf4hAEmtoho'), 'tmAJp86Hcj…Emtoho', 'short addr');

// manual open records cooldown, never claims auto
let mo = FC.recordManualOpen(FC.defaultState(), FC.byId('arc-circle'), NOW);
eq(mo.nextEligible['arc-circle'], NOW + 2 * HOUR, 'manual cooldown');
eq(FC.dueAuto(mo, NOW + DAY, 'testnet').length, 1, 'manual never in drip queue');

console.log('test-v050: ' + (n - fail) + '/' + n + (fail ? ' FAIL' : ' PASS'));
process.exit(fail ? 1 : 0);
