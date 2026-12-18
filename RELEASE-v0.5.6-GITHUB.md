# Venomeum Wallet v0.5.6 — launch crash fix 🛡️

✌️ Venomeum Wallet | Airdrop · Testnet · Zero cost · Free only. DYOR, don't trust — verify.

**v0.5.4 and v0.5.5 could crash on launch before any UI** (clearing
cache could not help): the vendored WebViewAssetLoader subset jar was
missing three classes it references (`androidx.core.util.Pair`,
`androidx.webkit.internal.MimeUtil`, `ApiHelperForN`), so Android
threw `NoClassDefFoundError` in `onCreate`.

Fix: the wallet assets are now served by a small in-app asset server
on the **same** `https://appassets.androidplatform.net` origin — no
vendored jar, file/content access stays OFF, and your vault,
settings and migration state carry over untouched. **No seed
re-import, no data loss.** Install v0.5.6 over v0.5.5/v0.5.4/v0.5.3.

Verified: dex contains zero missing non-platform class references,
tests v056 30/30, same signer
`edfd30851c83e4e9a103c60625bb0925cf47105ec63a5b438ce41ac8f342820b`,
versionCode 38.

Credits: muse.ai main builder · gemini.google.com + grok.com UI/UX · claude.ai auditor.
