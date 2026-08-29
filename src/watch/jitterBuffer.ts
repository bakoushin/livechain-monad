// Per-player jitter buffer. At 3 fps the p50→p95 send→log spread (287→465 ms)
// is under one frame interval, so holding 2 frames absorbs it; if the buffer
// backs up to 4 we jump to the newest and drop the rest (latency beats
// completeness for a live stream).

import type { FrameLog } from "../chain/frameLog";

const START_THRESHOLD = 2;
const CATCHUP_THRESHOLD = 4;
const DEFAULT_INTERVAL_MS = 333;

export class JitterBuffer {
  private buffer = new Map<number, FrameLog>();
  private lastRendered = -1;
  private sentTimes: number[] = [];
  private timer: ReturnType<typeof setInterval> | undefined;
  private startedRendering = false;
  droppedStale = 0;
  private render: (frame: FrameLog) => void;

  constructor(render: (frame: FrameLog) => void) {
    this.render = render;
  }

  push(frame: FrameLog): void {
    if (frame.seq <= this.lastRendered) {
      this.droppedStale++;
      return;
    }
    this.buffer.set(frame.seq, frame);
    this.sentTimes.push(frame.sentAtMs);
    if (this.sentTimes.length > 10) this.sentTimes.shift();
    if (!this.startedRendering && this.buffer.size >= START_THRESHOLD) {
      this.startedRendering = true;
      this.scheduleTicks();
    }
  }

  private intervalMs(): number {
    if (this.sentTimes.length < 3) return DEFAULT_INTERVAL_MS;
    const deltas = this.sentTimes
      .slice(1)
      .map((t, i) => t - this.sentTimes[i])
      .filter((d) => d > 0)
      .sort((a, b) => a - b);
    return deltas.length ? Math.min(1000, Math.max(50, deltas[deltas.length >> 1])) : DEFAULT_INTERVAL_MS;
  }

  private scheduleTicks(): void {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), this.intervalMs());
  }

  private tick(): void {
    if (this.buffer.size === 0) return; // starved: freeze frame, keep ticking
    const seqs = [...this.buffer.keys()].sort((a, b) => a - b);
    // backed up: jump to newest, drop the rest
    const pick = this.buffer.size >= CATCHUP_THRESHOLD ? seqs[seqs.length - 1] : seqs[0];
    const frame = this.buffer.get(pick)!;
    for (const s of seqs) if (s <= pick) this.buffer.delete(s);
    this.lastRendered = pick;
    this.render(frame);
  }

  stop(): void {
    clearInterval(this.timer);
    this.buffer.clear();
  }
}
