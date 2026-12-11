'use strict';

const $ = (id) => document.getElementById(id);
const views = ['view-loading', 'view-import', 'view-unlock', 'view-main'];
let status = null;

function call(method, params) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ kind: 'internal', method, params }, (res) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message || 'Wallet unavailable'));
      } else if (res && typeof res === 'object' && res.error) {
        reject(new Error(res.error.message || String(res.error)));
      } else if (res && typeof res === 'object' && 'result' in res) {
        resolve(res.result);
      } else {
        resolve(res);
      }
    });
  });
}

function show(view) {
  for (const v of views) $(v).classList.toggle('hidden', v !== view);
  const main = view === 'view-main';
  $('bottom-nav').classList.toggle('hidden', !main);
  $('gear-btn').classList.toggle('hidden', !main);
  $('conn-pill').classList.toggle('hidden', !main);
}
function short(a) { return a ? a.slice(0, 6) + '…' + a.slice(-4) : '—'; }
function gotoPage(page) {
  for (const pg of ['wallet', 'activity', 'browser', 'settings'])
    $('page-' + pg).classList.toggle('hidden', pg !== page);
  document.querySelectorAll('#bottom-nav button').forEach(b =>
    b.classList.toggle('on', b.dataset.page === page));
  window.scrollTo(0, 0);
}
function setError(err) {
  $('error').textContent = err ? String(err.message || err) : '';
}
async function run(fn) {
  setError(null);
  try { await fn(); } catch (err) { setError(err); }
}

async function refresh() {
  status = await call('get_status');
  if (!status || !status.hasWallet) { show('view-import'); return; }
  if (status.locked) { show('view-unlock'); $('unlock-password').focus(); return; }
  renderMain();
  show('view-main');
  await refreshBalances();
}

function renderMain() {
  $('evm-address').textContent = status.evmAddress || '—';
  $('sol-address').textContent = status.solanaAddress || '—';
  $('evm-short').textContent = short(status.evmAddress);
  $('sol-short').textContent = status.solanaAddress
    ? status.solanaAddress.slice(0, 10) + '…' + status.solanaAddress.slice(-4) : '—';
  $('conn-text').textContent = 'Connected / Wallet imported';
  $('set-mode').textContent = (status.mode || 'testnet').toUpperCase();
  $('autolock-sel').value = String(status.autoLockMin != null ? status.autoLockMin : 15);
  $('autolock-note').textContent = status.autoLockMin === 0
    ? 'Auto-lock: never (not recommended)'
    : 'Auto-lock: ' + (status.autoLockMin != null ? status.autoLockMin : 15) + ' min idle';
  renderActivity();
  const extra = $('extra-addresses');
  extra.textContent = '';
  const labels = { btc: 'BTC', btcTestnet: 'BTC testnet', ton: 'TON', tron: 'TRON', near: 'NEAR', zcashTestnet: 'Zcash testnet' };
  for (const [key, label] of Object.entries(labels)) {
    const addr = status.addresses && status.addresses[key];
    if (!addr) continue;
    const row = document.createElement('div'); row.className = 'addr';
    const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = label;
    const code = document.createElement('code'); code.textContent = addr;
    row.append(tag, code); extra.appendChild(row);
  }

  renderChains();
  renderTokens();

  const box = $('permissions');
  box.textContent = '';
  const perms = status.permissions || [];
  $('permissions-empty').classList.toggle('hidden', perms.length > 0);
  for (const perm of perms) {
    const row = document.createElement('div');
    row.className = 'perm';
    const label = document.createElement('span');
    label.className = 'origin';
    label.textContent = perm.origin +
      (perm.accounts && perm.accounts.length ? ' — ' + perm.accounts.join(', ') : '');
    const btn = document.createElement('button');
    btn.className = 'small danger';
    btn.type = 'button';
    btn.textContent = 'Revoke';
    btn.addEventListener('click', () => run(async () => {
      await call('revoke_permission', { origin: perm.origin });
      await refresh();
    }));
    row.append(label, btn);
    box.appendChild(row);
  }
}


