# Venomeum Wallet v0.5.5 — F-Droid readiness 📦

✌️ Venomeum Wallet | Airdrop · Testnet · Zero cost · Free only. DYOR, don't trust — verify.

No wallet feature changes. This release prepares an honest F-Droid
submission (acceptance is the reviewers' decision, none promised):

- Store metadata refreshed: short description fixed, full description
  current (648 EVM chains + 9 Substrate networks, DRIP Queue, credits
  muse.ai / gemini.google.com / grok.com / claude.ai, AI assistance
  disclosed), changelog for versionCode 37.
- New `mobile/scripts/build-fdroid.sh`: buildserver build using the
  provided JDK/Android SDK, regenerates nothing itself (recipe prebuild
  rebuilds JS bundles from source), unsigned APK output, no keystore.
  Tested locally: unsigned APK v0.5.5 code 37 builds clean.
- Version discoverable by F-Droid auto-update via package.json +
  build script version-code (recipe UpdateCheckData).
- Anti-feature NonFreeNet declared in the draft recipe (public RPCs /
  explorers / faucet sites / user-opened dApps). No account, ads or
  trackers. F-Droid build would be F-Droid-signed; GitHub build is
  developer-signed — pick one source.

Credits: muse.ai main builder · gemini.google.com + grok.com UI/UX · claude.ai auditor.
