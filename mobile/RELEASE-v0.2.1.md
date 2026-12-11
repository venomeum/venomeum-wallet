# Venomeum Wallet APK v0.2.1 / Extension v0.2.3 — 2026-12-11 GMT+7

Gemini-design UI redesign (user screenshots), functionality preserved.

## Design
- Black background, rounded dark cards (#111, subtle borders), white text,
  green "● Connected / Wallet imported" pill, halftone snake logo in
  rounded square top-left, gear top-right.
- VENOMEUM header, "✌ - $VMH · Wallet vX · Testnet-first", prominent
  TESTNET | MAINNET pill toggle (default Testnet, REAL VALUE confirm).
- Profile card: avatar, .vmh name / (no name), @handle, big VMH balance
  + $0.00, truncated EVM/SOL with copy, Send/Receive/Sign/Activity
  action row. Receive = QR (qrcode-generator MIT) + address copy.
  Activity = local on-device history (sends + signatures).
- Assets & Balances: Tokens | Testnets/Mainnets tabs, token rows with
  icon circles, Refresh balances, searchable 638-chain picker.
- Send (EVM) collapsible: chain dropdown, To + Paste, Amount + MAX,
  Simulate + Review & Send (white) side by side, .vmh name resolution.
- Sign Message collapsible: input, Sign, truncated signature + Copy.
- Lock Wallet full-width outline + auto-lock note (5/15/30/never,
  background lock unchanged).
- Bottom nav Wallet | Activity | Browser | Settings. Settings: mode,
  auto-lock, custom networks, custom tokens, change password, forget,
  version, GitHub/site links.
- Browser tab: mobile opens dapp URL in sandboxed iframe or external
  browser — NO injected provider in-app yet (honest label in UI);
  extension Browser page opens dapp tab (injected provider there) and
  lists connected sites.

## Fixes / additions
- Mobile token renderer was missing in v0.2.0 (renderTokens undefined):
  implemented — TrustWallet/testnet token list, search, balanceOf load,
  custom token add (auto-read symbol/decimals/name) + delete.
- Extension popup gained Send/Sign (new internal sign_message,
  simulate_send, send_native via AWK, simulation + confirm first),
  Activity history, Receive QR, change password, auto-lock setting.
- No seed export anywhere. Vault/AWK/638 chains/mode/custom
  networks+tokens/TrustWallet tokens/approvals/simulation/blind banner
  unchanged.

## Verification
- npm test: 129 assertions green (66 crypto + 11 shell + 19 AWK +
  33 chains/tokens/UI). Mobile tests: 6 assertions.
- Extension live proof (profile-venomeum-wallet, burner, no txs):
  Gemini UI rendered, venom.vmh, VMH 998,596,751.67, TESTNET toggle,
  Receive QR, UI personal_sign, simulate_send would-succeed on Arc,
  Activity recorded signature, Settings page.
- Mobile UI proof (headless Chromium, public test mnemonic): import,
  profile/actions/tokens rendered, QR, personal_sign vector, Activity.
- APK: versionCode 3, v0.2.1, same signing key, apksigner v2+v3.
  Not device-tested — first sideload is proof; verify addresses.
