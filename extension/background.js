// Venomeum Wallet v0.2.0 — background service worker (clean-room shell).
// Chain layer: Any Wallet Kit packages (Apache-2.0, bundled in
// awk-bundle.js; see NOTICE + RELEASE-v0.2.0.md). Signer != account:
// AWK managers hold the seed, accounts sign; this shell owns vault,
// approvals, UI and RPC policy. crypto.js remains for vault + helpers.
importScripts('crypto.js', 'awk-bundle.js');
const C = VenomeumCrypto;
const AWK = VenomeumAWK;

const CHAINS = {
  5042002: { id: 5042002, name: 'Arc Testnet', symbol: 'USDC', testnet: true, rpc: 'https://arc-testnet.drpc.org', explorer: 'https://explorer.testnet.arc.io' },
  46630: { id: 46630, name: 'Robinhood Chain Testnet', symbol: 'ETH', testnet: true, rpc: 'https://rpc.testnet.chain.robinhood.com', explorer: 'https://explorer.testnet.chain.robinhood.com' },
  11155111: { id: 11155111, name: 'Ethereum Sepolia', symbol: 'ETH', testnet: true, rpc: 'https://ethereum-sepolia-rpc.publicnode.com', explorer: 'https://sepolia.etherscan.io' },
  560048: { id: 560048, name: 'Hoodi Testnet', symbol: 'ETH', testnet: true, rpc: 'https://ethereum-hoodi-rpc.publicnode.com', explorer: 'https://hoodi.etherscan.io' },
  84532: { id: 84532, name: 'Base Sepolia', symbol: 'ETH', testnet: true, rpc: 'https://sepolia.base.org', explorer: 'https://sepolia.basescan.org' },
  1: { id: 1, name: 'Ethereum', symbol: 'ETH', testnet: false, rpc: 'https://eth.llamarpc.com', explorer: 'https://etherscan.io' },
  8453: { id: 8453, name: 'Base', symbol: 'ETH', testnet: false, rpc: 'https://mainnet.base.org', explorer: 'https://basescan.org' },
};
const SOLANA = {
  'devnet': 'https://api.devnet.solana.com',
  'mainnet-beta': 'https://api.mainnet-beta.solana.com',
};
const VMH_ARC = '0xeF8a48269661Fd8d5FE1453A74d27Fe375178cef';
const NAMES_ARC = '0x5a146cC69101e61f1C6700B5C9E781Eb507600A4';
const AUTO_LOCK_MS = 15 * 60 * 1000;
const APPROVAL_TTL_MS = 5 * 60 * 1000;

// ---------- state ----------
let unlocked = null; // {seed, awk:AwkWallet, evmAddress, solanaAddress, addresses, lastActive}
let activeChainId = 5042002;
const pending = new Map(); // id -> {resolve, reject, info, timer}
let approvalSeq = 0;

async function storageGet(area, keys) { return chrome.storage[area].get(keys); }
async function storageSet(area, obj) { return chrome.storage[area].set(obj); }

async function loadChain() {
  const { vw_chain } = await storageGet('local', ['vw_chain']);
  if (vw_chain && CHAINS[vw_chain]) activeChainId = vw_chain;
}
loadChain();

