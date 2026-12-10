'use strict';

const $ = (id) => document.getElementById(id);
const approvalId = new URLSearchParams(window.location.search).get('id');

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

function setError(err) {
  $('error').textContent = err ? String(err.message || err) : '';
}

async function resolve(approved) {
  $('approve-btn').disabled = true;
  $('reject-btn').disabled = true;
  try {
    await call('resolve_approval', { id: approvalId, approved });
    window.close();
  } catch (err) {
    setError(err);
    $('approve-btn').disabled = false;
    $('reject-btn').disabled = false;
  }
}

async function load() {
  if (!approvalId) throw new Error('Missing approval id.');
  const req = await call('get_approval', { id: approvalId });
  if (!req) throw new Error('This request no longer exists (it may have expired).');

  $('title').textContent = req.title || 'Approval request';
  $('origin').textContent = req.origin || '—';
  $('chain').textContent = req.chainId != null ? String(req.chainId) : '—';
  $('blind').classList.toggle('hidden', !req.blind);

  const warnings = $('warnings');
  warnings.textContent = '';
  for (const warning of req.warnings || []) {
    const box = document.createElement('div');
    box.className = 'warn';
    box.textContent = String(warning);
    warnings.appendChild(box);
  }
  if (req.blind) {
    const box = document.createElement('div');
    box.className = 'warn';
    box.textContent = 'This request could not be decoded. You cannot verify what you are ' +
      'signing — it could move funds or grant approvals. Reject unless you fully trust this site.';
    warnings.appendChild(box);
  }

  const lines = $('lines');
  lines.textContent = '';
  for (const line of req.lines || []) {
    const row = document.createElement('div');
    row.className = 'kv';
    const k = document.createElement('span');
    k.className = 'k';
    k.textContent = String(line.label == null ? '' : line.label);
    const v = document.createElement('span');
    v.className = 'v';
    v.textContent = String(line.value == null ? '' : line.value);
    row.append(k, v);
    lines.appendChild(row);
  }
  if (!lines.children.length) $('details-card').classList.add('hidden');

  $('approve-btn').disabled = false;
  $('reject-btn').disabled = false;
}

$('approve-btn').addEventListener('click', () => resolve(true));
$('reject-btn').addEventListener('click', () => resolve(false));

load().catch((err) => {
  $('title').textContent = 'Request unavailable';
  setError(err);
});