function allChains() {
  const custom = {};
  for (const c of (status && status.customChains) || []) custom[c.id] = c;
  const list = [];
  for (const [id, name, symbol, testnet, rpcs, explorer] of (globalThis.VenomeumChains || [])) {
    if (id != null && custom[id]) continue;
    list.push({ id, name, symbol, testnet: !!testnet, rpcs, explorer, custom: false });
  }
  for (const c of Object.values(custom)) list.push({ ...c, rpcs: c.rpcs || [c.rpc] });
  return list;
}
function renderChains() {
  const mode = (status && status.mode) || 'testnet';
  $('conn-pill').classList.toggle('mainnet', mode === 'mainnet');
  $('mode-testnet').className = mode === 'testnet' ? 'on' : '';
  $('mode-mainnet').className = mode === 'mainnet' ? 'on mainnetOn' : '';
  $('tab-chains').textContent = mode === 'testnet' ? 'Testnets' : 'Mainnets';
  $('mainnet-warn').classList.toggle('hidden', mode !== 'mainnet');
  const q = ($('chain-search').value || '').trim().toLowerCase();
  const wantTestnet = mode === 'testnet';
  const matches = allChains().filter(c => c.testnet === wantTestnet &&
    (!q || c.name.toLowerCase().includes(q) || String(c.id) === q));
  const select = $('chain-select');
  select.textContent = '';
  for (const chain of matches.slice(0, 200)) {
    const opt = document.createElement('option');
    opt.value = chain.id == null ? '' : String(chain.id);
    opt.disabled = chain.id == null;
    opt.textContent = chain.name + (chain.id != null ? ' · ' + chain.id : ' · no chainId in source') +
      (chain.custom ? ' · Custom' : '') + (chain.rpcs && chain.rpcs.length ? '' : ' · no RPC (view-only)');
    if (String(chain.id) === String(status.chainId)) opt.selected = true;
    select.appendChild(opt);
  }
  const sendSel = $('send-chain'); sendSel.textContent = '';
  const pinned = [5042002, 46630, 11155111, 560048, 84532, 1, 8453];
  const sendMatches = allChains().filter(c => c.testnet === wantTestnet && c.id != null);
  sendMatches.sort((a, b) => {
    const pa = pinned.indexOf(a.id), pb = pinned.indexOf(b.id);
    if (pa >= 0 || pb >= 0) return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb);
    return a.name.localeCompare(b.name);
  });
  for (const chain of sendMatches.slice(0, 300)) {
    const opt = document.createElement('option');
    opt.value = String(chain.id);
    opt.textContent = chain.name + ' (' + (chain.testnet ? 'testnet' : 'MAINNET') + ')' +
      (chain.custom ? ' · Custom' : '');
    if (String(chain.id) === String(status.chainId)) opt.selected = true;
    sendSel.appendChild(opt);
  }
  const st = status.chainStats || {};
  $('chain-note').textContent = matches.length + ' ' + mode + ' networks' +
    (matches.length > 200 ? ' (showing 200, search to narrow)' : '') +
    ' · registry ' + (st.total || '?') + ' chains, ' + (st.withRpc || '?') + ' with RPC';
  const cl = $('custom-list'); cl.textContent = '';
  for (const c of (status.customChains || [])) {
    const row = document.createElement('div'); row.className = 'perm';
    const label = document.createElement('span'); label.className = 'origin';
    label.textContent = c.name + ' · ' + c.id + ' · Custom · ' + (c.testnet ? 'testnet' : 'MAINNET');
    const edit = document.createElement('button'); edit.className = 'small secondary'; edit.type = 'button'; edit.textContent = 'Edit';
    edit.addEventListener('click', () => {
      $('custom-name').value = c.name; $('custom-id').value = c.id; $('custom-rpc').value = c.rpc;
      $('custom-symbol').value = c.symbol; $('custom-explorer').value = c.explorer || '';
      $('custom-testnet').checked = !!c.testnet; $('custom-form').classList.remove('hidden');
    });
    const del = document.createElement('button'); del.className = 'small danger'; del.type = 'button'; del.textContent = 'Delete';
    del.addEventListener('click', () => run(async () => {
      status = await call('delete_custom_chain', { chainId: c.id }); renderMain(); await refreshBalances();
    }));
    row.append(label, edit, del); cl.appendChild(row);
  }
}
async function ensureRpcPermission(rpcUrl) {
  if (!rpcUrl || !chrome.permissions) return true;
  try {
    const origin = new URL(rpcUrl).origin + '/*';
    if (await chrome.permissions.contains({ origins: [origin] })) return true;
    return await chrome.permissions.request({ origins: [origin] });
  } catch { return false; }
}


