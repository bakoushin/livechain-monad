// Stream registry: which streamIds are live (seen inside LIVE_WINDOW_MS), their
// meta, and their latest decoded frame (for grid thumbnails). High-frequency
// per-frame delivery to open players goes through subscribeFrames, not the
// zustand store, so a 3 fps stream doesn't re-render the whole grid.

import { create } from "zustand";
import { CONFIG } from "../config";
import {
  decodeFrameLog,
  decodeStreamMetaLog,
  type FrameLog,
  type RawLog,
  type StreamMetaLog,
} from "../chain/frameLog";
import { LIVE_WINDOW_MS, PRUNE_TICK_MS } from "../chain/constants";
import { startLogWatcher, type WatcherStatus } from "./subscription";

export interface StreamEntry {
  id: string; // streamId as decimal string (zustand-friendly key)
  streamId: bigint;
  meta?: StreamMetaLog;
  lastSeenAt: number;
  lastFrame?: FrameLog;
  fpsEstimate: number;
}

interface RegistryState {
  streams: Record<string, StreamEntry>;
  status: WatcherStatus;
}

export const useRegistry = create<RegistryState>(() => ({
  streams: {},
  status: "connecting",
}));

type FrameListener = (frame: FrameLog) => void;
const frameListeners = new Map<string, Set<FrameListener>>();

// Players (and the broadcaster's latency matcher) get every frame, in arrival
// order, without going through React state.
export function subscribeFrames(streamKey: string, fn: FrameListener): () => void {
  let set = frameListeners.get(streamKey);
  if (!set) frameListeners.set(streamKey, (set = new Set()));
  set.add(fn);
  return () => {
    set.delete(fn);
    if (set.size === 0) frameListeners.delete(streamKey);
  };
}

const frameTimes = new Map<string, number[]>();

// A stream we know has ended (our own, on stop) is dropped at once. Frames
// already in flight would otherwise re-add it for a second or two.
const suppressedUntil = new Map<string, number>();

export function dropStream(key: string, suppressMs = 5000): void {
  suppressedUntil.set(key, Date.now() + suppressMs);
  frameTimes.delete(key);
  useRegistry.setState((s) => {
    if (!s.streams[key]) return s;
    const next = { ...s.streams };
    delete next[key];
    return { streams: next };
  });
}

function suppressed(key: string): boolean {
  const until = suppressedUntil.get(key);
  if (until === undefined) return false;
  if (Date.now() < until) return true;
  suppressedUntil.delete(key);
  return false;
}

function estimateFps(key: string, sentAtMs: number): number {
  let times = frameTimes.get(key);
  if (!times) frameTimes.set(key, (times = []));
  times.push(sentAtMs);
  if (times.length > 10) times.shift();
  if (times.length < 3) return 0;
  const deltas = times.slice(1).map((t, i) => t - times[i]).filter((d) => d > 0);
  if (!deltas.length) return 0;
  deltas.sort((a, b) => a - b);
  const median = deltas[deltas.length >> 1];
  return median > 0 ? 1000 / median : 0;
}

// At 25 fps a store write per frame would re-render the grid 25 times a
// second for nothing: thumbnails repaint at 1 fps and players take frames off
// the side channel. Writes are throttled; delivery to listeners is not.
const STORE_TICK_MS = 250;

function ingest(log: RawLog) {
  const frame = decodeFrameLog(log);
  if (frame) {
    const key = frame.streamId.toString();
    if (suppressed(key)) return;
    const now = Date.now();
    const listeners = frameListeners.get(key);
    if (listeners) for (const fn of listeners) fn(frame);
    const prev = useRegistry.getState().streams[key];
    const fps = estimateFps(key, frame.sentAtMs);
    if (prev && now - prev.lastSeenAt < STORE_TICK_MS) return;
    useRegistry.setState((s) => {
      const cur = s.streams[key];
      return {
        streams: {
          ...s.streams,
          [key]: {
            id: key,
            streamId: frame.streamId,
            meta: cur?.meta,
            lastSeenAt: now,
            lastFrame: frame,
            fpsEstimate: fps,
          },
        },
      };
    });
    return;
  }
  const meta = decodeStreamMetaLog(log);
  if (meta) {
    const key = meta.streamId.toString();
    if (suppressed(key)) return;
    useRegistry.setState((s) => {
      const prev = s.streams[key];
      return {
        streams: {
          ...s.streams,
          [key]: {
            id: key,
            streamId: meta.streamId,
            meta,
            lastSeenAt: prev?.lastSeenAt ?? Date.now(),
            lastFrame: prev?.lastFrame,
            fpsEstimate: prev?.fpsEstimate ?? 0,
          },
        },
      };
    });
  }
}

if (import.meta.env.DEV) {
  (globalThis as Record<string, unknown>).__lcWatch = { useRegistry, subscribeFrames };
}

let started = false;

export function startRegistry(): void {
  if (started) return;
  started = true;

  startLogWatcher({
    wssUrl: CONFIG.wssUrl,
    rpcUrl: CONFIG.rpcUrl,
    contract: CONFIG.contract,
    onLog: ingest,
    onStatus: (status) => useRegistry.setState({ status }),
  });

  // liveness pruning: a stream silent past the window disappears from the grid
  setInterval(() => {
    const cutoff = Date.now() - LIVE_WINDOW_MS;
    const { streams } = useRegistry.getState();
    const stale = Object.values(streams).filter((s) => s.lastSeenAt < cutoff);
    if (!stale.length) return;
    useRegistry.setState((s) => {
      const next = { ...s.streams };
      for (const st of stale) {
        delete next[st.id];
        frameTimes.delete(st.id);
      }
      return { streams: next };
    });
  }, PRUNE_TICK_MS);
}
