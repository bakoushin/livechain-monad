import { defineChain } from "viem";

export const CHAIN_ID = 10143;

export function monadTestnet(rpcUrl: string, wssUrl: string) {
  return defineChain({
    id: CHAIN_ID,
    name: "Monad Testnet",
    nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl], webSocket: [wssUrl] } },
    blockExplorers: {
      default: { name: "MonadExplorer", url: "https://testnet.monadexplorer.com" },
    },
    testnet: true,
  });
}

// --- Gas / fees (measured in ../video-study, see HANDOFF.md) ---------------
// Monad charges gas on the LIMIT, not usage, so the limit must be tight.
// Study fit for v1: 22,923 + 39.93/byte. v2's frame() carries one more ABI
// word (streamId) + an extra indexed topic; INTRINSIC is calibrated once
// against real receipts by scripts/test-emitter.mjs (status==1 on first frames).
export const GAS_INTRINSIC = 24_640;
export const GAS_PER_BYTE = 39.93;
export const GAS_MARGIN = 1.02;

export const BASE_FEE_GWEI = 100n; // fixed, never moves
export const TIP_GWEI = 5n;
export const FEE_CAP_GWEI = 150n; // keep modest: consensus inflight budget uses the cap
export const GWEI = 1_000_000_000n;

export function gasForPayload(bytes: number): bigint {
  return BigInt(Math.ceil((GAS_INTRINSIC + GAS_PER_BYTE * bytes) * GAS_MARGIN));
}

// Actual debit per frame tx: limit × (base fee + tip).
export function weiPerFrame(payloadBytes: number): bigint {
  return gasForPayload(payloadBytes) * (BASE_FEE_GWEI + TIP_GWEI) * GWEI;
}

export const SWEEP_GAS = 21_000n;
// Reserve kept un-streamed so the sweep can always pay for itself.
export const SWEEP_RESERVE_WEI = SWEEP_GAS * FEE_CAP_GWEI * GWEI;

// --- Protocol timings ------------------------------------------------------
export const LIVE_WINDOW_MS = 8_000; // streamId seen within this = live
export const PRUNE_TICK_MS = 1_000; // how often liveness is re-checked
export const BACKFILL_BLOCKS = 100n; // eth_getLogs hard cap per query
export const WARMUP_BLOCKS = 3; // newly funded account must wait this long
export const REANNOUNCE_MS = 45_000; // keep meta inside the backfill window

// --- Presets ---------------------------------------------------------------
export type PresetId = "low" | "sharp" | "smooth" | "color";

export interface Preset {
  id: PresetId;
  name: string;
  label: string;
  width: number;
  height: number;
  bpp: 4 | 8;
  fps: number;
  payloadBytes: number;
}

function preset(
  id: PresetId,
  name: string,
  label: string,
  side: number,
  bpp: 4 | 8,
  fps: number,
): Preset {
  const px = side * side;
  return {
    id,
    name,
    label,
    width: side,
    height: side,
    bpp,
    fps,
    payloadBytes: bpp === 4 ? Math.ceil(px / 2) : px,
  };
}

// A cost ladder, cheapest to dearest. Frame rate is the expensive axis: at a
// fixed size, doubling fps doubles MON/min, so the top tier is a burst, not a
// setting you leave running. MON/min at 105 gwei: 0.84 / 11.31 / 17.96 / 55.92.
export const PRESETS: Record<PresetId, Preset> = {
  low: preset("low", "Low", "Low — 45×45 gray, 2 fps", 45, 4, 2),
  sharp: preset("sharp", "Sharp", "Sharp — 128×128 gray, 5 fps", 128, 4, 5),
  smooth: preset("smooth", "Smooth", "Smooth — 90×90 gray, 15 fps", 90, 4, 15),
  color: preset("color", "Color", "Color — 90×90 RGB, 25 fps", 90, 8, 25),
};

export const DEFAULT_PRESET: PresetId = "sharp";

export function monPerMinute(p: Preset): number {
  return Number(weiPerFrame(p.payloadBytes)) / 1e18 * p.fps * 60;
}
