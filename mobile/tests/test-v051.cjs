/* v0.5.1 DRIP Queue. Public test data, no network. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'mobile/app/src/main/assets/index.html'), 'utf8');
const java = fs.readFileSync(path.join(root, 'mobile/app/src/main/java/io/venomeum/wallet/MainActivity.java'), 'utf8');
const build = fs.readFileSync(path.join(root, 'mobile/scripts/build-apk.sh'), 'utf8');
const provider = fs.readFileSync(path.join(root, 'mobile/app/src/main/assets/provider.js'), 'utf8');
const FC = require(path.join(root, 'mobile/app/src/main/assets/faucet-center.js'));
let n = 0, fail = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(a === b, m + ' got=' + a + ' want=' + b);
const DAY = 86400000, HOUR = 3600000, NOW = 1797606000000;

// version
ok(html.includes('Wallet v0.5.1'), 'version label');
ok(html.includes("const VW_VERSION='0.5.1'"), 'vw version');
ok(build.includes('--version-code 33 --version-name 0.5.1'), 'vc33');
ok(build.includes('venomeum-wallet-v0.5.1.apk'), 'apk name');
eq(JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, '0.5.1', 'pkg');
ok(provider.includes("version: '0.5.1'"), 'provider version');

// UI: DRIP ALL queue, next/skip/stop, no artificial captcha gate
for (const s of ['DRIP ALL — queue every due faucet', 'id="dripQueueBox"',
  'id="dripQueueNext"', 'Done ✓ Next faucet →', 'id="dripQueueSkip"',
  'id="dripQueueStop"', 'startDripQueue', 'advanceQueue', 'queueAction',
  'finishQueue', '__vwDripQueueAction', 'setDripQueue', 'setFaucetAutofill',
  'no artificial verification steps', 'site captcha / claim tap if asked',
  'connect + sign approval', 'auto claim'])
  ok(html.includes(s), 'html ' + s);
ok(!html.includes('Human verify every drip'), 'no artificial human-verify setting');
const panel = html.slice(html.indexOf('id="faucetPanel"'), html.indexOf('id="airdropPanel"'));
ok(!/<input[^>]+placeholder="[^"]*(address|0x|tm)/i.test(panel), 'no address paste input in panel');
ok(!panel.includes('Paste your'), 'no paste instruction in panel');

// native queue bar + host-pinned autofill, never click/submit/sign
for (const s of ['dripQueueBar', 'setDripQueue', 'setFaucetAutofill',
  'injectFaucetAutofill', 'faucetAutofillHost.equals(pageHost)'])
  ok(java.includes(s), 'java ' + s);
ok(!/autofill[\s\S]{0,400}\.click\(\)/i.test(java), 'autofill never clicks');

// queue ordering: auto first, approval, manual; catalog order inside
const plan = FC.queuePlan(FC.defaultState(), NOW, 'testnet');
eq(plan.steps[0].id, 'zcash-taz', 'auto first');
eq(plan.steps[1].id, 'flop', 'approval second');
eq(plan.steps[2].id, 'arc-circle', 'manual third');
eq(plan.steps.length, FC.CATALOG.length, 'all due fresh');
eq(plan.excluded.length, 0, 'none excluded fresh');
const kinds = plan.steps.map(f => f.kind);
ok(kinds.indexOf('manual') > kinds.lastIndexOf('approval'), 'manual after approval');

// due filtering: claimed zcash + opened arc excluded, rest queued
let st = FC.recordClaim(FC.defaultState(), FC.byId('zcash-taz'), 'tx x', NOW);
st = FC.recordManualOpen(st, FC.byId('arc-circle'), NOW);
const plan2 = FC.queuePlan(st, NOW + HOUR, 'testnet');
ok(!plan2.steps.some(f => f.id === 'zcash-taz'), 'zcash excluded on cooldown');
ok(!plan2.steps.some(f => f.id === 'arc-circle'), 'arc excluded within 2h');
ok(plan2.excluded.some(f => f.id === 'zcash-taz'), 'zcash in excluded');
const plan3 = FC.queuePlan(st, NOW + 2 * HOUR, 'testnet');
ok(plan3.steps.some(f => f.id === 'arc-circle'), 'arc due after 2h');
ok(!plan3.steps.some(f => f.id === 'zcash-taz'), 'zcash still cooling at 2h');

// mainnet refusal
const planM = FC.queuePlan(FC.defaultState(), NOW, 'mainnet');
eq(planM.steps.length, 0, 'mainnet queue empty');
eq(planM.refused, 'mainnet', 'mainnet refused flag');
ok(!FC.isDueAny(FC.byId('arc-circle'), FC.defaultState(), NOW, 'mainnet'), 'isDueAny mainnet false');
ok(FC.isDueAny(FC.byId('arc-circle'), FC.defaultState(), NOW, 'testnet'), 'isDueAny manual testnet');

// summary counts: claimed/queued/skipped/failed
const sum = FC.queueSummary([
  { status: 'claimed' }, { status: 'queued' }, { status: 'manual-opened' },
  { status: 'skipped' }, { status: 'failed' }, { status: 'rate-limited' }]);
eq(sum.claimed, 1, 'summary claimed');
eq(sum.queued, 2, 'summary queued incl manual-opened');
eq(sum.skipped, 1, 'summary skipped');
eq(sum.failed, 2, 'summary failed incl rate-limited');
eq(sum.total, 6, 'summary total');
eq(FC.queueSummary([]).total, 0, 'summary empty');

// prefill methods + clean URLs (address never in URL)
eq(FC.prefillMethod(FC.byId('zcash-taz')), 'api', 'zcash api prefill');
eq(FC.prefillMethod(FC.byId('flop')), 'connect', 'flop connect prefill');
eq(FC.prefillMethod(FC.byId('arc-circle')), 'autofill', 'circle autofill');
eq(FC.prefillMethod(FC.byId('sei-giga')), 'autofill', 'sei autofill');
eq(FC.prefillMethod(FC.byId('paseo')), 'autofill', 'paseo autofill');
eq(FC.prefillMethod(FC.byId('sui-testnet')), 'none', 'sui no wallet address');
const addr = '0x09045763Ea68FB7Ef0E0e51C26bcCf45846077f1';
eq(FC.prefillUrl(FC.byId('arc-circle'), addr), 'https://faucet.circle.com/', 'prefill url clean');
ok(!FC.prefillUrl(FC.byId('sei-giga'), addr).includes(addr), 'address not in url');

// autofill script: fills + events, never click/submit/captcha
const script = FC.buildAutofillScript(addr);
ok(script.includes(addr), 'autofill carries public address');
ok(script.includes('dispatchEvent'), 'autofill fires events');
ok(!/\.click\(|submit\(|captcha|recaptcha|turnstile/i.test(script), 'autofill no click/submit/captcha');
const evil = FC.buildAutofillScript('";alert(1);//');
ok(evil.includes('\\";alert(1)'), 'autofill address escaped');

// step advance/skip/stop semantics mirrored in summary + log
let st2 = FC.pushLog(FC.defaultState(), FC.byId('litvm'), 'skipped', 'DRIP Queue skip', NOW);
eq(st2.status['litvm'], 'skipped', 'skip logged');
ok(FC.isDueAny(FC.byId('litvm'), st2, NOW, 'testnet'), 'skip keeps faucet due');
let st3 = FC.recordManualOpen(FC.defaultState(), FC.byId('litvm'), NOW);
ok(!FC.isDueAny(FC.byId('litvm'), st3, NOW + HOUR, 'testnet'), 'done/next starts cooldown');

console.log((fail ? 'FAIL ' : 'PASS ') + (n - fail) + '/' + n + ' v0.5.1');
process.exit(fail ? 1 : 0);