let tokenBalancesCache = {};
function chainTokens() {
  const mode = (status && status.mode) || 'testnet';
  const base = mode === 'testnet'
    ? ((globalThis.VenomeumTestnetTokens || {})[status.chainId] || [])
        .map(([address, symbol, name, decimals, logo]) => ({ address, symbol, name, decimals, logo }))
    : ((globalThis.VenomeumTokens || {})[status.chainId] || [])
        .map(([address, symbol, name, decimals, logo]) => ({ address, symbol, name, decimals, logo }));
  const custom = ((status.customTokens || {})[status.chainId] || [])
    .map(t => ({ ...t, logo: '' }));
  const seen = new Set(custom.map(t => t.address.toLowerCase()));
  return [...custom, ...base.filter(t => !seen.has(t.address.toLowerCase()))];
}
function renderTokens() {
  const q = ($('token-search').value || '').trim().toLowerCase();
  const list = chainTokens().filter(t => !q || t.symbol.toLowerCase().includes(q) ||
    t.name.toLowerCase().includes(q) || t.address.toLowerCase() === q);
  const box = $('token-list'); box.textContent = '';
  if (!list.length) {
    const p = document.createElement('p'); p.className = 'muted';
    p.textContent = 'No curated tokens for this chain — add a custom token below.';
    box.appendChild(p); return;
  }
  for (const t of list.slice(0, 50)) {
    const row = document.createElement('div'); row.className = 'tokrow';
    const icon = document.createElement('span'); icon.className = 'tokicon';
    if (t.logo === 'halftone') {
      const img = document.createElement('img'); img.src = 'icons/halftone.jpg'; img.alt = '';
      icon.appendChild(img);
    } else if (t.logo) {
      const img = document.createElement('img'); img.src = t.logo; img.loading = 'lazy'; img.alt = '';
      img.addEventListener('error', () => { icon.textContent = (t.symbol || '?').slice(0, 2).toUpperCase(); });
      icon.appendChild(img);
    } else icon.textContent = (t.symbol || '?').slice(0, 2).toUpperCase();
    row.appendChild(icon);
    const label = document.createElement('div'); label.className = 'tokname';
    const bal = tokenBalancesCache[t.address.toLowerCase()];
    label.textContent = t.symbol;
    const sub = document.createElement('div'); sub.className = 'toksub';
    sub.textContent = t.name + (t.custom ? ' · Custom' : '');
    label.appendChild(sub);
    row.appendChild(label);
    const balEl = document.createElement('div'); balEl.className = 'tokbal';
    balEl.textContent = bal != null ? bal + ' ' + t.symbol : '—';
    row.appendChild(balEl);
    if (t.custom) {
      const del = document.createElement('button'); del.className = 'small danger'; del.type = 'button'; del.textContent = 'Delete';
      del.addEventListener('click', () => run(async () => {
        status = await call('delete_custom_token', { address: t.address }); renderMain();
      }));
      row.appendChild(del);
    }
    box.appendChild(row);
  }
}
function initialsEl(symbol) {
  const s = document.createElement('span');
  s.textContent = (symbol || '?').slice(0, 2).toUpperCase();
  s.style.cssText = 'width:24px;height:24px;border:1px solid #555;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:10px;flex:none';
  return s;
}

