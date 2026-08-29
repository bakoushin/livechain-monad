// Messages between the UI thread and the sender worker.

export interface StartConfig {
  sessionPk: `0x${string}`;
  streamId: string; // bigint as string (structured clone of bigint is fine, but keep it simple)
  width: number;
  height: number;
  bpp: 4 | 8;
  name: string;
  payloadBytes: number;
  fps: number;
}

export type ToWorker =
  | { type: "init"; rpcUrl: string; contract: `0x${string}`; chainId: number }
  | { type: "start"; config: StartConfig }
  | { type: "frame"; seq: number; payload: ArrayBuffer } // transferable
  | { type: "stop" }
  // sessionPk travels with the sweep so unlocking works even if this worker
  // never started a stream (nothing else would have given it the key)
  | { type: "sweep"; to: `0x${string}`; sessionPk: `0x${string}` };

export interface WorkerStats {
  queued: number;
  accepted: number;
  rejected: number;
  acceptedRate: number; // tx/s over the last 5 s
  spentWei: string;
  balanceWei: string;
  nonce: number;
  runwaySec: number | null;
}

export type StopReason = "user" | "balance" | "error";

export type FromWorker =
  | { type: "started" }
  | { type: "submitted"; seq: number; at: number }
  | { type: "stats"; stats: WorkerStats }
  | { type: "stopped"; reason: StopReason; detail?: string }
  | { type: "sweeping" }
  | { type: "swept"; txHash: string; valueWei: string }
  | { type: "sweep-failed"; detail: string }
  | { type: "error"; message: string };
