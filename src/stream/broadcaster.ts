// Broadcaster orchestration: one zustand store driving the state machine
//   idle -> connecting -> deriving -> ready -> funding -> warming -> live
//        -> sweeping -> idle
// Owns the sender worker, the seq counter, and the send->log latency matcher.

import { create } from "zustand";
import type { Address, WalletClient } from "viem";
import { formatEther, parseEther } from "viem";
import { makePublicClient } from "../chain/clients";
import { CHAIN_ID, DEFAULT_PRESET, PRESETS, type PresetId } from "../chain/constants";
import { CONFIG } from "../config";
import { connectWallet } from "../wallet/connect";
import { deriveSessionKey, fundSession, waitForWarmup, type SessionKey } from "../wallet/session";
import { dropStream, subscribeFrames } from "../watch/registry";
import type { FromWorker, ToWorker, WorkerStats } from "../worker/protocol";

export type Phase =
  | "idle"
  | "connecting"
  // wallet connected, session key not derived yet (signature pending, refused or failed)
  | "connected"
  | "deriving"
  | "ready"
  | "funding"
  | "warming"
  | "live"
  | "sweeping";

export interface BroadcasterState {
  phase: Phase;
  error?: string;
  walletAddress?: Address;
  walletBalanceWei?: bigint;
  sessionAddress?: Address;
  sessionBalanceWei?: bigint;
  presetId: PresetId;
  streamName: string;
  stats?: WorkerStats;
  latencyMs?: number;
  achievedFps?: number;
  wasHiddenWhileLive: boolean;
  sweptMon?: string;
  stopReason?: string;
}

const publicClient = makePublicClient(CONFIG.rpcUrl, CONFIG.wssUrl);

let wallet: WalletClient | undefined;
let session: SessionKey | undefined;
let worker: Worker | undefined;
let seq = 0;
let balanceTimer: ReturnType<typeof setInterval> | undefined;
const pendingSends = new Map<number, number>();
let unsubOwnFrames: (() => void) | undefined;
const renderTimes: number[] = [];

export const useBroadcaster = create<BroadcasterState>(() => ({
  phase: "idle",
  presetId: DEFAULT_PRESET,
  streamName: "",
  wasHiddenWhileLive: false,
}));

const set = useBroadcaster.setState;

if (import.meta.env.DEV) (globalThis as Record<string, unknown>).__lc = useBroadcaster;

function fail(e: unknown) {
  set({
    phase: session ? "ready" : wallet ? "connected" : "idle",
    error: String((e as Error).message ?? e),
  });
}

async function refreshBalances() {
  const s = useBroadcaster.getState();
  try {
    const [w, k] = await Promise.all([
      s.walletAddress ? publicClient.getBalance({ address: s.walletAddress }) : undefined,
      s.sessionAddress ? publicClient.getBalance({ address: s.sessionAddress }) : undefined,
    ]);
    set({ walletBalanceWei: w, sessionBalanceWei: k });
  } catch {
    // transient RPC hiccup; next tick will catch up
  }
}

export async function connect(): Promise<void> {
  set({ phase: "connecting", error: undefined });
  try {
    const { client, address } = await connectWallet();
    wallet = client;
    // wallet balance is shown from here on — the signature below can take a while
    set({ walletAddress: address, phase: "connected" });
    clearInterval(balanceTimer);
    balanceTimer = setInterval(refreshBalances, 3000);
    void refreshBalances();
  } catch (e) {
    wallet = undefined;
    session = undefined;
    set({ phase: "idle", walletAddress: undefined, sessionAddress: undefined });
    fail(e);
    return;
  }
  await deriveKey();
}

/** Second half of connecting: one signature -> the deterministic session key. Retryable. */
export async function deriveKey(): Promise<void> {
  const s = useBroadcaster.getState();
  if (!wallet || !s.walletAddress) return;
  set({ phase: "deriving", error: undefined });
  try {
    session = await deriveSessionKey(wallet, s.walletAddress);
    set({ sessionAddress: session.account.address, phase: "ready" });
    void refreshBalances();
  } catch (e) {
    session = undefined;
    set({ sessionAddress: undefined, sessionBalanceWei: undefined });
    fail(e);
  }
}

export function disconnect(): void {
  if (useBroadcaster.getState().phase === "live") stopStreaming();
  clearInterval(balanceTimer);
  balanceTimer = undefined;
  unsubOwnFrames?.();
  unsubOwnFrames = undefined;
  worker?.terminate();
  worker = undefined;
  wallet = undefined;
  session = undefined;
  // the session key is re-derived from the same wallet signature, so any leftover
  // balance is recoverable by reconnecting — nothing is stranded here
  set({
    phase: "idle",
    walletAddress: undefined,
    walletBalanceWei: undefined,
    sessionAddress: undefined,
    sessionBalanceWei: undefined,
    stats: undefined,
    latencyMs: undefined,
    achievedFps: undefined,
    error: undefined,
    sweptMon: undefined,
    stopReason: undefined,
    wasHiddenWhileLive: false,
  });
}

