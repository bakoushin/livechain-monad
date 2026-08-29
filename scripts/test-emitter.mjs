#!/usr/bin/env node
// Synthetic broadcaster: announces a stream and emits plasma frames (with the
// seq number painted into the pixels, ported from ../../video-study/rig.mjs)
// so the viewer can be built and tested before the webcam/wallet side exists.
//
//   node scripts/test-emitter.mjs [--stream-id N] [--w 90] [--h 90] [--bpp 4]
//     [--fps 3] [--name test] [--minutes 2]
//
// Signs with PK_EMITTER from .env (falls back to DEPLOYER_PK — zero-value
// frames are not gated by the 10 MON reserve floor).
//
// The first 3 frames wait for receipts ONCE to calibrate the v2 gas constant
// (Monad reports gasUsed == gasLimit, so the only signal is status). All later
// frames follow the study's rule: never wait for receipts.

import { readFileSync } from "node:fs";
import { createPublicClient, http, encodeFunctionData, parseGwei } from "viem";
import { privateKeyToAccount } from "viem/accounts";

// --- env + args ------------------------------------------------------------
const env = { ...Object.fromEntries(
  readFileSync(new URL("../.env", import.meta.url), "utf8")
    .split("\n")
    .map((l) => l.match(/^([A-Z_0-9]+)=(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim()]),
), ...process.env };

const args = {};
for (let i = 2; i < process.argv.length; i += 2) {
  args[process.argv[i].replace(/^--/, "")] = process.argv[i + 1];
}

const RPC = env.VITE_RPC_URL ?? "https://testnet-rpc.monad.xyz";
const CONTRACT = env.VITE_CONTRACT;
const PK = env.PK_EMITTER || env.DEPLOYER_PK;
if (!CONTRACT || !PK) {
  console.error("need VITE_CONTRACT and DEPLOYER_PK (or PK_EMITTER) in .env");
  process.exit(2);
}

const W = Number(args.w ?? 90);
const H = Number(args.h ?? 90);
const BPP = Number(args.bpp ?? 4);
const FPS = Number(args.fps ?? 3);
const NAME = args.name ?? "test pattern";
const MINUTES = Number(args.minutes ?? 2);

const account = privateKeyToAccount(PK);
const STREAM_ID = BigInt(args["stream-id"] ?? account.address);

// --- gas (study formula; INTRINSIC is what this script calibrates) ---------
const GAS_INTRINSIC = 24_640;
const GAS_PER_BYTE = 39.93;
const gasFor = (bytes) => BigInt(Math.ceil((GAS_INTRINSIC + GAS_PER_BYTE * bytes) * 1.02));

const CHAIN = { id: 10143, name: "Monad Testnet", nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const client = createPublicClient({ chain: CHAIN, transport: http(RPC) });

const abi = [
  { type: "function", name: "frame", stateMutability: "nonpayable", inputs: [
    { type: "uint256" }, { type: "uint32" }, { type: "uint64" }, { type: "bytes" }], outputs: [] },
  { type: "function", name: "announce", stateMutability: "nonpayable", inputs: [
    { type: "uint256" }, { type: "uint16" }, { type: "uint16" }, { type: "uint8" }, { type: "string" }], outputs: [] },
];

// --- frame generator (ported from rig.mjs makeFrame) -----------------------
const FONT = { // 3x5
  0: ["111","101","101","101","111"], 1: ["010","110","010","010","111"],
  2: ["111","001","111","100","111"], 3: ["111","001","111","001","111"],
  4: ["101","101","111","001","001"], 5: ["111","100","111","001","111"],
  6: ["111","100","111","101","111"], 7: ["111","001","001","001","001"],
  8: ["111","101","111","101","111"], 9: ["111","101","111","001","111"],
};

function makePixels(seq, w, h) {
  const buf = Buffer.alloc(w * h);
  const t = seq * 0.14;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = 128 + 96 * Math.sin(x / 3.5 + t) * Math.cos(y / 4.5 - t * 0.7);
      buf[y * w + x] = Math.max(1, Math.min(255, v | 0));
    }
  }
  const digits = String(seq % 100000).split("");
  const scale = Math.max(1, Math.floor(Math.min(w / 20, h / 8)));
  const dw = 4 * scale, x0 = Math.max(0, w - digits.length * dw - scale), y0 = scale;
  digits.forEach((d, i) => {
    const g = FONT[d]; if (!g) return;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
      if (g[r][c] !== "1") continue;
      for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
        const px = x0 + i * dw + c * scale + sx, py = y0 + r * scale + sy;
        if (px >= 0 && px < w && py >= 0 && py < h) buf[py * w + px] = 255;
      }
    }
  });
  return buf;
}

