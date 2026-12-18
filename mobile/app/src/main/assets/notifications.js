/* Venomeum Wallet v0.5.2 — local notifications (added v0.3.9; v0.5.2 Grok UX pack: per-category channels, custom tones, vibration choices) (no server, no push).
 * Pure decision logic, testable in Node. Delivery is Android local
 * notifications via the native bridge; checks run on foreground and
 * in the existing 15-min background-sync tick while the process lives.
 * Nothing here talks to a Venomeum server (there is none): the update
 * check reads the public GitHub Releases API, activity comes from the
 * public explorers already used by background sync. */
(function (global) {
  'use strict';

  function parseVersion(v) {
    var m = String(v || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }
  function compareVersion(a, b) {
    var pa = parseVersion(a), pb = parseVersion(b);
    if (!pa || !pb) return 0;
    for (var i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
    return 0;
  }
  // Notify once per newer version; never for same/older/unparseable.
  function shouldNotifyUpdate(latestTag, currentVersion, lastNotifiedTag) {
    if (!parseVersion(latestTag)) return false;
    if (compareVersion(latestTag, currentVersion) <= 0) return false;
    return String(latestTag).replace(/^v/i, '') !==
           String(lastNotifiedTag || '').replace(/^v/i, '');
  }
  function updateCheckDue(lastCheckAt, now) {
    return !lastCheckAt || (now - lastCheckAt) >= 24 * 60 * 60 * 1000;
  }

  // Activity alert: a NEW latest tx hash vs the previous snapshot.
  // First snapshot never alerts (no baseline). Direction from from/to.
  function activityAlert(prevLatest, nextLatest, ownAddress) {
    if (!prevLatest || !prevLatest.hash) return null;
    if (!nextLatest || !nextLatest.hash) return null;
    if (String(prevLatest.hash).toLowerCase() ===
        String(nextLatest.hash).toLowerCase()) return null;
    var own = String(ownAddress || '').toLowerCase();
    var from = String(nextLatest.from || '').toLowerCase();
    var to = String(nextLatest.to || '').toLowerCase();
    var direction = from && from === own ? 'outgoing'
      : to && to === own ? 'incoming' : 'activity';
    return {
      direction: direction,
      hash: nextLatest.hash,
      title: direction === 'incoming' ? 'Incoming transaction'
        : direction === 'outgoing' ? 'Outgoing transaction' : 'New wallet activity',
      body: (nextLatest.chain || 'Arc Testnet') + ' · ' +
        String(nextLatest.hash).slice(0, 10) + '…' +
        String(nextLatest.hash).slice(-6) + ' — tap to review in Venomeum Wallet.'
    };
  }

  // Faucet reminder: due when 24h since last faucet open AND 24h since
  // last reminder (so it can never nag more than once a day).
  function faucetReminderDue(lastOpenAt, lastRemindedAt, now) {
    var day = 24 * 60 * 60 * 1000;
    if (lastOpenAt && (now - lastOpenAt) < day) return false;
    if (lastRemindedAt && (now - lastRemindedAt) < day) return false;
    return true;
  }


  /* v0.5.2 channels. Android channel sound/vibration are immutable
   * once created, so the channel id carries the chosen sound +
   * vibration (channel versioning): changing a choice creates a
   * fresh channel that actually applies; native deletes stale
   * venomeum_<category>_* channels. DND/silent/system settings
   * always win — never forced. Local only, no push server. */
  var TONES = {
    default: { label: 'Device default', raw: null },
    silent:  { label: 'Silent', raw: null },
    drip:    { label: 'Drip blip (custom)', raw: 'venomeum_drip' },
    chime:   { label: 'Chime (custom)', raw: 'venomeum_chime' },
    victory: { label: 'Victory nod (custom)', raw: 'venomeum_victory' }
  };
  var VIBRATIONS = {
    off:      { label: 'Off', pattern: null },
    light:    { label: 'Light', pattern: [0, 80] },
    standard: { label: 'Standard', pattern: [0, 150] },
    attention:{ label: 'Attention', pattern: [0, 100, 80, 100] }
  };
  /* importance: Android IMPORTANCE_* names. Heads-up only for
   * Activity (HIGH) and due-faucet (DEFAULT w/ heads-up when the
   * user enabled it); Updates stay quiet (LOW). */
  var CHANNELS = {
    activity: { name: 'Activity alerts', importance: 'HIGH',
      defaultSound: 'chime', defaultVibration: 'standard',
      deepLink: 'activity', headsUp: true },
    faucet:   { name: 'Faucet reminders', importance: 'DEFAULT',
      defaultSound: 'drip', defaultVibration: 'light',
      deepLink: 'faucets', headsUp: true },
    updates:  { name: 'Wallet updates', importance: 'LOW',
      defaultSound: 'victory', defaultVibration: 'off',
      deepLink: 'releases', headsUp: false }
  };
  function validSound(v) { return TONES[v] ? v : 'default'; }
  function validVibration(v) { return VIBRATIONS[v] ? v : 'standard'; }
  function channelId(category, sound, vibration) {
    var cat = CHANNELS[category] ? category : 'activity';
    return 'venomeum_' + cat + '_' + validSound(sound) + '_' +
      validVibration(vibration);
  }
  function channelConfig(category, sound, vibration) {
    var cat = CHANNELS[category] ? category : 'activity';
    var snd = validSound(sound), vib = validVibration(vibration);
    return { category: cat, id: channelId(cat, snd, vib),
      name: CHANNELS[cat].name, importance: CHANNELS[cat].importance,
      sound: snd, raw: TONES[snd].raw, vibration: vib,
      pattern: VIBRATIONS[vib].pattern,
      deepLink: CHANNELS[cat].deepLink, headsUp: CHANNELS[cat].headsUp };
  }
  /* Notification body hygiene: truncated addresses/hashes only,
   * never full addresses, amounts stay out unless caller adds a
   * short public amount. */
  function truncateAddr(a) {
    a = String(a || '');
    return a.length > 14 ? a.slice(0, 6) + '…' + a.slice(-4) : a;
  }

  var api = {
    parseVersion: parseVersion, compareVersion: compareVersion,
    shouldNotifyUpdate: shouldNotifyUpdate, updateCheckDue: updateCheckDue,
    activityAlert: activityAlert, faucetReminderDue: faucetReminderDue,
    TONES: TONES, VIBRATIONS: VIBRATIONS, CHANNELS: CHANNELS,
    validSound: validSound, validVibration: validVibration,
    channelId: channelId, channelConfig: channelConfig,
    truncateAddr: truncateAddr
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.VenomeumNotify = api;
})(typeof self !== 'undefined' ? self : globalThis);
