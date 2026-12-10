(() => {
  'use strict';
  if (window.venomeumWallet) return;

  let seq = 0;
  const pending = new Map();
  const listeners = new Map();

  function emit(event, data) {
    const set = listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(data); } catch (_) { /* listener errors are the dapp's */ }
    }
  }

  function bridge(method, params) {
    return new Promise((resolve, reject) => {
      const id = 'vmh-' + (++seq) + '-' + Math.random().toString(36).slice(2, 10);
      pending.set(id, { resolve, reject });
      window.postMessage({ type: 'VENOMEUM_REQUEST', id, method, params }, window.location.origin);
    });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || typeof event.data !== 'object') return;
    const msg = event.data;
    if (msg.type === 'VENOMEUM_RESPONSE') {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.error) {
        const err = new Error(msg.error.message || 'Venomeum Wallet request failed');
        err.code = typeof msg.error.code === 'number' ? msg.error.code : -32603;
        if (msg.error.data !== undefined) err.data = msg.error.data;
        entry.reject(err);
      } else {
        entry.resolve(msg.result);
      }
    } else if (msg.type === 'VENOMEUM_EVENT' && typeof msg.event === 'string') {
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
    }
  });

  const provider = {
    isVenomeumWallet: true,
    isMetaMask: false,
    chainId: null,
    selectedAddress: null,
    request(args) {
      if (!args || typeof args.method !== 'string') {
        const err = new Error('request requires { method, params }');
        err.code = -32602;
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
    // Legacy aliases some dapps still probe for.
    addListener(event, fn) { return provider.on(event, fn); },
    isConnected() { return provider.chainId !== null; }
  };

  function bytesToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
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
      return {
        signature: res && res.signature ? base64ToBytes(res.signature) : new Uint8Array(0),
        publicKey: solana.publicKey
      };
    }
  };

  function expose(name, value) {
    try {
      Object.defineProperty(window, name, { value, writable: true, configurable: true });
    } catch (_) {
      try { window[name] = value; } catch (_) { /* page froze the slot */ }
    }
  }
  expose('venomeumWallet', provider);
  expose('ethereum', provider);
  expose('venomeumSolana', solana);

  // EIP-6963 multi-wallet discovery.
  const icon = 'data:image/svg+xml;base64,' + btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
    '<rect width="64" height="64" fill="#000"/>' +
    '<circle cx="32" cy="32" r="18" fill="none" stroke="#fff" stroke-width="5"/>' +
    '<circle cx="32" cy="32" r="5" fill="#fff"/></svg>'
  );
  const info = Object.freeze({
    uuid: (crypto.randomUUID ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0;
          return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
        })),
    name: 'Venomeum Wallet',
    icon,
    rdns: 'io.venomeum.wallet'
  });
  function announce() {
    window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
      detail: Object.freeze({ info, provider })
    }));
  }
  window.addEventListener('eip6963:requestProvider', announce);
  announce();
})();