// ---------- vault ----------
async function deriveAccounts(seed) {
  const evmChains = {};
  for (const c of Object.values(CHAINS)) evmChains[c.id] = c.rpc;
  const awk = await AWK.createWallet(seed, { evmChains, solanaRpc: SOLANA.devnet });
  return {
    seed, awk,
    evmAddress: awk.addresses.evm, solanaAddress: awk.addresses.solana,
    addresses: awk.addresses,
    lastActive: Date.now(),
  };
}
async function importWallet(mnemonic, password) {
  const phrase = String(mnemonic || '').trim().toLowerCase().replace(/\s+/g, ' ');
  // AWK BIP-39 validation incl. checksum (v0.1 was format-only).
  if (!AWK.isValidMnemonic(phrase)) throw err(4001, 'Invalid recovery phrase (check words + checksum)');
  if (!password || password.length < 12) throw err(4001, 'Password must be at least 12 characters');
  const seed = await AWK.seedFromMnemonic(phrase);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await C.pbkdf2Sha256(password, salt, 600000, 32);
  const enc = await C.aesGcmEncrypt(key, seed);
  await storageSet('local', { vw_vault: { v: 1, salt: C.bytesToHex(salt), iv: C.bytesToHex(enc.iv), ct: C.bytesToHex(enc.ciphertext), iter: 600000 } });
  await storageSet('session', { vw_session_key: C.bytesToHex(key) });
  unlocked = await deriveAccounts(seed);
  scheduleAutoLock();
  return status();
}
async function unlock(password) {
  const { vw_vault } = await storageGet('local', ['vw_vault']);
  if (!vw_vault) throw err(4001, 'No wallet imported');
  const key = await C.pbkdf2Sha256(password, C.hexToBytes(vw_vault.salt), vw_vault.iter, 32);
  let seed;
  try { seed = await C.aesGcmDecrypt(key, C.hexToBytes(vw_vault.iv), C.hexToBytes(vw_vault.ct)); }
  catch { throw err(4001, 'Wrong password'); }
  await storageSet('session', { vw_session_key: C.bytesToHex(key) });
  unlocked = await deriveAccounts(seed);
  scheduleAutoLock();
  return status();
}
async function restoreSession() {
  if (unlocked) return true;
  const [{ vw_vault }, { vw_session_key }] = await Promise.all([
    storageGet('local', ['vw_vault']), storageGet('session', ['vw_session_key'])]);
  if (!vw_vault || !vw_session_key) return false;
  try {
    const seed = await C.aesGcmDecrypt(C.hexToBytes(vw_session_key), C.hexToBytes(vw_vault.iv), C.hexToBytes(vw_vault.ct));
    unlocked = await deriveAccounts(seed);
    return true;
  } catch { return false; }
}
function lock() {
  if (unlocked) { unlocked.seed.fill(0); try { unlocked.awk.dispose(); } catch {} }
  unlocked = null;
  chrome.storage.session.remove('vw_session_key');
  for (const [id, p] of pending) { clearTimeout(p.timer); p.reject(err(4001, 'Wallet locked')); pending.delete(id); }
}
function scheduleAutoLock() {
  chrome.alarms.create('vw-autolock', { delayInMinutes: AUTO_LOCK_MS / 60000 });
}
chrome.alarms.onAlarm.addListener(a => {
  if (a.name !== 'vw-autolock') return;
  if (unlocked && Date.now() - unlocked.lastActive >= AUTO_LOCK_MS) lock();
  else if (unlocked) scheduleAutoLock();
});
function touch() { if (unlocked) unlocked.lastActive = Date.now(); }
async function status() {
  const { vw_vault, vw_permissions } = await storageGet('local', ['vw_vault', 'vw_permissions']);
  if (!unlocked) await restoreSession();
  return {
    hasWallet: !!vw_vault, locked: !unlocked,
    evmAddress: unlocked ? unlocked.evmAddress : null,
    solanaAddress: unlocked ? unlocked.solanaAddress : null,
    addresses: unlocked ? unlocked.addresses : null,
    awkVersions: AWK.versions,
    chainId: activeChainId,
    chains: Object.values(CHAINS).map(c => ({ id: c.id, name: c.name, testnet: c.testnet, symbol: c.symbol })),
    permissions: Object.entries(vw_permissions || {}).map(([origin, p]) => ({ origin, accounts: p.accounts })),
  };
}

// ---------- helpers ----------
function err(code, message) { const e = new Error(message); e.code = code; return e; }
async function rpc(chainId, method, params) {
  const chain = CHAINS[chainId];
  if (!chain) throw err(4902, 'Unknown chain');
  const res = await fetch(chain.rpc, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    credentials: 'omit',
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const j = await res.json();
  if (j.error) { const e = err(j.error.code || -32000, j.error.message || 'RPC error'); e.data = j.error.data; throw e; }
  return j.result;
}
async function solRpc(cluster, method, params) {
  const res = await fetch(SOLANA[cluster] || SOLANA.devnet, {
    method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'omit',
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const j = await res.json();
  if (j.error) throw err(j.error.code || -32000, j.error.message || 'RPC error');
  return j.result;
}
async function permissions() {
  const { vw_permissions } = await storageGet('local', ['vw_permissions']);
  return vw_permissions || {};
}
async function grant(origin, account) {
  const perms = await permissions();
  const cur = perms[origin] || { accounts: [] };
  if (!cur.accounts.map(a => a.toLowerCase()).includes(account.toLowerCase())) cur.accounts.push(account);
  perms[origin] = cur;
  await storageSet('local', { vw_permissions: perms });
}
function broadcast(event, data) {
  chrome.tabs.query({}, tabs => {
    for (const t of tabs || []) chrome.tabs.sendMessage(t.id, { kind: 'event', event, data }).catch(() => {});
  });
}

// ---------- approvals ----------
function requestApproval(info) {
  if (pending.size >= 5) return Promise.reject(err(4001, 'Too many pending approvals'));
  const id = 'ap' + (++approvalSeq) + Date.now().toString(36);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(err(4001, 'Approval timed out')); }, APPROVAL_TTL_MS);
    pending.set(id, { resolve, reject, info: { id, ...info }, timer });
    chrome.windows.create({ url: chrome.runtime.getURL('approval.html?id=' + id), type: 'popup', width: 400, height: 620 });
  });
}
async function requireUnlockedApproval(origin, title) {
  if (unlocked) return;
  await requestApproval({ kind: 'unlock', origin, title: title || 'Unlock Venomeum Wallet', lines: [{ label: 'Site', value: origin }], warnings: ['Wallet is locked. Unlock in the popup, then retry.'], blind: false });
  if (!unlocked && !(await restoreSession())) throw err(4100, 'Wallet locked');
}