// pack per the app codec convention: 4bpp = high nibble first, value>>4
function packPayload(pixels, bpp) {
  if (bpp === 8) return pixels; // already one byte per pixel (RGB332-ish plasma)
  const out = Buffer.alloc(Math.ceil(pixels.length / 2));
  for (let p = 0; p < pixels.length; p++) {
    const level = pixels[p] >> 4;
    if ((p & 1) === 0) out[p >> 1] = level << 4;
    else out[p >> 1] |= level;
  }
  return out;
}

// --- send machinery --------------------------------------------------------
const fees = { maxFeePerGas: parseGwei("150"), maxPriorityFeePerGas: parseGwei("5") };

async function sendRaw(data, gas, nonce) {
  const raw = await account.signTransaction({
    chainId: CHAIN.id, to: CONTRACT, data, gas, nonce, value: 0n, ...fees, type: "eip1559",
  });
  return client.request({ method: "eth_sendRawTransaction", params: [raw] });
}

function announceData() {
  return encodeFunctionData({ abi, functionName: "announce", args: [STREAM_ID, W, H, BPP, NAME] });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const bal = await client.getBalance({ address: account.address });
  console.log(`emitter ${account.address} balance ${Number(bal) / 1e18} MON`);
  console.log(`stream ${STREAM_ID} ${W}x${H}@${BPP}bpp ${FPS}fps "${NAME}" for ${MINUTES}min`);

  let nonce = await client.getTransactionCount({ address: account.address, blockTag: "pending" });

  // announce; its calldata is small so gasFor over the string payload is plenty
  const annGas = gasFor(256);
  const annHash = await sendRaw(announceData(), annGas, nonce++);
  const annRcpt = await client.waitForTransactionReceipt({ hash: annHash, timeout: 30_000 });
  console.log(`announce ${annHash} status=${annRcpt.status} gasUsed=${annRcpt.gasUsed}/${annGas}`);
  if (annRcpt.status !== "success") process.exit(1);

  const payloadLen = BPP === 4 ? Math.ceil((W * H) / 2) : W * H;
  const gas = gasFor(payloadLen);
  console.log(`payload ${payloadLen} B, gas limit ${gas}, ${(Number(gas) * 105e-9).toFixed(4)} MON/frame`);

  const interval = 1000 / FPS;
  const deadline = Date.now() + MINUTES * 60_000;
  let lastAnnounce = Date.now();
  let seq = 0, accepted = 0, rejected = 0;

  while (Date.now() < deadline) {
    const at = Date.now();
    const payload = packPayload(makePixels(seq, W, H), BPP);
    const data = encodeFunctionData({
      abi, functionName: "frame",
      args: [STREAM_ID, seq, BigInt(at), `0x${payload.toString("hex")}`],
    });
    try {
      const hash = await sendRaw(data, gas, nonce++);
      accepted++;
      // one-time calibration: receipts for the first 3 frames only
      if (seq < 3) {
        const r = await client.waitForTransactionReceipt({ hash, timeout: 30_000 });
        console.log(`frame ${seq}: status=${r.status} (gas limit ${gas})${r.status !== "success" ? "  <-- RAISE GAS_INTRINSIC" : ""}`);
        if (r.status !== "success") process.exit(1);
      }
    } catch (e) {
      rejected++;
      console.error(`frame ${seq} rejected: ${String(e.message ?? e).slice(0, 120)}`);
      nonce = await client.getTransactionCount({ address: account.address, blockTag: "pending" });
    }
    seq++;
    if (Date.now() - lastAnnounce > 45_000) {
      try { await sendRaw(announceData(), annGas, nonce++); lastAnnounce = Date.now(); } catch {}
    }
    if (seq % (FPS * 10) === 0) console.log(`seq=${seq} accepted=${accepted} rejected=${rejected}`);
    await sleep(Math.max(0, interval - (Date.now() - at)));
  }
  console.log(`done: ${accepted} accepted, ${rejected} rejected`);
}

main().catch((e) => { console.error(e); process.exit(1); });
