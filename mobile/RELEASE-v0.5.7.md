# Venomeum Wallet v0.5.7 — unlock fix

**Root cause:** v0.5.6 moved the wallet UI to the https://appassets.androidplatform.net origin, but the Content-Security-Policy still allowed scripts only from `file:`. Every external script (crypto.js, chains, faucet center, UX) was blocked, so unlock failed with "Cannot read properties of undefined" on both fingerprint and password. Your vault was never touched.

**Fix:** CSP now allows same-origin (`'self'`) scripts/styles/images/fonts. Plus null guards (custom chains/tokens, contacts, favorites/history, biometric status, faucet module fallback), synchronous screenshot-flag sync per screen (screenshots allowed except seed/PIN screens), and friendly error messages instead of raw JS errors.

No seed re-import, no data loss — install over v0.5.6 and unlock as usual.

Credits: muse.ai main builder, gemini.google.com UI/UX, grok.com UI/UX, claude.ai auditor.
