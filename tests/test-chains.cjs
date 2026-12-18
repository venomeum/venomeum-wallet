// Chain registry + custom-network validation + mode checks.
const fs = require('fs'), path = require('path'), assert = require('assert');
let n = 0; const ok = (c, m) => { assert(c, m); console.log('ok', ++n, '-', m); };
require('../extension/chains.js');
const chains = globalThis.VenomeumChains, stats = globalThis.VenomeumChainStats;
ok(stats.sourceTotal === 653, 'source 653 chains');
ok(stats.total === 639 && stats.duplicateIdsSkipped === 15, '639 unique (638 + LitVM manual), 15 duplicate ids skipped');
ok(stats.withRpc === 454, '454 with public RPC');
ok(stats.testnets === 230 && stats.testnetsWithRpc === 159, '230 testnets, 159 with RPC');
ok(stats.noChainIdInSource === 70, '70 view-only (no chainId in source)');
const byId = Object.fromEntries(chains.filter(c => c[0] != null).map(c => [c[0], c]));
ok(byId[46630][4][0] === 'https://rpc.testnet.chain.robinhood.com' && byId[46630][4].length >= 2, 'Robinhood proven RPC + fallback');
ok(byId[5042002][4][0] === 'https://arc-testnet.drpc.org', 'Arc proven RPC pinned');
ok(byId[560048] && byId[560048][3] === 1, 'Hoodi testnet present');
ok(byId[4441] && byId[4441][1] === 'LitVM LiteForge' && byId[4441][2] === 'zkLTC' && byId[4441][3] === 1 &&
   byId[4441][4][0] === 'https://rpc.testnet.liteforge.zeeve.net/' &&
   byId[4441][5] === 'https://explorer.testnet.liteforge.zeeve.net', 'LitVM LiteForge 4441 registry entry');
ok(chains.every(c => c[4].every(u => u.startsWith('https://') && !u.includes('${'))), 'https RPCs only, no templates');
ok(chains[0][3] === 1, 'testnets first');
const mobileChains = fs.readFileSync(path.join(__dirname, '../mobile/app/src/main/assets/chains.js'), 'utf8');
ok(mobileChains === fs.readFileSync(path.join(__dirname, '../extension/chains.js'), 'utf8'), 'mobile registry identical');
// validateCustomChain extracted from background.js
const bg = fs.readFileSync(path.join(__dirname, '../extension/background.js'), 'utf8');
const fnText = bg.slice(bg.indexOf('function validateCustomChain'), bg.indexOf('async function checkChainRpc'));
const err = (code, message) => { const e = new Error(message); e.code = code; return e; };
const validateCustomChain = eval('(' + fnText.replace('function validateCustomChain', 'function') + ')');
const good = validateCustomChain({ name: 'My Test', chainId: 999001, rpc: 'https://rpc.example.com', symbol: 'TST', explorer: 'https://scan.example.com/', testnet: true });
ok(good.id === 999001 && good.custom && good.testnet && good.explorer === 'https://scan.example.com', 'custom chain validates');
for (const [input, label] of [
  [{ name: 'X', chainId: 0, rpc: 'https://a.b' }, 'chainId 0 rejected'],
  [{ name: 'X', chainId: 1.5, rpc: 'https://a.b' }, 'fractional chainId rejected'],
  [{ name: 'X', chainId: 5, rpc: 'http://a.b' }, 'http RPC rejected'],
  [{ name: '', chainId: 5, rpc: 'https://a.b' }, 'empty name rejected'],
  [{ name: 'X', chainId: 5, rpc: 'https://a.b', explorer: 'http://a.b' }, 'http explorer rejected'],
]) {
  let threw = false; try { validateCustomChain(input); } catch { threw = true; }
  ok(threw, label);
}
ok(bg.includes("wallet_addEthereumChain") && bg.includes('saveCustomChain(chain, { allowWarning: true })'), 'dapp add-chain approval + save');
ok(bg.includes("mode = chain.testnet ? 'testnet' : 'mainnet'"), 'dapp switch outside mode prompts + switches mode');
ok(bg.includes('vw_custom_chains') && bg.includes('vw_mode'), 'custom + mode persisted');
const popup = fs.readFileSync(path.join(__dirname, '../extension/popup.js'), 'utf8');
ok(popup.includes('chrome.permissions.request'), 'runtime RPC host permission request');
ok(popup.includes('REAL VALUE'), 'popup mainnet warning');
const mobile = fs.readFileSync(path.join(__dirname, '../mobile/app/src/main/assets/index.html'), 'utf8');
ok(mobile.includes('vw_custom_chains') && mobile.includes('vw_mode') && mobile.includes('REAL VALUE'), 'mobile custom + mode + warning');
ok(mobile.includes('VenomeumAWK'), 'mobile AWK addresses');
require('../extension/tokens.js');
const toks = globalThis.VenomeumTokens, tt = globalThis.VenomeumTestnetTokens;
ok(Object.values(toks).reduce((a, b) => a + b.length, 0) === 304, '304 curated TrustWallet tokens');
ok(toks['1'].length === 100 && toks['8453'].length === 8 && toks['solana'].length === 55, 'ETH/Base/Solana tokenlists');
ok(tt['5042002'][0][1] === 'VMH' && tt['5042002'][0][4] === 'halftone', 'VMH testnet token + halftone icon');
ok(fs.readFileSync(path.join(__dirname, '../NOTICE'), 'utf8').includes('TrustWallet'), 'NOTICE records TrustWallet MIT');
ok(bg.includes('get_token_balances') && bg.includes('read_token'), 'token balance/read methods');
ok(mobile.includes('<h2>Assets</h2>') && mobile.includes('recentActivityList') && mobile.includes('bottomnav') && mobile.includes('page-activity') && mobile.includes('page-browser') && mobile.includes('page-settings'), 'mobile Gemini UI: assets tabs + bottom nav pages');
ok(mobile.includes('function renderTokens') && mobile.includes('vw_activity') && mobile.includes('qrcode('), 'mobile tokens renderer + activity history + receive QR');
const popupHtml = fs.readFileSync(path.join(__dirname, '../extension/popup.html'), 'utf8');
ok(popupHtml.includes('Assets &amp; Balances') && popupHtml.includes('bottom-nav') && popupHtml.includes('act-receive'), 'extension Gemini UI: profile/actions/bottom nav');
ok(bg.includes("'sign_message'") && bg.includes("'send_native'") && bg.includes("'change_password'"), 'popup send/sign/change-password internal methods');
// v0.2.2 mobile: injected provider + approval + onchain activity + .vmh register + autolock
const provider = fs.readFileSync(path.join(__dirname, '../mobile/app/src/main/assets/provider.js'), 'utf8');
ok(provider.includes('eip6963:announceProvider') && provider.includes('isVenomeumWallet') &&
   provider.includes('VenomeumDapp.postMessage'), 'mobile provider EIP-1193/6963 via native bridge');
