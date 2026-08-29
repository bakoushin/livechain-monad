import { formatEther } from "viem";
import { useBroadcaster } from "../stream/broadcaster";

function fmt(wei?: bigint): string {
  if (wei === undefined) return "…";
  return Number(formatEther(wei)).toFixed(3);
}

function shortAddr(a: string): string {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

// Balances only — connecting happens in the "Go live" section.
export function WalletBar() {
  const { phase, walletAddress, walletBalanceWei, sessionAddress, sessionBalanceWei } =
    useBroadcaster();

  if (!walletAddress) return null;

  return (
    <div className="walletbar">
      <span className="bal" title={walletAddress}>
        <span className="bal-label">wallet · {shortAddr(walletAddress)}</span>
        <strong>{fmt(walletBalanceWei)} MON</strong>
      </span>
      {sessionAddress && (
        <span className="bal" title={sessionAddress}>
          <span className="bal-label">session key · {shortAddr(sessionAddress)}</span>
          <strong className={phase === "live" ? "burning" : undefined}>
            {fmt(sessionBalanceWei)} MON
          </strong>
        </span>
      )}
    </div>
  );
}