// ---------- tx helpers ----------
function decodeCalldata(data) {
  const lines = [], warnings = [];
  if (!data || data === '0x') return { lines, warnings };
  const sel = data.slice(0, 10).toLowerCase();
  const word = i => data.slice(10 + i * 64, 10 + (i + 1) * 64);
  const addr = w => '0x' + w.slice(24);
  const uint = w => BigInt('0x' + (w || '0'));
  if (sel === '0xa9059cbb') lines.push({ label: 'Token transfer to', value: addr(word(0)) }, { label: 'Amount (raw)', value: uint(word(1)).toString() });
  else if (sel === '0x095ea7b3') {
    lines.push({ label: 'Approve spender', value: addr(word(0)) }, { label: 'Allowance (raw)', value: uint(word(1)).toString() });
    if (uint(word(1)) > (1n << 200n)) warnings.push('UNLIMITED allowance — spender can move all your tokens of this type.');
  } else if (sel === '0x23b872dd') lines.push({ label: 'TransferFrom', value: addr(word(0)) + ' → ' + addr(word(1)) }, { label: 'Amount (raw)', value: uint(word(2)).toString() });
  else if (sel === '0xa22cb465') { lines.push({ label: 'SetApprovalForAll', value: addr(word(0)) }); if (uint(word(1)) !== 0n) warnings.push('Grants operator control over ALL your NFTs in this collection.'); }
  else lines.push({ label: 'Contract call', value: 'selector ' + sel + ' (' + ((data.length - 2) / 2) + ' bytes)' });
  return { lines, warnings };
}
function decodeRevert(dataHex) {
  if (!dataHex || typeof dataHex !== 'string') return null;
  const d = dataHex.startsWith('0x') ? dataHex.slice(2) : dataHex;
  if (d.startsWith('08c379a0')) { // Error(string)
    try {
      const len = parseInt(d.slice(8 + 64, 8 + 128), 16);
      const bytes = C.hexToBytes(d.slice(8 + 128, 8 + 128 + len * 2));
      return new TextDecoder().decode(bytes).replace(/[^\x20-\x7e]/g, '');
    } catch { return 'reverted (undecodable reason)'; }
  }
  if (d.startsWith('4e487b71')) return 'reverted (Panic 0x' + d.slice(-2) + ')';
  return 'reverted (custom error 0x' + d.slice(0, 8) + ')';
}
async function simulate(chainId, tx) {
  try {
    await rpc(chainId, 'eth_call', [{ from: tx.from, to: tx.to, value: tx.value || '0x0', data: tx.data || '0x' }, 'latest']);
    return 'Simulation: would succeed';
  } catch (e) {
    const reason = decodeRevert(e.data) || (e.message && /revert/i.test(e.message) ? e.message.slice(0, 160) : null);
    return reason ? 'Simulation: ' + reason : 'Simulation unavailable (' + String(e.message || e).slice(0, 80) + ')';
  }
}

// ---------- dapp methods ----------
const READ_METHODS = new Set(['eth_chainId', 'net_version', 'eth_accounts', 'eth_blockNumber', 'eth_getBalance',
  'eth_call', 'eth_estimateGas', 'eth_gasPrice', 'eth_maxPriorityFeePerGas', 'eth_getTransactionCount',
  'eth_getTransactionReceipt', 'eth_getTransactionByHash', 'eth_getBlockByNumber', 'eth_getBlockByHash',
  'eth_getCode', 'eth_getStorageAt', 'eth_getLogs', 'eth_feeHistory', 'web3_clientVersion']);

