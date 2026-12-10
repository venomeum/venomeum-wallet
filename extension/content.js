(() => {
  'use strict';

  function reply(id, payload) {
    window.postMessage(
      Object.assign({ type: 'VENOMEUM_RESPONSE', id }, payload),
      window.location.origin
    );
  }

  // Page -> background. Origin is deliberately not sent: the background
  // derives it from the message sender, which the page cannot spoof.
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object' || msg.type !== 'VENOMEUM_REQUEST') return;
    if (typeof msg.id !== 'string' || typeof msg.method !== 'string') return;

    try {
      chrome.runtime.sendMessage(
        { kind: 'dapp', method: msg.method, params: msg.params },
        (response) => {
          if (chrome.runtime.lastError) {
            reply(msg.id, {
              error: { code: -32603, message: chrome.runtime.lastError.message || 'Wallet unavailable' }
            });
            return;
          }
          if (response && typeof response === 'object' && ('result' in response || 'error' in response)) {
            reply(msg.id, response.error ? { error: response.error } : { result: response.result });
          } else {
            reply(msg.id, { result: response === undefined ? null : response });
          }
        }
      );
    } catch (err) {
      reply(msg.id, { error: { code: -32603, message: String(err && err.message || err) } });
    }
  });

  // Background -> page events (accountsChanged, chainChanged, ...).
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.kind !== 'event' || typeof msg.event !== 'string') return;
    window.postMessage(
      { type: 'VENOMEUM_EVENT', event: msg.event, data: msg.data },
      window.location.origin
    );
  });
})();
