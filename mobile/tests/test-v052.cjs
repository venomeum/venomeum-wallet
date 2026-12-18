/* v0.5.2 Grok UX pack. Public test data, no network. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'mobile/app/src/main/assets/index.html'), 'utf8');
const java = fs.readFileSync(path.join(root, 'mobile/app/src/main/java/io/venomeum/wallet/MainActivity.java'), 'utf8');
const build = fs.readFileSync(path.join(root, 'mobile/scripts/build-apk.sh'), 'utf8');
const manifest = fs.readFileSync(path.join(root, 'mobile/app/src/main/AndroidManifest.xml'), 'utf8');
const provider = fs.readFileSync(path.join(root, 'mobile/app/src/main/assets/provider.js'), 'utf8');
const UX = require(path.join(root, 'mobile/app/src/main/assets/ux.js'));
const N = require(path.join(root, 'mobile/app/src/main/assets/notifications.js'));
const FC = require(path.join(root, 'mobile/app/src/main/assets/faucet-center.js'));
let n = 0, fail = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(a === b, m + ' got=' + a + ' want=' + b);

// version + credits (grok visible)
ok(html.includes('Wallet v0.5.2'), 'version label');
ok(html.includes("const VW_VERSION='0.5.2'"), 'vw version');
ok(build.includes('--version-code 34 --version-name 0.5.2'), 'vc34');
ok(build.includes('venomeum-wallet-v0.5.2.apk'), 'apk name');
eq(JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, '0.5.2', 'pkg');
ok(provider.includes("version: '0.5.2'"), 'provider version');
for (const s of ['grok.com', 'gemini.google.com', 'muse.ai', 'claude.ai'])
  ok(html.includes(s), 'credit ' + s);
ok(html.includes('https://grok.com'), 'grok link in About');

// Home hierarchy: dock Send/Receive/DRIP/AI, smart card, indicators
for (const s of ['quickdock', 'id="actSend"', 'id="actReceive"',
  'id="homeFaucets"', '>DRIP</button>', 'id="homeAi"', 'id="dueFaucetsCard"',
  'Due faucets:', 'id="backupDot"', 'activewallet', 'id="homeAirdrops"',
  'renderDueFaucets', 'dueFaucetsLabel'])
  ok(html.includes(s), 'home ' + s);
ok(!html.includes('violet'), 'no violet accent');

// slide-to-confirm logic: 85% threshold, spring-back, labels
eq(UX.SLIDE_THRESHOLD, 0.85, 'threshold 85');
eq(UX.slideState(0).label, 'Slide to confirm', 'label idle');
eq(UX.slideState(0.5).complete, false, 'half not complete');
eq(UX.slideState(0.85).complete, true, '85 complete');
eq(UX.slideState(0.9).label, 'Release to confirm', 'label release');
eq(UX.slideRelease(0.84).action, 'spring-back', 'early release springs');
eq(UX.slideRelease(0.84).progress, 0, 'spring to 0');
eq(UX.slideRelease(0.85).action, 'complete', 'release completes');
eq(UX.slideProgress(50, 200, 52), 50 / 148, 'progress math');
eq(UX.slideProgress(-10, 200, 52), 0, 'progress clamp low');
eq(UX.slideProgress(999, 200, 52), 1, 'progress clamp high');
// sliders wired on approval/mainnet/removal with button fallbacks,
// approval details above slider (apLines before apSlide in DOM)
for (const s of ['id="apSlide"', 'id="mainnetSlide"', 'id="profRemoveSlide"',
  'id="apApprove"', 'id="mainnetConfirm"', 'wireSlide', 'resetSlide',
  'slidefallback', 'Slide to arm removal'])
  ok(html.includes(s), 'slide ' + s);
ok(html.indexOf('id="apLines"') < html.indexOf('id="apSlide"'),
  'approval details above slider');
ok(html.indexOf('id="apWarnings"') < html.indexOf('id="apSlide"'),
  'warnings above slider');

// haptics mapping + toggle + debounce
eq(UX.hapticFor('copy').constant, 'CONTEXT_CLICK', 'copy light tick');
eq(UX.hapticFor('selection').constant, 'CLOCK_TICK', 'selection subtle');
eq(UX.hapticFor('success').constant, 'CONFIRM', 'success confirm');
eq(UX.hapticFor('claim').constant, 'CONFIRM', 'claim success');
eq(UX.hapticFor('unlock').strength, 'medium-strong', 'unlock strength');
eq(UX.hapticFor('threshold').constant, 'LONG_PRESS', 'threshold distinct');
eq(UX.hapticFor('highRisk').constant, 'REJECT', 'high-risk heavier');
eq(UX.hapticFor('error').constant, 'REJECT', 'failure reject');
eq(UX.hapticFor('bogus'), null, 'unknown haptic null');
eq(UX.hapticAllowed(true, 0, 1000), true, 'haptic allowed on');
eq(UX.hapticAllowed(false, 0, 1000), false, 'haptic toggle off');
eq(UX.hapticAllowed(true, 1000, 1050), false, 'haptic debounced');
eq(UX.hapticAllowed(true, 1000, 1200), true, 'haptic after debounce');
for (const s of ['id="hapticsSel"', "haptic('copy')", "haptic('unlock')",
  "haptic('highRisk')", 'performHapticFeedback', 'HapticFeedbackConstants'])
  ok(html.includes(s) || java.includes(s), 'haptic wiring ' + s);
ok(!manifest.includes('VIBRATE'), 'no VIBRATE permission added');

// swipe reveal state + long-press + sheet handles + pull refresh
eq(UX.swipeRelease(-80).open, true, 'swipe opens past threshold');
eq(UX.swipeRelease(-80).offset, -128, 'swipe open offset');
eq(UX.swipeRelease(-20).open, false, 'short swipe closes');
eq(UX.swipeOffset(30), 0, 'right swipe no reveal');
eq(UX.swipeOffset(-999), -128, 'swipe clamped');
for (const s of ['wireSwipeRows', 'data-swipe-row', 'sheethandle',
  'ensureSheetHandle', 'pullIndicator', 'Release to refresh'])
  ok(html.includes(s), 'gesture ' + s);

// due faucets count from real queue plan
const NOW = 1797606000000;
const plan = FC.queuePlan(FC.defaultState(), NOW, 'testnet');
eq(UX.dueFaucetsCount(plan), FC.CATALOG.length, 'all due fresh');
eq(UX.dueFaucetsCount(FC.queuePlan(FC.defaultState(), NOW, 'mainnet')), 0,
  'mainnet due 0');
eq(UX.dueFaucetsLabel(3, 'testnet'), 'Due faucets: 3 · DRIP ready', 'due label');
eq(UX.dueFaucetsLabel(0, 'testnet'),
  'No faucets due — all on cooldown', 'due label empty');

// notification channels + custom tones + vibration + versioning
eq(N.CHANNELS.activity.importance, 'HIGH', 'activity HIGH heads-up');
eq(N.CHANNELS.faucet.importance, 'DEFAULT', 'faucet DEFAULT');
eq(N.CHANNELS.updates.importance, 'LOW', 'updates LOW quiet');
eq(N.CHANNELS.activity.deepLink, 'activity', 'deep link activity');
eq(N.CHANNELS.faucet.deepLink, 'faucets', 'deep link faucets');
eq(N.CHANNELS.updates.deepLink, 'releases', 'deep link releases');
eq(N.TONES.drip.raw, 'venomeum_drip', 'drip tone raw');
eq(N.TONES.chime.raw, 'venomeum_chime', 'chime tone raw');
eq(N.TONES.victory.raw, 'venomeum_victory', 'victory tone raw');
eq(N.TONES.default.raw, null, 'device default tone');
eq(N.TONES.silent.raw, null, 'silent tone');
eq(JSON.stringify(N.VIBRATIONS.light.pattern), '[0,80]', 'vib light');
eq(JSON.stringify(N.VIBRATIONS.standard.pattern), '[0,150]', 'vib standard');
eq(JSON.stringify(N.VIBRATIONS.attention.pattern), '[0,100,80,100]', 'vib attention');
eq(N.VIBRATIONS.off.pattern, null, 'vib off');
eq(N.channelId('faucet', 'drip', 'light'), 'venomeum_faucet_drip_light',
  'channel versioning id');
ok(N.channelId('faucet', 'chime', 'light') !==
   N.channelId('faucet', 'drip', 'light'), 'sound change = new channel');
eq(N.channelId('activity', 'bogus', 'bogus'),
  'venomeum_activity_default_standard', 'invalid choices fall back');
const cfg = N.channelConfig('updates', 'victory', 'off');
eq(cfg.raw, 'venomeum_victory', 'config raw');
eq(cfg.pattern, null, 'config vib off');
eq(N.truncateAddr('0x09045763Ea68FB7Ef0E0e51C26bcCf45846077f1'),
  '0x0904…77f1', 'truncated address only');
// tone assets bundled, short/small
for (const raw of ['venomeum_drip', 'venomeum_chime', 'venomeum_victory']) {
  const f = path.join(root, 'mobile/app/src/main/res/raw/' + raw + '.wav');
  ok(fs.existsSync(f), 'tone asset ' + raw);
  const size = fs.statSync(f).size;
  ok(size > 5000 && size < 100000, 'tone small ' + raw + ' ' + size);
  // 22050Hz 16-bit mono: duration = (size-44)/44100 < 1.5s
  ok((size - 44) / 44100 < 1.5, 'tone short ' + raw);
}
// settings UI: master, per-channel sound/vib, preview wiring
for (const s of ['id="notifyMasterSel"', 'id="notifySound-activity"',
  'id="notifySound-faucet"', 'id="notifySound-updates"',
  'id="notifyVib-activity"', 'id="notifyVib-faucet"',
  'id="notifyVib-updates"', 'data-tone-preview', 'previewTone',
  'Drip blip (custom)', 'Chime (custom)', 'Victory nod (custom)',
  'Device default', 'Silent', 'notifyChannel', '__vwDeepLink',
  'fresh channel version'])
  ok(html.includes(s), 'notify ui ' + s);
for (const s of ['notifyChannel', 'previewTone', 'venomeum_drip',
  'venomeum_chime', 'venomeum_victory', 'deleteNotificationChannel',
  'vw_deep_link', 'onNewIntent', 'VISIBILITY_PRIVATE',
  'USAGE_NOTIFICATION'])
  ok(java.includes(s), 'notify java ' + s);
// foreground toast instead of heads-up
ok(html.includes("if(!document.hidden&&currentView==='homeView'){toast(title);"),
  'foreground toast');

// accessibility: 48dp targets, reduced motion, contrast >=4.5
for (const s of ['min-height:48px', 'min-width:48px',
  'prefers-reduced-motion', 'aria-valuenow', 'role="slider"'])
  ok(html.includes(s), 'a11y ' + s);
for (const bg of [UX.TOKENS.bg, UX.TOKENS.surface, UX.TOKENS.surface2])
  ok(UX.contrastRatio(UX.TOKENS.muted, bg) >= 4.5,
    'muted contrast on ' + bg + ' ' +
    UX.contrastRatio(UX.TOKENS.muted, bg).toFixed(2));
ok(UX.contrastRatio(UX.TOKENS.ink, UX.TOKENS.surface) >= 4.5, 'ink contrast');
ok(Math.abs(UX.contrastRatio('#FFFFFF', '#000000') - 21) < 0.1, 'contrast 21:1');
// skeleton / honest unavailable
for (const s of ['skel', 'Balance unavailable', 'last success',
  'tap Refresh balances to retry'])
  ok(html.includes(s), 'loading ' + s);

console.log((fail ? 'FAIL ' : 'PASS ') + (n - fail) + '/' + n);
process.exit(fail ? 1 : 0);
