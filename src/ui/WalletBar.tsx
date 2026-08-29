import { formatEther } from "viem";
import { connect, useBroadcaster } from "../stream/broadcaster";
import { hasInjectedWallet } from "../wallet/connect";

function fmt(wei?: bigint): string {
  if (wei === undefined) return "…";
  return Number(formatEther(wei)).toFixed(3);
}

function shortAddr(a: string): string {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export function WalletBar() {
  const { phase, walletAddress, walletBalanceWei, sessionAddress, sessionBalanceWei } =
    useBroadcaster();

  if (!walletAddress) {
    return (
      <div className="walletbar">
        <button
          className="primary"
          disabled={phase === "connecting" || phase === "deriving" || !hasInjectedWallet()}
          onClick={() => void connect()}
        >
          {phase === "connecting"
            ? "Connecting…"
            : phase === "deriving"
              ? "Sign to derive session key…"
              : "Connect wallet"}
        </button>
        {!hasInjectedWallet() && <span className="tile-sub">No injected wallet found</span>}
      </div>
    );
  }
  return (
    <div className="walletbar">
      <span title={walletAddress}>
        wallet <strong>{shortAddr(walletAddress)}</strong> · {fmt(walletBalanceWei)} MON
      </span>
      {sessionAddress && (
        <span title={sessionAddress}>
          session key <strong>{shortAddr(sessionAddress)}</strong> · {fmt(sessionBalanceWei)} MON
        </span>
      )}
    </div>
  );
}
