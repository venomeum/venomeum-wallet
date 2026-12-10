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

  const select = $('chain-select');
  select.textContent = '';
  for (const chain of status.chains || []) {
    const opt = document.createElement('option');
    opt.value = String(chain.id);
    opt.textContent = chain.name + (chain.testnet ? ' (testnet)' : '');
    if (String(chain.id) === String(status.chainId)) opt.selected = true;
    select.appendChild(opt);
  }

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

async function refreshBalances() {
  $('native-balance').textContent = '…';
  try {
    const bal = await call('get_balances');
    $('native-balance').textContent =
      (bal && bal.native != null ? String(bal.native) : '—') +
      (bal && bal.symbol ? ' ' + bal.symbol : '');
    $('balance-note').textContent = '';
    $('vmh-balance').textContent = bal && bal.vmh != null ? String(bal.vmh) + ' VMH' : '—';
    $('vmh-name').textContent = bal && bal.vmhName ? String(bal.vmhName) : 'none';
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
  const n = Number(e.target.value);
  await call('switch_chain', { chainId: Number.isFinite(n) ? n : e.target.value });
  await refresh();
}));
$('refresh-btn').addEventListener('click', () => run(refreshBalances));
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

run(refresh);