async function dappRequest(origin, method, params = []) {
  touch();
  if (method === 'eth_chainId') return '0x' + activeChainId.toString(16);
  if (method === 'net_version') return String(activeChainId);
  if (method === 'web3_clientVersion') return 'VenomeumWallet/0.2.0';
  if (method === 'eth_accounts') {
    const perms = await permissions();
    return perms[origin] ? perms[origin].accounts : [];
  }
  if (method === 'eth_requestAccounts' || method === 'wallet_requestPermissions') {
    await requireUnlockedApproval(origin, 'Connect to Venomeum Wallet');
    const perms = await permissions();
    if (!perms[origin] || !perms[origin].accounts.length) {
      await requestApproval({
        kind: 'connect', origin, chainId: activeChainId, title: 'Connect account',
        lines: [{ label: 'Site', value: origin }, { label: 'Account', value: unlocked.evmAddress }, { label: 'Chain', value: CHAINS[activeChainId].name }],
        warnings: CHAINS[activeChainId].testnet ? [] : ['REAL VALUE chain — this is mainnet.'], blind: false,
      });
      await grant(origin, unlocked.evmAddress);
    }
    broadcast('accountsChanged', [unlocked.evmAddress]);
    broadcast('connect', { chainId: '0x' + activeChainId.toString(16) });
    return method === 'wallet_requestPermissions'
      ? [{ parentCapability: 'eth_accounts', caveats: [{ type: 'restrictReturnedAccounts', value: [unlocked.evmAddress] }] }]
      : [unlocked.evmAddress];
  }
  if (method === 'wallet_switchEthereumChain') {
    const target = parseInt(params[0].chainId, 16);
    const chain = CHAINS[target];
    if (!chain) throw err(4902, 'Chain not added in Venomeum Wallet v0.2');
    if (!chain.testnet) {
      await requestApproval({
        kind: 'switch', origin, chainId: target, title: 'Switch to mainnet',
        lines: [{ label: 'Site', value: origin }, { label: 'Chain', value: chain.name }],
        warnings: ['REAL VALUE — mainnet transactions spend real funds.'], blind: false,
      });
    }
    activeChainId = target;
    await storageSet('local', { vw_chain: target });
    broadcast('chainChanged', '0x' + target.toString(16));
    return null;
  }
  if (method === 'wallet_addEthereumChain') throw err(4200, 'Custom chains not supported in v0.2');
  if (method === 'solana_connect') {
    await requireUnlockedApproval(origin, 'Connect Solana account');
    await requestApproval({
      kind: 'connect', origin, title: 'Connect Solana account',
      lines: [{ label: 'Site', value: origin }, { label: 'Solana account', value: unlocked.solanaAddress }],
      warnings: [], blind: false,
    });
    return { publicKey: unlocked.solanaAddress };
  }
  if (method === 'solana_signMessage') {
    await requireUnlockedApproval(origin, 'Sign Solana message');
    const msg = Uint8Array.from(atob(params[0].message), ch => ch.charCodeAt(0));
    await requestApproval({
      kind: 'sign', origin, title: 'Sign Solana message',
      lines: [{ label: 'Site', value: origin }, { label: 'Message', value: new TextDecoder().decode(msg).slice(0, 500) }],
      warnings: [], blind: false,
    });
    const sig = await unlocked.awk.solanaSignMessage(msg);
    return { signature: btoa(String.fromCharCode(...sig)), publicKey: unlocked.solanaAddress };
  }

  const signing = ['personal_sign', 'eth_sign', 'eth_signTypedData_v4', 'eth_signTypedData', 'eth_sendTransaction', 'eth_signTransaction'];
  if (signing.includes(method)) {
    await requireUnlockedApproval(origin, 'Signature request');
    const perms = await permissions();
    const granted = (perms[origin]?.accounts || []).map(a => a.toLowerCase());
    if (!granted.includes(unlocked.evmAddress.toLowerCase())) throw err(4100, 'Account not connected to this site');
  }

  if (method === 'personal_sign' || method === 'eth_sign') {
    // eth_sign is downgraded to EIP-191 over the shown bytes (never blind raw-hash signing).
    const [a, b] = params;
    const msgHex = method === 'personal_sign' ? a : b;
    const bytes = typeof msgHex === 'string' && msgHex.startsWith('0x') ? C.hexToBytes(msgHex) : new TextEncoder().encode(String(msgHex));
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const printable = /^[\x20-\x7e\n\r\t]*$/.test(text);
    await requestApproval({
      kind: 'sign', origin, chainId: activeChainId, title: method === 'eth_sign' ? 'Sign message (eth_sign shown as text)' : 'Sign message',
      lines: [{ label: 'Site', value: origin }, { label: 'Account', value: unlocked.evmAddress },
              { label: 'Message', value: printable ? text.slice(0, 1000) : '0x' + C.bytesToHex(bytes).slice(0, 512) }],
      warnings: method === 'eth_sign' ? ['eth_sign requested: signing the shown bytes with EIP-191 prefix, not a raw hash.'] : [],
      blind: !printable,
    });
    return unlocked.awk.evmSignMessage(activeChainId, bytes);
  }
  if (method === 'eth_signTypedData_v4' || method === 'eth_signTypedData') {
    const td = typeof params[1] === 'string' ? JSON.parse(params[1]) : params[1];
    const warnings = [];
    if (td.domain && td.domain.chainId && Number(td.domain.chainId) !== activeChainId)
      warnings.push('Domain chainId ' + td.domain.chainId + ' differs from active chain ' + activeChainId + '.');
    if (['Permit', 'PermitSingle', 'PermitBatch', 'Order', 'Delegate'].includes(td.primaryType))
      warnings.push(td.primaryType + ' signature can authorize token spending without a transaction. Read carefully.');
    await requestApproval({
      kind: 'sign', origin, chainId: activeChainId, title: 'Sign typed data (' + td.primaryType + ')',
      lines: [{ label: 'Site', value: origin }, { label: 'Domain', value: JSON.stringify(td.domain).slice(0, 300) },
              { label: 'Message', value: JSON.stringify(td.message).slice(0, 1000) }],
      warnings, blind: false,
    });
    // AWK EIP-712 signing; cross-chain domain only after the warning above
    // was shown and approved.
    const crossChain = !!(td.domain && td.domain.chainId && Number(td.domain.chainId) !== activeChainId);
    return unlocked.awk.evmSignTypedData(activeChainId, td, { allowCrossChain: crossChain });
  }
  if (method === 'eth_sendTransaction' || method === 'eth_signTransaction') {
    const tx = params[0];
    if (tx.from && tx.from.toLowerCase() !== unlocked.evmAddress.toLowerCase()) throw err(4001, 'From address is not the connected account');
    const chain = CHAINS[activeChainId];
    const [nonceHex, gasPriceHex] = await Promise.all([
      rpc(activeChainId, 'eth_getTransactionCount', [unlocked.evmAddress, 'pending']),
      rpc(activeChainId, 'eth_gasPrice', []).catch(() => '0x0'),
    ]);
    let gasLimit = tx.gas ? BigInt(tx.gas) : null;
    if (!gasLimit) {
      try { gasLimit = BigInt(await rpc(activeChainId, 'eth_estimateGas', [{ from: unlocked.evmAddress, to: tx.to, value: tx.value || '0x0', data: tx.data || '0x' }])); }
      catch { gasLimit = 300000n; }
    }
    const value = tx.value ? BigInt(tx.value) : 0n;
    const decoded = decodeCalldata(tx.data);
    const sim = await simulate(activeChainId, { from: unlocked.evmAddress, to: tx.to, value: tx.value, data: tx.data });
    const warnings = [...decoded.warnings];
    if (!chain.testnet) warnings.push('REAL VALUE — mainnet transaction.');
    if (/reverted/.test(sim)) warnings.push(sim);
    await requestApproval({
      kind: 'tx', origin, chainId: activeChainId, title: 'Send transaction',
      lines: [
        { label: 'Site', value: origin }, { label: 'Chain', value: chain.name },
        { label: 'From', value: unlocked.evmAddress }, { label: 'To', value: tx.to || '(contract creation)' },
        { label: 'Value', value: (Number(value) / 1e18) + ' ' + chain.symbol },
        { label: 'Gas limit', value: gasLimit.toString() }, { label: 'Simulation', value: sim },
        ...decoded.lines,
      ],
      warnings, blind: false,
    });
    // AWK sign/send with every field pinned to what the approval showed.
    // AWK re-simulates before broadcast and refuses reverts/chain mismatch.
    const awkTx = {
      chainId: activeChainId, nonce: Number(BigInt(nonceHex)),
      maxPriorityFeePerGas: tx.maxPriorityFeePerGas ? BigInt(tx.maxPriorityFeePerGas) : BigInt(gasPriceHex),
      maxFeePerGas: tx.maxFeePerGas ? BigInt(tx.maxFeePerGas) : BigInt(gasPriceHex),
      gasLimit, value, data: tx.data || '0x', type: 2,
    };
    if (tx.to) awkTx.to = tx.to;
    if (method === 'eth_signTransaction') return unlocked.awk.evmSignTransaction(activeChainId, awkTx);
    return unlocked.awk.evmSendTransaction(activeChainId, awkTx);
  }
  if (READ_METHODS.has(method)) return rpc(activeChainId, method, params);
  throw err(4200, 'Method not supported: ' + method);
}

