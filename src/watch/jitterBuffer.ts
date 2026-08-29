// Per-player jitter buffer.
//
// Frames do not arrive at the rate they were sent: a block carries everything
// that landed in its ~400 ms, so a 25 fps stream arrives as bursts of ~10.
// The buffer's whole job is to turn that back into an even cadence, which
// means every threshold here has to scale with the stream's own frame rate —
// a fixed "jump ahead once 4 are buffered" would throw away 9 frames out of
// every 10 at 25 fps and play the stream back at one frame per block.
//
// Rate is inferred from the sender's own clock (sentAtMs deltas), so it needs
// no metadata and follows a sender that changes quality mid-stream.

import type { FrameLog } from "../chain/frameLog";

const DEFAULT_INTERVAL_MS = 333;
// how much video to hold before starting, and how much backlog is too much
const START_SECONDS = 0.5;
const CATCHUP_SECONDS = 1.2;
const MIN_START = 2;
const MIN_CATCHUP = 4;

export class JitterBuffer {
  private buffer = new Map<number, FrameLog>();
  private lastRendered = -1;
  private sentTimes: number[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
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
    if (this.sentTimes.length > 12) this.sentTimes.shift();
    if (!this.startedRendering && this.buffer.size >= this.startThreshold()) {
      this.startedRendering = true;
      this.scheduleNext(0);
    }
  }

  /** Median inter-frame gap on the sender's clock. */
  private intervalMs(): number {
    if (this.sentTimes.length < 3) return DEFAULT_INTERVAL_MS;
    const deltas = this.sentTimes
      .slice(1)
      .map((t, i) => t - this.sentTimes[i])
      .filter((d) => d > 0)
      .sort((a, b) => a - b);
    return deltas.length
      ? Math.min(1000, Math.max(20, deltas[deltas.length >> 1]))
      : DEFAULT_INTERVAL_MS;
  }

  private fps(): number {
    return 1000 / this.intervalMs();
  }

  private startThreshold(): number {
    return Math.max(MIN_START, Math.round(this.fps() * START_SECONDS));
  }

  private catchupThreshold(): number {
    return Math.max(MIN_CATCHUP, Math.round(this.fps() * CATCHUP_SECONDS));
  }

  // self-rescheduling so the cadence follows the inferred rate: the first
  // frames arrive before there are enough samples to know it
  private scheduleNext(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.tick();
      this.scheduleNext(this.intervalMs());
    }, delay);
  }

  private tick(): void {
    if (this.buffer.size === 0) return; // starved: freeze frame, keep ticking
    const seqs = [...this.buffer.keys()].sort((a, b) => a - b);
    // more than CATCHUP_SECONDS of video queued: skip ahead, latency beats
    // completeness on a live stream
    const pick = this.buffer.size >= this.catchupThreshold() ? seqs[seqs.length - 1] : seqs[0];
    const frame = this.buffer.get(pick)!;
    for (const s of seqs) if (s <= pick) this.buffer.delete(s);
    this.lastRendered = pick;
    this.render(frame);
  }

  stop(): void {
    clearTimeout(this.timer);
    this.buffer.clear();
  }
}
