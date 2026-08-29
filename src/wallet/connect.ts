// Injected-wallet (MetaMask-class) connection: request accounts, ensure Monad
// testnet is the active chain (switch, adding it first if unknown). Plain viem
// — the app has exactly four wallet interactions, wagmi buys nothing here.

import { createWalletClient, custom, type Address, type WalletClient } from "viem";
import { CHAIN_ID, monadTestnet } from "../chain/constants";
import { CONFIG } from "../config";

type Eip1193 = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
};

declare global {
  interface Window {
    ethereum?: Eip1193;
  }
}

export function hasInjectedWallet(): boolean {
  return typeof window !== "undefined" && !!window.ethereum;
}

export interface ConnectedWallet {
  client: WalletClient;
  address: Address;
}

export async function connectWallet(): Promise<ConnectedWallet> {
  const provider = window.ethereum;
  if (!provider) {
    throw new Error("No browser wallet found — install MetaMask (or any injected wallet).");
  }
  const chain = monadTestnet(CONFIG.rpcUrl, CONFIG.wssUrl);
  const client = createWalletClient({ chain, transport: custom(provider) });
  const [address] = await client.requestAddresses();
  if (!address) throw new Error("Wallet returned no account.");
  await ensureChain(provider);
  return { client, address };
}

const CHAIN_ID_HEX = `0x${CHAIN_ID.toString(16)}`;

async function ensureChain(provider: Eip1193): Promise<void> {
  const current = (await provider.request({ method: "eth_chainId" })) as string;
  if (parseInt(current, 16) === CHAIN_ID) return;
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: CHAIN_ID_HEX }],
    });
  } catch (e) {
    // 4902: unknown chain — add, then switch happens implicitly
    if ((e as { code?: number }).code !== 4902) throw e;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: CHAIN_ID_HEX,
          chainName: "Monad Testnet",
          nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 },
          rpcUrls: [CONFIG.rpcUrl],
          blockExplorerUrls: ["https://testnet.monadexplorer.com"],
        },
      ],
    });
  }
  const after = (await provider.request({ method: "eth_chainId" })) as string;
  if (parseInt(after, 16) !== CHAIN_ID) {
    throw new Error("Wallet did not switch to Monad testnet (chain 10143).");
  }
}