// ---------- internal (popup/approval) ----------
async function balances() {
  if (!unlocked) await restoreSession();
  if (!unlocked) throw err(4100, 'Locked');
  const chain = CHAINS[activeChainId];
  const balHex = await rpc(activeChainId, 'eth_getBalance', [unlocked.evmAddress, 'latest']);
  let vmh = null, vmhName = null;
  try {
    const data = '0x70a08231' + unlocked.evmAddress.slice(2).toLowerCase().padStart(64, '0');
    const r = await rpc(5042002, 'eth_call', [{ to: VMH_ARC, data }, 'latest']);
    vmh = (Number(BigInt(r)) / 1e18).toLocaleString('en-US', { maximumFractionDigits: 2 });
  } catch {}
  try {
    const sel = '0x' + C.bytesToHex(C.keccak256(new TextEncoder().encode('primaryNameOf(address)'))).slice(0, 8);
    const data = sel + unlocked.evmAddress.slice(2).toLowerCase().padStart(64, '0');
    const r = await rpc(5042002, 'eth_call', [{ to: NAMES_ARC, data }, 'latest']);
    const hex = r.slice(2);
    const len = parseInt(hex.slice(64, 128), 16);
    if (len > 0) vmhName = new TextDecoder().decode(C.hexToBytes(hex.slice(128, 128 + len * 2)));
  } catch {}
  let sol = null;
  try { const r = await solRpc('devnet', 'getBalance', [unlocked.solanaAddress]); sol = (r.value / 1e9) + ' SOL (devnet)'; } catch {}
  return { native: (Number(BigInt(balHex)) / 1e18).toString(), symbol: chain.symbol, chainName: chain.name, vmh, vmhName, solana: sol };
}