async function refreshBalances() {
  $('native-balance').textContent = '…';
  try {
    const bal = await call('get_balances');
    $('native-balance').textContent =
      (bal && bal.native != null ? String(bal.native) : '—') +
      (bal && bal.symbol ? ' ' + bal.symbol : '');
    $('balance-note').textContent = bal && bal.noRpc ? 'No public RPC — view-only. Explorer: ' + (bal.explorer || 'n/a') : '';
    $('vmh-balance').textContent = bal && bal.vmh != null ? String(bal.vmh) : '—';
    $('vmh-name').textContent = bal && bal.vmhName ? String(bal.vmhName) : '(no name)';
    $('vmh-handle').textContent = bal && bal.vmhName
      ? '@' + String(bal.vmhName).replace(/\.vmh$/, '') + ' · .vmh name' : '@vmh_user · .vmh name';
    $('balance-chain').textContent = (bal && bal.chainName) || '—';
    $('native-icon').textContent = ((bal && bal.symbol) || 'ETH').slice(0, 4);
    $('sol-balance').textContent = (bal && bal.solana) || '—';
  } catch (err) {
    $('native-balance').textContent = '—';
    $('balance-note').textContent = 'Could not load balances: ' + String(err.message || err);
  }
}

async function copyText(text, btn) {
  if (!text || text === '—') return;
  try {
    await navigator.clipboard.writeText(text);
    const old = btn.textContent;
    btn.textContent = 'Copied';
    setTimeout(() => { btn.textContent = old; }, 1200);
  } catch (_) { setError(new Error('Copy failed — select the address manually.')); }
}

$('import-btn').addEventListener('click', () => run(async () => {
  const mnemonic = $('import-mnemonic').value.trim().replace(/\s+/g, ' ');
  const password = $('import-password').value;
  if (!mnemonic) throw new Error('Enter your recovery phrase.');
  if (password.length < 12) throw new Error('Password must be at least 12 characters.');
  if (password !== $('import-confirm').value) throw new Error('Passwords do not match.');
  $('import-btn').disabled = true;
  try {
    await call('import_wallet', { mnemonic, password });
    $('import-mnemonic').value = '';
    $('import-password').value = '';
    $('import-confirm').value = '';
    await refresh();
  } finally { $('import-btn').disabled = false; }
}));

$('unlock-btn').addEventListener('click', () => run(async () => {
  const password = $('unlock-password').value;
  if (!password) throw new Error('Enter your password.');
  $('unlock-btn').disabled = true;
  try {
    await call('unlock', { password });
    $('unlock-password').value = '';
    await refresh();
  } finally { $('unlock-btn').disabled = false; }
}));
$('unlock-password').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('unlock-btn').click();
});

$('chain-select').addEventListener('change', (e) => run(async () => {
  const chain = allChains().find(c => String(c.id) === e.target.value);
  if (!chain) return;
  if (chain.rpcs && chain.rpcs[0]) await ensureRpcPermission(chain.rpcs[0]);
  status = await call('switch_chain', { chainId: chain.id });
  renderMain(); await refreshBalances();
}));
$('chain-search').addEventListener('input', () => { if (status) renderChains(); });
$('mode-testnet').addEventListener('click', () => run(async () => {
  status = await call('set_mode', { mode: 'testnet' }); renderMain(); await refreshBalances();
}));
$('mode-mainnet').addEventListener('click', () => run(async () => {
  if (!window.confirm('⚠️ REAL VALUE — switch to MAINNET mode? Transactions spend real funds.')) return;
  status = await call('set_mode', { mode: 'mainnet' }); renderMain(); await refreshBalances();
}));
$('custom-toggle').addEventListener('click', () => $('custom-form').classList.toggle('hidden'));
$('custom-save').addEventListener('click', () => run(async () => {
  const chain = { name: $('custom-name').value, chainId: Number($('custom-id').value),
    rpc: $('custom-rpc').value.trim(), symbol: $('custom-symbol').value,
    explorer: $('custom-explorer').value.trim(), testnet: $('custom-testnet').checked };
  await ensureRpcPermission(chain.rpc);
  try {
    status = await call('add_custom_chain', { chain, allowWarning: false });
  } catch (err) {
    if (!/save anyway/i.test(err.message)) throw err;
    if (!window.confirm(err.message + '\nSave anyway?')) return;
    status = await call('add_custom_chain', { chain, allowWarning: true });
  }
  renderMain();
}));
$('refresh-btn').addEventListener('click', () => run(refreshBalances));
$('token-search').addEventListener('input', () => { if (status) renderTokens(); });
$('token-refresh').addEventListener('click', () => run(async () => {
  const toks = chainTokens().slice(0, 30);
  const res = await call('get_token_balances', { tokens: toks });
  tokenBalancesCache = {};
  for (const r of res || []) tokenBalancesCache[r.address.toLowerCase()] = r.balance != null ? r.balance : 'unavailable';
  renderTokens();
}));
$('custom-token-add').addEventListener('click', () => run(async () => {
  status = await call('add_custom_token', { address: $('custom-token-address').value.trim() });
  $('custom-token-address').value = ''; renderMain();
}));
$('copy-evm').addEventListener('click', (e) => copyText(status && status.evmAddress, e.currentTarget));
$('copy-sol').addEventListener('click', (e) => copyText(status && status.solanaAddress, e.currentTarget));
$('lock-btn').addEventListener('click', () => run(async () => {
  await call('lock');
  await refresh();
}));

