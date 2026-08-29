import { formatEther } from "viem";
import { disconnect, useBroadcaster } from "../stream/broadcaster";

function fmt(wei?: bigint): string {
  if (wei === undefined) return "…";
  return Number(formatEther(wei)).toFixed(3);
}

function shortAddr(a: string): string {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

// Wallet balance only — connecting, the session key and its balance live in "Go live".
export function WalletBar() {
  const { walletAddress, walletBalanceWei } = useBroadcaster();

  if (!walletAddress) return null;

  return (
    <div className="walletbar">
      <span className="bal" title={walletAddress}>
        <span className="bal-label">wallet · {shortAddr(walletAddress)}</span>
        <strong>{fmt(walletBalanceWei)} MON</strong>
      </span>
      <button className="ghost" onClick={disconnect}>
        Disconnect
      </button>
    </div>
  );
}