export async function fund(amountMon: number): Promise<void> {
  if (!wallet || !session) return;
  const s = useBroadcaster.getState();
  set({ phase: "funding", error: undefined });
  try {
    const hash = await fundSession(
      wallet,
      s.walletAddress!,
      session.account.address,
      parseEther(String(amountMon)),
    );
    set({ phase: "warming" });
    await waitForWarmup(hash);
    await refreshBalances();
    set({ phase: "ready" });
  } catch (e) {
    fail(e);
  }
}

function ensureWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("../worker/sender.worker.ts", import.meta.url), {
    type: "module",
  });
  worker.onmessage = (ev: MessageEvent<FromWorker>) => handleWorkerMessage(ev.data);
  send({ type: "init", rpcUrl: CONFIG.rpcUrl, contract: CONFIG.contract, chainId: CHAIN_ID });
  return worker;
}

function send(msg: ToWorker, transfer?: Transferable[]) {
  ensureWorker().postMessage(msg, transfer ?? []);
}

function handleWorkerMessage(msg: FromWorker) {
  switch (msg.type) {
    case "started":
      set({ phase: "live" });
      break;
    case "submitted":
      pendingSends.set(msg.seq, msg.at);
      if (pendingSends.size > 100) {
        for (const k of [...pendingSends.keys()].slice(0, 50)) pendingSends.delete(k);
      }
      break;
    case "stats":
      set({ stats: msg.stats, sessionBalanceWei: BigInt(msg.stats.balanceWei) });
      break;
    case "stopped":
      if (useBroadcaster.getState().phase === "live") {
        set({ phase: "ready", stopReason: msg.reason === "user" ? undefined : `${msg.reason}${msg.detail ? `: ${msg.detail}` : ""}` });
      }
      break;
    case "sweeping":
      set({ phase: "sweeping" });
      break;
    case "swept":
      set({ phase: "ready", sweptMon: formatEther(BigInt(msg.valueWei)) });
      void refreshBalances();
      break;
    case "sweep-failed":
      set({ phase: "ready", error: `sweep failed: ${msg.detail}` });
      break;
    case "error":
      set({ error: msg.message });
      break;
  }
}

export function ownStreamKey(): string | undefined {
  return session ? BigInt(session.account.address).toString() : undefined;
}

export function startStreaming(): void {
  if (!session) return;
  const s = useBroadcaster.getState();
  const preset = PRESETS[s.presetId];
  seq = 0;
  pendingSends.clear();
  renderTimes.length = 0;
  set({ error: undefined, sweptMon: undefined, stopReason: undefined, wasHiddenWhileLive: false, latencyMs: undefined, achievedFps: undefined });

  // latency + achieved fps, measured from our own frames coming back as logs
  unsubOwnFrames?.();
  unsubOwnFrames = subscribeFrames(ownStreamKey()!, (frame) => {
    const sentAt = pendingSends.get(frame.seq);
    if (sentAt !== undefined) {
      pendingSends.delete(frame.seq);
      const now = Date.now();
      renderTimes.push(now);
      while (renderTimes.length && renderTimes[0] < now - 5000) renderTimes.shift();
      set({ latencyMs: now - sentAt, achievedFps: renderTimes.length / 5 });
    }
  });

  send({
    type: "start",
    config: {
      sessionPk: session.privateKey,
      streamId: BigInt(session.account.address).toString(),
      width: preset.width,
      height: preset.height,
      bpp: preset.bpp,
      name: s.streamName.trim() || "untitled stream",
      payloadBytes: preset.payloadBytes,
      fps: preset.fps,
    },
  });
}

export function pushFrame(payload: Uint8Array): void {
  if (useBroadcaster.getState().phase !== "live") return;
  if (document.hidden) set({ wasHiddenWhileLive: true });
  const buf = payload.buffer as ArrayBuffer;
  send({ type: "frame", seq: seq++, payload: buf }, [buf]);
}

export function stopStreaming(): void {
  unsubOwnFrames?.();
  unsubOwnFrames = undefined;
  // we know this one has ended — don't make viewers of our own tab wait it out
  const key = ownStreamKey();
  if (key) dropStream(key);
  send({ type: "stop" });
}

export function sweepBack(): void {
  const s = useBroadcaster.getState();
  if (!s.walletAddress || !session) return;
  send({ type: "sweep", to: s.walletAddress, sessionPk: session.privateKey });
}