async function forget() {
  if (!window.confirm('Forget this wallet? The encrypted vault is deleted from this device. ' +
      'You will need your recovery phrase to restore it.')) return;
  await call('forget');
  await refresh();
}
$('forget-btn').addEventListener('click', () => run(forget));
$('forget-btn-locked').addEventListener('click', () => run(forget));


function renderActivity() {
  const box = $('activity-list'); if (!box) return;
  const list = (status && status.activity) || [];
  box.textContent = '';
  if (!list.length) {
    const p = document.createElement('p'); p.className = 'muted';
    p.textContent = 'No activity yet. Sends and signatures from this wallet will appear here.';
    box.appendChild(p); return;
  }
  for (const a of list) {
    const row = document.createElement('div'); row.className = 'actrow';
    const title = document.createElement('div');
    title.textContent = a.type === 'send'
      ? 'Sent ' + (a.amount || '') + ' ' + (a.symbol || '') + ' · ' + (a.chain || '')
      : a.type === 'sign' ? 'Signed message' : 'Activity';
    title.style.fontWeight = '700';
    const detail = document.createElement('div'); detail.className = 'muted';
    detail.textContent = a.type === 'send'
      ? 'To ' + short(a.to || '') + (a.hash ? ' · ' + short(a.hash) : '')
      : String(a.message || '').slice(0, 80);
    const when = document.createElement('div'); when.className = 'muted';
    when.textContent = new Date(a.t).toLocaleString();
    row.append(title, detail, when);
    if (a.explorer && a.hash) {
      const link = document.createElement('a');
      link.href = a.explorer + '/tx/' + a.hash; link.target = '_blank'; link.rel = 'noreferrer';
      link.textContent = 'View on explorer';
      row.appendChild(link);
    }
    box.appendChild(row);
  }
}
document.querySelectorAll('#bottom-nav button').forEach(b =>
  b.addEventListener('click', () => gotoPage(b.dataset.page)));
