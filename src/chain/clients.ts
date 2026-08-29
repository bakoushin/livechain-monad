import { createPublicClient, http } from "viem";
import { monadTestnet } from "./constants";

export function makePublicClient(rpcUrl: string, wssUrl: string) {
  return createPublicClient({
    chain: monadTestnet(rpcUrl, wssUrl),
    transport: http(rpcUrl, { batch: false }),
  });
}
