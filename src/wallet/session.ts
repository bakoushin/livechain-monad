// Session key: deterministically derived from a one-time wallet signature, so
// the same wallet always re-derives the same key (one popup, ever). Held in
// memory only — never persisted; it is re-derivable on the next visit.
// MetaMask signatures are RFC-6979 deterministic, which makes this stable.

import { keccak256, type Address, type WalletClient } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { WARMUP_BLOCKS } from "../chain/constants";
import { makePublicClient } from "../chain/clients";
import { CONFIG } from "../config";

const DERIVATION_MSG =
  "LiveChain v1 session key\n" +
  "Chain: Monad testnet (10143)\n" +
  "Signing derives a throwaway local streaming key. Only sign this on the LiveChain site.";

export interface SessionKey {
  account: PrivateKeyAccount;
  privateKey: `0x${string}`;
}

export async function deriveSessionKey(
  wallet: WalletClient,
  address: Address,
): Promise<SessionKey> {
  const sig = await wallet.signMessage({ account: address, message: DERIVATION_MSG });
  const privateKey = keccak256(sig);
  return { account: privateKeyToAccount(privateKey), privateKey };
}

// The one funding popup: wallet -> session key.
export async function fundSession(
  wallet: WalletClient,
  from: Address,
  to: Address,
  amountWei: bigint,
): Promise<`0x${string}`> {
  return wallet.sendTransaction({
    account: from,
    to,
    value: amountWei,
    chain: wallet.chain,
  });
}

// A newly funded account cannot send until its funding is 3 blocks old
// (~1.2 s, Monad async execution). Resolve when the wait is over.
export async function waitForWarmup(fundingTxHash: `0x${string}`): Promise<void> {
  const client = makePublicClient(CONFIG.rpcUrl, CONFIG.wssUrl);
  const receipt = await client.waitForTransactionReceipt({
    hash: fundingTxHash,
    timeout: 60_000,
  });
  const target = receipt.blockNumber + BigInt(WARMUP_BLOCKS);
  for (;;) {
    const now = await client.getBlockNumber({ cacheTime: 0 });
    if (now >= target) return;
    await new Promise((r) => setTimeout(r, 300));
  }
}