$('gear-btn').addEventListener('click', () => gotoPage('settings'));
$('act-activity').addEventListener('click', () => gotoPage('activity'));
$('act-send').addEventListener('click', () => {
  $('send-body').classList.remove('hidden'); $('send-chev').textContent = '⌃';
  $('send-card').scrollIntoView({ behavior: 'smooth' });
});
$('act-sign').addEventListener('click', () => {
  $('sign-body').classList.remove('hidden'); $('sign-chev').textContent = '⌃';
  $('sign-card').scrollIntoView({ behavior: 'smooth' });
});
$('act-receive').addEventListener('click', () => {
  const panel = $('receive-panel');
  panel.classList.toggle('hidden');
  if (panel.classList.contains('hidden') || !status || !status.evmAddress) return;
  $('receive-addr').textContent = status.evmAddress;
  try {
    const qr = qrcode(0, 'M'); qr.addData(status.evmAddress); qr.make();
    $('qr-box').innerHTML = qr.createImgTag(4, 8);
  } catch { $('qr-box').textContent = 'QR unavailable'; }
});
$('copy-receive').addEventListener('click', (e) => copyText(status && status.evmAddress, e.currentTarget));
function collapse(headId, bodyId, chevId) {
  $(headId).addEventListener('click', () => {
    const b = $(bodyId); b.classList.toggle('hidden');
    $(chevId).textContent = b.classList.contains('hidden') ? '⌄' : '⌃';
  });
}
collapse('send-head', 'send-body', 'send-chev');
collapse('sign-head', 'sign-body', 'sign-chev');
function setAssetsTab(tab) {
  $('tab-tokens').classList.toggle('on', tab === 'tokens');
  $('tab-chains').classList.toggle('on', tab === 'chains');
  $('assets-tokens').classList.toggle('hidden', tab !== 'tokens');
  $('assets-chains').classList.toggle('hidden', tab !== 'chains');
}
$('tab-tokens').addEventListener('click', () => setAssetsTab('tokens'));
$('tab-chains').addEventListener('click', () => setAssetsTab('chains'));
$('send-chain').addEventListener('change', (e) => run(async () => {
  const chain = allChains().find(c => String(c.id) === e.target.value);
  if (!chain) return;
  if (chain.rpcs && chain.rpcs[0]) await ensureRpcPermission(chain.rpcs[0]);
  status = await call('switch_chain', { chainId: chain.id });
  renderMain(); await refreshBalances();
}));
$('paste-btn').addEventListener('click', () => run(async () => {
  $('send-to').value = (await navigator.clipboard.readText()).trim();
}));
$('max-btn').addEventListener('click', () => run(async () => {
  const bal = await call('get_balances');
  if (bal && bal.native != null) $('send-amount').value = String(bal.native);
  setError(new Error('MAX set to full balance — leave room for gas or the send will fail.'));
}));
$('sim-btn').addEventListener('click', () => run(async () => {
  const r = await call('simulate_send', { to: $('send-to').value, amount: $('send-amount').value || '0' });
  $('sim-out').textContent = r.simulation + ' · To ' + r.to + ' · ' + r.chainName;
}));
$('send-btn').addEventListener('click', () => run(async () => {
  const sim = await call('simulate_send', { to: $('send-to').value, amount: $('send-amount').value || '0' });
  const warn = sim.testnet ? '' : '\n⚠️ REAL VALUE MAINNET';
  if (!window.confirm('Send ' + $('send-amount').value + ' ' + sim.symbol + ' on ' + sim.chainName +
      '\nTo: ' + sim.to + '\n' + sim.simulation + warn)) return;
  const r = await call('send_native', { to: $('send-to').value, amount: $('send-amount').value || '0' });
  $('send-out').textContent = 'Sent: ' + r.hash;
  status = await call('get_status'); renderMain(); await refreshBalances();
}));
let lastSig = '';
$('sign-btn').addEventListener('click', () => run(async () => {
  const r = await call('sign_message', { message: $('sign-msg').value });
  lastSig = r.signature;
  $('sign-out').textContent = 'Signature: ' + lastSig.slice(0, 10) + '…' + lastSig.slice(-6);
  $('sign-out-wrap').classList.remove('hidden');
  status = await call('get_status'); renderActivity();
}));
$('copy-sig').addEventListener('click', (e) => copyText(lastSig, e.currentTarget));
$('clear-activity').addEventListener('click', () => run(async () => {
  status = await call('clear_activity'); renderActivity();
}));
$('dapp-open').addEventListener('click', () => {
  let u = $('dapp-url').value.trim() || 'https://venomeum.github.io/';
  if (!/^https:\/\//i.test(u)) u = 'https://' + u;
  chrome.tabs.create({ url: u });
});
$('autolock-sel').addEventListener('change', (e) => run(async () => {
  status = await call('set_autolock', { minutes: Number(e.target.value) }); renderMain();
}));
$('chg-pw-btn').addEventListener('click', () => run(async () => {
  if ($('chg-new').value.length < 12) throw new Error('New password must be at least 12 characters');
  if ($('chg-new').value !== $('chg-new2').value) throw new Error('New passwords do not match');
  status = await call('change_password', { oldPassword: $('chg-old').value, newPassword: $('chg-new').value });
  $('chg-old').value = ''; $('chg-new').value = ''; $('chg-new2').value = '';
  setError(new Error('Password changed.'));
}));
$('lock-btn2').addEventListener('click', () => run(async () => {
  await call('lock'); gotoPage('wallet'); await refresh();
}));

run(refresh);
