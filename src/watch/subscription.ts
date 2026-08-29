// One WebSocket for the whole app: subscribe to ALL FrameCast2 logs (address
// filter only — discovery needs every stream), plus a 100-block eth_getLogs
// backfill over HTTP on connect/reconnect. Reconnect shape ported from
// ../../video-study/rig.mjs (exponential backoff capped at 8 s).
//
// Lives on the main thread deliberately: WebSocket onmessage is not throttled
// in hidden tabs, unlike timers.

import type { RawLog } from "../chain/frameLog";

export type WatcherStatus = "connecting" | "live" | "reconnecting";

export interface WatcherOptions {
  wssUrl: string;
  rpcUrl: string;
  contract: string;
  onLog: (log: RawLog & { transactionHash?: string; logIndex?: string }) => void;
  onStatus?: (status: WatcherStatus) => void;
}

const BACKFILL_BLOCKS = 100n;

export function startLogWatcher(opts: WatcherOptions): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  // live + backfill overlap; dedupe on tx hash + log index
  const seen = new Set<string>();
  const seenOrder: string[] = [];
  function dedupe(log: { transactionHash?: string; logIndex?: string }): boolean {
    const key = `${log.transactionHash}:${log.logIndex}`;
    if (seen.has(key)) return false;
    seen.add(key);
    seenOrder.push(key);
    if (seenOrder.length > 4000) {
      for (const old of seenOrder.splice(0, 2000)) seen.delete(old);
    }
    return true;
  }

  async function rpc(method: string, params: unknown[]): Promise<unknown> {
    const res = await fetch(opts.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const body = await res.json();
    if (body.error) throw new Error(body.error.message);
    return body.result;
  }

  async function backfill() {
    try {
      const latest = BigInt((await rpc("eth_blockNumber", [])) as string);
      const from = latest > BACKFILL_BLOCKS ? latest - BACKFILL_BLOCKS + 1n : 0n;
      const logs = (await rpc("eth_getLogs", [
        { address: opts.contract, fromBlock: `0x${from.toString(16)}`, toBlock: "latest" },
      ])) as Array<RawLog & { transactionHash?: string; logIndex?: string }>;
      for (const log of logs) if (dedupe(log)) opts.onLog(log);
    } catch (e) {
      console.warn("backfill failed", e);
    }
  }

  function connect() {
    if (closed) return;
    opts.onStatus?.(attempt === 0 ? "connecting" : "reconnecting");
    ws = new WebSocket(opts.wssUrl);

    ws.onopen = () => {
      attempt = 0;
      ws?.send(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_subscribe",
          params: ["logs", { address: opts.contract }],
        }),
      );
      opts.onStatus?.("live");
      void backfill();
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string);
        if (msg.method === "eth_subscription" && msg.params?.result?.topics) {
          const log = msg.params.result;
          if (dedupe(log)) opts.onLog(log);
        }
      } catch {
        // malformed frame from the node; ignore
      }
    };

    ws.onclose = () => {
      ws = null;
      if (closed) return;
      const delay = Math.min(8000, 250 * 2 ** attempt++);
      reconnectTimer = setTimeout(connect, delay);
    };
    ws.onerror = () => ws?.close();
  }

  connect();

  return () => {
    closed = true;
    clearTimeout(reconnectTimer);
    ws?.close();
  };
}