ok(!/mnemonic|privateKey|seed/i.test(provider.replace(/never sees keys or the seed/, '')), 'provider has no key/seed access');
ok(mobile.includes('__vwDappRequest') && mobile.includes('approvalSheet') && mobile.includes('BLIND SIGN') &&
   mobile.includes('apOrigin'), 'mobile approval sheet with origin + blind banner');
ok(mobile.includes('eth_requestAccounts') && mobile.includes('wallet_switchEthereumChain') &&
   mobile.includes('wallet_addEthereumChain') && mobile.includes('eth_sendTransaction') &&
   mobile.includes('personal_sign'), 'mobile dapp methods');
ok(mobile.includes('ERR_BLOCKED') || mobile.includes('__vwDappLoadError'), 'mobile blocked-site handling');
ok(mobile.includes('explorer.testnet.liteforge.zeeve.net') && mobile.includes('fetchOnchainActivity') &&
   mobile.includes("'receive'"), 'on-chain activity Arc/Robinhood/LitVM incl incoming');
ok(mobile.includes('vmhRegisterBtn') && mobile.includes("register(string)") && mobile.includes('isAvailable(string)'),
   '.vmh register flow');
ok(mobile.includes('AUTOLOCK_OPTIONS=[5,15,30,60,240,0]') && mobile.includes('lockFooter') &&
   mobile.includes('vw_autolock_v22'), 'mobile autolock 5/15/30/60/240/Never default 30 + lock footer');
const mainJava = fs.readFileSync(path.join(__dirname, '../mobile/app/src/main/java/io/venomeum/wallet/MainActivity.java'), 'utf8');
ok(mainJava.includes('VenomeumDapp') && mainJava.includes('injectProvider') &&
   mainJava.includes('ERR_BLOCKED_BY_RESPONSE') && mainJava.includes('tabOrigin(t)'),
   'native dapp WebView + provider injection + native origin');
ok(bg.includes('[0, 5, 15, 30, 60, 240]') && bg.includes('vw_autolock_v22'), 'extension autolock options + migration');
ok(mobile.includes("Airdrop · Testnet · Zero cost · Free only. DYOR, don't trust — verify.") &&
   popupHtml.includes("Zero cost · Free only"), 'motto in mobile + extension UI');
ok(mobile.includes("if(raw===null)return 30"), 'autolock unset defaults 30 (not Never)');

// v0.2.3 mobile: browser tabs max 8, per-tab history/origin, restore
ok(mainJava.includes('MAX_TABS = 8') && mainJava.includes('createTab') &&
   mainJava.includes('switchTab') && mainJava.includes('closeTab') &&
   mainJava.includes('restoreTabs') && mainJava.includes('persistTabs'),
   'native browser tabs: new/switch/close + restore, max 8');
ok(mainJava.includes('dappRespondTab') && mainJava.includes('tabOrigin') &&
   mainJava.includes('new DappBridge(t.id)'),
   'per-tab provider bridge: native origin, response to requesting tab only');
ok(mainJava.includes('Maximum ') && mainJava.includes('Close a tab first'),
   '9th tab blocked with friendly message (native)');
ok(mobile.includes('MAX_BROWSER_TABS=8') && mobile.includes('id="tabList"') &&
   mobile.includes('id="tabNew"') && mobile.includes('id="tabCount"') &&
   mobile.includes('__vwTabsChanged') && mobile.includes('__vwTabLimit') &&
   mobile.includes('dappRespondTab(req.tabId'),
   'wallet tab list UI + limit handling + per-tab respond');
ok(mobile.includes('Wallet v0.5.3'), 'mobile version v0.5.3');

console.log('\nALL PASS (' + n + ' assertions)');
