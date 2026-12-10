// Venomeum Wallet — Any Wallet Kit bridge (bundled by esbuild into
// extension/awk-bundle.js). AWK packages are Apache-2.0; see NOTICE.
// Signer != account: managers hold the seed, accounts sign. Our shell owns
// vault, approvals, UI; AWK owns derivation + chain signing.
import { isValidSeedPhrase, seedFromMnemonic, zeroize } from '@anywalletkit/core';
import { WalletManagerEvm } from '@anywalletkit/wallet-evm';
import { WalletManagerSolana } from '@anywalletkit/wallet-solana';
import { WalletManagerBtc } from '@anywalletkit/wallet-btc';
import { WalletManagerTon } from '@anywalletkit/wallet-ton';
import { WalletManagerTron } from '@anywalletkit/wallet-tron';
import { WalletManagerNear } from '@anywalletkit/wallet-near';
import { WalletManagerZcash } from '@anywalletkit/wallet-zcash';

export const AWK_VERSIONS = {
  '@anywalletkit/core': '0.12.0',
  '@anywalletkit/keyring': '0.4.1',
  '@anywalletkit/wallet-evm': '0.9.2',
  '@anywalletkit/wallet-solana': '0.6.6',
  '@anywalletkit/wallet-btc': '0.4.6',
  '@anywalletkit/wallet-ton': '0.8.5',
  '@anywalletkit/wallet-tron': '0.6.7',
  '@anywalletkit/wallet-near': '0.4.6',
  '@anywalletkit/wallet-zcash': '0.5.7',
};

const hexToBytes = (h) => {
  const s = h.startsWith('0x') ? h.slice(2) : h;
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
};

class AwkWallet {
  // seedBytes: 64-byte BIP-39 seed. evmChains: {chainId: rpcUrl}. Managers
  // each take ownership of a copy; dispose() zeroizes every copy.
  constructor(seedBytes, { evmChains = {}, solanaRpc = null } = {}) {
    this._managers = [];
    this._evm = new Map(); // chainId -> {manager, account}
    this._evmChains = evmChains;
    this._seed = seedBytes.slice();
    this._solanaRpc = solanaRpc;
    this.addresses = {};
  }
  _track(m) { this._managers.push(m); return m; }

  async init() {
    const seed = this._seed;
    // EVM + Solana (signing accounts)
    const evmProbe = this._track(new WalletManagerEvm(seed.slice()));
    this._evmAccount0 = await evmProbe.getAccount(0);
    this.addresses.evm = this._evmAccount0.address;
    const solMgr = this._track(new WalletManagerSolana(seed.slice(),
      this._solanaRpc ? { rpcUrl: this._solanaRpc } : {}));
    this._solanaAccount = await solMgr.getAccount(0);
    this.addresses.solana = this._solanaAccount.address;
    // Extra AWK chains: address/read-only in v0.2 (offline managers, no RPC)
    const extras = [
      ['btc', () => new WalletManagerBtc(seed.slice())],
      ['btcTestnet', () => new WalletManagerBtc(seed.slice(), { network: 'testnet' })],
      ['ton', () => new WalletManagerTon(seed.slice())],
      ['tron', () => new WalletManagerTron(seed.slice())],
      ['near', () => new WalletManagerNear(seed.slice())],
      ['zcashTestnet', () => new WalletManagerZcash(seed.slice(), { network: 'testnet' })],
    ];
    for (const [name, make] of extras) {
      try {
        const acct = await this._track(make()).getAccount(0);
        this.addresses[name] = acct.address;
      } catch (e) {
        this.addresses[name] = null;
        this.addressErrors = this.addressErrors || {};
        this.addressErrors[name] = String(e && e.message || e).slice(0, 160);
      }
    }
    return this.addresses;
  }

  // EVM account bound to a chain's RPC (AWK safety layer: simulation,
  // chain-mismatch refusal, fee caps). Cached per chain.
  async evmAccount(chainId) {
    if (!this._evm.has(chainId)) {
      const rpc = this._evmChains[chainId];
      const mgr = this._track(new WalletManagerEvm(this._seed.slice(),
        rpc ? { provider: rpc, chainId, retries: 0 } : { chainId }));
      this._evm.set(chainId, await mgr.getAccount(0));
    }
    return this._evm.get(chainId);
  }
  async evmSignMessage(chainId, bytes) {
    const acct = await this.evmAccount(chainId);
    return acct.sign(bytes); // EIP-191, 65-byte hex
  }
  async evmSignTypedData(chainId, typed, { allowCrossChain = false } = {}) {
    const acct = await this.evmAccount(chainId);
    // Shell already warned + approved cross-chain domains; AWK refuses by
    // default, so only relax when the user approved that exact warning.
    if (allowCrossChain) {
      const mgr = this._track(new WalletManagerEvm(this._seed.slice(),
        { chainId, allowCrossChainTypedData: true }));
      return (await mgr.getAccount(0)).signTypedData(typed);
    }
    return acct.signTypedData(typed);
  }
  // Sign (offline fields must be complete) or sign+broadcast via AWK.
  async evmSignTransaction(chainId, tx) {
    const acct = await this.evmAccount(chainId);
    return acct.signTransaction(tx);
  }
  async evmSendTransaction(chainId, tx) {
    const acct = await this.evmAccount(chainId);
    const res = await acct.sendTransaction(tx);
    return res.hash || res.transactionHash || res;
  }
  async solanaSignMessage(bytes) {
    const hex = await this._solanaAccount.sign(bytes);
    return hexToBytes(hex);
  }
  dispose() {
    for (const m of this._managers) { try { m.dispose(); } catch {} }
    this._managers = [];
    this._evm.clear();
    if (this._seed) zeroize(this._seed);
    this._seed = null;
  }
}

globalThis.VenomeumAWK = {
  versions: AWK_VERSIONS,
  isValidMnemonic: (m) => isValidSeedPhrase(String(m || '').trim().toLowerCase().replace(/\s+/g, ' ')),
  seedFromMnemonic: (m) => seedFromMnemonic(String(m).trim().toLowerCase().replace(/\s+/g, ' ')),
  createWallet: async (seedBytes, opts) => {
    const w = new AwkWallet(seedBytes, opts);
    await w.init();
    return w;
  },
};