async function internalRequest(method, params = {}) {
  touch();
  switch (method) {
    case 'get_status': return status();
    case 'import_wallet': return importWallet(params.mnemonic, params.password);
    case 'unlock': return unlock(params.password);
    case 'lock': lock(); return status();
    case 'forget': lock(); await chrome.storage.local.remove(['vw_vault', 'vw_permissions']); return status();
    case 'switch_chain': {
      const chain = CHAINS[params.chainId];
      if (!chain) throw err(4902, 'Unknown chain');
      activeChainId = params.chainId;
      await storageSet('local', { vw_chain: activeChainId });
      broadcast('chainChanged', '0x' + activeChainId.toString(16));
      return status();
    }
    case 'get_balances': return balances();
    case 'revoke_permission': {
      const perms = await permissions();
      delete perms[params.origin];
      await storageSet('local', { vw_permissions: perms });
      return status();
    }
    case 'get_approval': {
      const p = pending.get(params.id);
      if (!p) throw err(4001, 'Approval expired');
      return p.info;
    }
    case 'resolve_approval': {
      const p = pending.get(params.id);
      if (!p) throw err(4001, 'Approval expired');
      pending.delete(params.id);
      clearTimeout(p.timer);
      if (params.approved) p.resolve(true); else p.reject(err(4001, 'User rejected the request'));
      return { ok: true };
    }
    default: throw err(4200, 'Unknown internal method');
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg.kind === 'internal') {
        if (sender.id !== chrome.runtime.id || !sender.url?.startsWith('chrome-extension://'))
          throw err(4100, 'Internal method from untrusted sender');
        sendResponse({ result: await internalRequest(msg.method, msg.params) });
      } else if (msg.kind === 'dapp') {
        const url = sender.origin || sender.url || '';
        let origin;
        try { origin = new URL(url).origin; } catch { throw err(4100, 'Bad sender'); }
        if (!/^https?:$/.test(new URL(url).protocol)) throw err(4100, 'Unsupported scheme');
        sendResponse({ result: await dappRequest(origin, msg.method, msg.params) });
      } else throw err(4200, 'Bad message kind');
    } catch (e) {
      sendResponse({ error: { code: e.code || -32603, message: e.message || String(e) } });
    }
  })();
  return true;
});
