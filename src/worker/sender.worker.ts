// Sender worker: owns the session key, signs and submits frame transactions.
// Lives in a worker for two measured reasons (study §4): secp256k1 signing at
// streaming rates janks the main-thread player, and hidden-tab timer
// throttling would silently degrade the send rate (worker timers are exempt).
//
// Loop shape ported from ../../../video-study/rig.mjs: sequential local
// nonces, never wait for receipts (the log subscription is the completion
// signal), on any error drop the unsent queue and re-read the pending nonce —
// nothing unsent was broadcast, so this leaves no nonce gap.

import { encodeFunctionData, parseGwei } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { frameCast2Abi } from "../chain/abi";
import { gasForPayload, SWEEP_GAS, SWEEP_RESERVE_WEI, REANNOUNCE_MS, FEE_CAP_GWEI, GWEI } from "../chain/constants";
import type { FromWorker, StartConfig, ToWorker } from "./protocol";

const post = (msg: FromWorker) => (self as unknown as Worker).postMessage(msg);

let rpcUrl = "";
let contract: `0x${string}` = "0x";
let chainId = 0;

let account: PrivateKeyAccount | null = null;
let cfg: StartConfig | null = null;
let running = false;
let generation = 0;
let nonce = 0;
let lastSendAt = 0;

let startBalance = 0n;
let balance = 0n;
let spendCap = 0n;
let frameGas = 0n;

let accepted = 0;
let rejected = 0;
const acceptTimes: number[] = [];

interface Queued {
  seq: number;
  payload: Uint8Array;
}
const queue: Queued[] = [];
let pumping = false;

let statsTimer: ReturnType<typeof setInterval> | undefined;
let balanceTimer: ReturnType<typeof setInterval> | undefined;
let announceTimer: ReturnType<typeof setInterval> | undefined;

const fees = {
  maxFeePerGas: parseGwei("150"),
  maxPriorityFeePerGas: parseGwei("5"),
};

async function rpc(method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message ?? "rpc error");
  return body.result;
}

async function readPendingNonce(): Promise<number> {
  const hex = (await rpc("eth_getTransactionCount", [account!.address, "pending"])) as string;
  return parseInt(hex, 16);
}

async function readBalance(): Promise<bigint> {
  return BigInt((await rpc("eth_getBalance", [account!.address, "latest"])) as string);
}

async function signAndSend(data: `0x${string}`, gas: bigint, value = 0n, to: `0x${string}` = contract): Promise<string> {
  const raw = await account!.signTransaction({
    chainId,
    to,
    data,
    gas,
    nonce: nonce++,
    value,
    type: "eip1559",
    ...fees,
  });
  return (await rpc("eth_sendRawTransaction", [raw])) as string;
}

function announceData(): `0x${string}` {
  const c = cfg!;
  return encodeFunctionData({
    abi: frameCast2Abi,
    functionName: "announce",
    args: [BigInt(c.streamId), c.width, c.height, c.bpp, c.name],
  });
}

const ANNOUNCE_GAS = gasForPayload(256);

function burnPerSecond(): bigint {
  if (!cfg) return 0n;
  return (frameGas * (100n + 5n) * GWEI * BigInt(Math.round(cfg.fps * 100))) / 100n;
}

function sendStats() {
  const now = Date.now();
  while (acceptTimes.length && acceptTimes[0] < now - 5000) acceptTimes.shift();
  const spent = startBalance > balance ? startBalance - balance : 0n;
  const burn = burnPerSecond();
  post({
    type: "stats",
    stats: {
      queued: queue.length,
      accepted,
      rejected,
      acceptedRate: acceptTimes.length / 5,
      spentWei: spent.toString(),
      balanceWei: balance.toString(),
      nonce,
      runwaySec: burn > 0n ? Number((balance - SWEEP_RESERVE_WEI) / burn) : null,
    },
  });
}

async function resetAfterError(gen: number) {
  queue.length = 0;
  try {
    if (gen === generation) nonce = await readPendingNonce();
  } catch {
    // next send will fail and retry the reset
  }
}

