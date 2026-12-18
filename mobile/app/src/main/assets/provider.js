// Venomeum Wallet v0.4.9 in-app dapp provider (EIP-1193 + EIP-6963 +
// Polkadot.js-style injectedWeb3 for Substrate dapps, e.g. Flop faucet).
// Injected by MainActivity into the dapp WebView only. Requests cross the
// VenomeumDapp JS bridge to native, which forwards them to the wallet page
// for approval. This script never sees keys or the seed.
(() => {
  'use strict';
  if (window.venomeumWallet) return;
  let seq = 0;
  const pending = new Map();
  const listeners = new Map();
  function emit(event, data) {
    const set = listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) { try { fn(data); } catch (_) {} }
  }
  function bridge(method, params) {
    return new Promise((resolve, reject) => {
      const id = 'vmh-' + (++seq) + '-' + Math.random().toString(36).slice(2, 10);
      pending.set(id, { resolve, reject });
      try {
        window.VenomeumDapp.postMessage(JSON.stringify({ id, method, params: params || [] }));
      } catch (e) {
        pending.delete(id);
        const err = new Error('Venomeum bridge unavailable'); err.code = 4900;
        reject(err);
      }
    });
  }
  // Native -> page callbacks (called via evaluateJavascript).
  window.__vwResolve = (id, payloadJson) => {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    let msg;
    try { msg = JSON.parse(payloadJson); } catch (_) { msg = { error: { code: -32603, message: 'Bad wallet response' } }; }
    if (msg.error) {
      const err = new Error(msg.error.message || 'Venomeum Wallet request failed');
      err.code = typeof msg.error.code === 'number' ? msg.error.code : -32603;
      if (msg.error.data !== undefined) err.data = msg.error.data;
      entry.reject(err);
    } else entry.resolve(msg.result);
  };
  window.__vwEvent = (payloadJson) => {
    let msg;
    try { msg = JSON.parse(payloadJson); } catch (_) { return; }
    if (msg.event === 'accountsChanged') {
      provider.selectedAddress = Array.isArray(msg.data) && msg.data.length ? msg.data[0] : null;
    } else if (msg.event === 'chainChanged') {
      provider.chainId = msg.data;
    } else if (msg.event === 'connect') {
      provider.chainId = msg.data && msg.data.chainId ? msg.data.chainId : provider.chainId;
    } else if (msg.event === 'disconnect') {
      provider.selectedAddress = null;
    }
    emit(msg.event, msg.data);
  };
  const provider = {
    isVenomeumWallet: true,
    isMetaMask: false,
    chainId: null,
    selectedAddress: null,
    request(args) {
      if (!args || typeof args.method !== 'string') {
        const err = new Error('request requires { method, params }'); err.code = -32602;
        return Promise.reject(err);
      }
      return bridge(args.method, args.params);
    },
    on(event, fn) {
      if (typeof fn !== 'function') return provider;
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return provider;
    },
    removeListener(event, fn) {
      const set = listeners.get(event);
      if (set) set.delete(fn);
      return provider;
    },
    addListener(event, fn) { return provider.on(event, fn); },
    isConnected() { return provider.chainId !== null; }
  };
  function bytesToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
  }
  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const solana = {
    isVenomeumWallet: true,
    publicKey: null,
    async connect() {
      const res = await bridge('solana_connect', []);
      solana.publicKey = res && res.publicKey ? res.publicKey : null;
      return { publicKey: solana.publicKey };
    },
    async signMessage(message) {
      const bytes = message instanceof Uint8Array ? message : new Uint8Array(message || []);
      const res = await bridge('solana_signMessage', [{ message: bytesToBase64(bytes) }]);
      return { signature: res && res.signature ? base64ToBytes(res.signature) : new Uint8Array(0), publicKey: solana.publicKey };
    }
  };
  function expose(name, value) {
    try { Object.defineProperty(window, name, { value, writable: true, configurable: true }); }
    catch (_) { try { window[name] = value; } catch (_) {} }
  }
  // Substrate: window.injectedWeb3['venomeum-wallet'] (Polkadot.js
  // extension interface). enable() asks the wallet page for approval;
  // accounts/signing cross the same bridge — keys never enter this page.
  const substrate = {
    version: '0.5.7',
    enable(origin) {
      return bridge('substrate_enable', [{ origin: origin || location.origin }])
        .then((res) => {
          const accounts = (res && res.accounts) || [];
          return {
            accounts: {
              get: () => bridge('substrate_accounts', []).then((a) => (a && a.length ? a : accounts)),
              subscribe: (cb) => {
                try { cb(accounts); } catch (_) {}
                return () => {};
              },
            },
            signer: {
              signRaw: (payload) => bridge('substrate_signRaw', [payload || {}]),
              signPayload: (payload) => bridge('substrate_signPayload', [payload || {}]),
            },
            metadata: {
              get: () => Promise.resolve([]),
              provide: () => Promise.resolve(false),
            },
            provider: null,
          };
        });
    },
  };
  const injectedWeb3 = (window.injectedWeb3 && typeof window.injectedWeb3 === 'object')
    ? window.injectedWeb3 : {};
  injectedWeb3['venomeum-wallet'] = substrate;
  expose('injectedWeb3', injectedWeb3);
  expose('venomeumWallet', provider);
  expose('ethereum', provider);
  expose('venomeumSolana', solana);
  const icon = 'data:image/svg+xml;base64,' + btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
    '<rect width="64" height="64" fill="#000"/>' +
    '<circle cx="32" cy="32" r="18" fill="none" stroke="#fff" stroke-width="5"/>' +
    '<circle cx="32" cy="32" r="5" fill="#fff"/></svg>');
  const info = Object.freeze({
    uuid: (crypto.randomUUID ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0;
          return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
        })),
    name: 'Venomeum Wallet', icon, rdns: 'io.venomeum.wallet'
  });
  function announce() {
    window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
      detail: Object.freeze({ info, provider })
    }));
  }
  window.addEventListener('eip6963:requestProvider', announce);
  announce();
})();