async function pump() {
  if (pumping) return;
  pumping = true;
  const gen = generation;
  try {
    while (running && gen === generation && queue.length > 0) {
      // fell behind: drop the oldest UNSIGNED frames (no nonce consumed, no gap)
      while (queue.length > 2) queue.shift();
      const item = queue.shift()!;
      const data = encodeFunctionData({
        abi: frameCast2Abi,
        functionName: "frame",
        args: [BigInt(cfg!.streamId), item.seq, BigInt(Date.now()), `0x${toHex(item.payload)}`],
      });
      try {
        const at = Date.now();
        await signAndSend(data, frameGas);
        lastSendAt = at;
        accepted++;
        acceptTimes.push(at);
        post({ type: "submitted", seq: item.seq, at });
      } catch (e) {
        rejected++;
        post({ type: "error", message: `frame ${item.seq}: ${String((e as Error).message).slice(0, 140)}` });
        await resetAfterError(gen);
      }
    }
  } finally {
    pumping = false;
  }
}

function toHex(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, "0");
  return s;
}

async function checkAutoStop() {
  try {
    balance = await readBalance();
  } catch {
    return;
  }
  if (!running) return;
  const spent = startBalance > balance ? startBalance - balance : 0n;
  if (spent >= spendCap) stopStreaming("spend-cap", `spent ${spent} wei >= cap`);
  else if (balance <= SWEEP_RESERVE_WEI * 6n) stopStreaming("balance", "balance nearly exhausted");
}

function stopStreaming(reason: "user" | "spend-cap" | "balance" | "error", detail?: string) {
  running = false;
  generation++;
  queue.length = 0;
  clearInterval(announceTimer);
  clearInterval(statsTimer);
  clearInterval(balanceTimer);
  post({ type: "stopped", reason, detail });
}

async function start(config: StartConfig) {
  cfg = config;
  account = privateKeyToAccount(config.sessionPk);
  spendCap = BigInt(config.spendCapWei);
  frameGas = gasForPayload(config.payloadBytes);
  accepted = 0;
  rejected = 0;
  acceptTimes.length = 0;
  queue.length = 0;
  generation++;
  running = true;

  try {
    nonce = await readPendingNonce();
    balance = await readBalance();
    startBalance = balance;
    await signAndSend(announceData(), ANNOUNCE_GAS);
    lastSendAt = Date.now();
  } catch (e) {
    stopStreaming("error", `start failed: ${String((e as Error).message).slice(0, 140)}`);
    return;
  }

  announceTimer = setInterval(() => {
    if (!running) return;
    void signAndSend(announceData(), ANNOUNCE_GAS).catch(() => resetAfterError(generation));
  }, REANNOUNCE_MS);
  statsTimer = setInterval(sendStats, 1000);
  balanceTimer = setInterval(checkAutoStop, 2000);
  post({ type: "started" });
}

// Sweep: value transfers ARE gated by the reserve floor below 10 MON — the
// only path is the "emptying transaction" exception: nothing sent for 3
// blocks (~1.2 s), then a single transfer of the full remaining balance.
async function sweep(to: `0x${string}`) {
  post({ type: "sweeping" });
  const quietMs = () => Date.now() - lastSendAt;
  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = Math.max(0, 2000 - quietMs()) + attempt * 1500;
    await new Promise((r) => setTimeout(r, wait));
    try {
      nonce = await readPendingNonce();
      balance = await readBalance();
      const fee = SWEEP_GAS * FEE_CAP_GWEI * GWEI;
      const value = balance - fee;
      if (value <= 0n) {
        post({ type: "sweep-failed", detail: "balance below sweep fee" });
        return;
      }
      const raw = await account!.signTransaction({
        chainId,
        to,
        gas: SWEEP_GAS,
        nonce: nonce++,
        value,
        type: "eip1559",
        ...fees,
      });
      const hash = (await rpc("eth_sendRawTransaction", [raw])) as string;
      post({ type: "swept", txHash: hash, valueWei: value.toString() });
      return;
    } catch (e) {
      if (attempt === 4) {
        post({ type: "sweep-failed", detail: String((e as Error).message).slice(0, 140) });
      }
    }
  }
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  switch (msg.type) {
    case "init":
      rpcUrl = msg.rpcUrl;
      contract = msg.contract;
      chainId = msg.chainId;
      break;
    case "start":
      void start(msg.config);
      break;
    case "frame":
      if (!running) break;
      queue.push({ seq: msg.seq, payload: new Uint8Array(msg.payload) });
      void pump();
      break;
    case "stop":
      stopStreaming("user");
      break;
    case "sweep":
      void sweep(msg.to);
      break;
  }
};
