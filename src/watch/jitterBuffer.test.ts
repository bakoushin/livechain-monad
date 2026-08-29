import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JitterBuffer } from "./jitterBuffer";
import type { FrameLog } from "../chain/frameLog";

function frame(seq: number, sentAtMs: number): FrameLog {
  return { streamId: 1n, seq, sentAtMs, payload: new Uint8Array(4) };
}

/**
 * Frames arrive the way the chain delivers them: everything a block carried,
 * all at once, every 400 ms. The buffer has to hand them back out evenly.
 */
function playFor(fps: number, seconds: number): number {
  let rendered = 0;
  const buf = new JitterBuffer(() => rendered++);
  const blockMs = 400;
  const perBlock = (fps * blockMs) / 1000;
  let seq = 0;
  let sentAt = 0;
  let carry = 0;

  for (let t = 0; t < seconds * 1000; t += blockMs) {
    carry += perBlock;
    const n = Math.floor(carry);
    carry -= n;
    for (let i = 0; i < n; i++) {
      buf.push(frame(seq++, sentAt));
      sentAt += 1000 / fps;
    }
    vi.advanceTimersByTime(blockMs);
  }
  buf.stop();
  return rendered / seconds;
}

describe("JitterBuffer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("plays a 25 fps stream back at ~25 fps despite per-block bursts", () => {
    const achieved = playFor(25, 4);
    // the old fixed catch-up threshold collapsed this to one frame per block
    expect(achieved).toBeGreaterThan(20);
    expect(achieved).toBeLessThanOrEqual(26);
  });

  it("plays a 3 fps stream back at ~3 fps", () => {
    const achieved = playFor(3, 8);
    expect(achieved).toBeGreaterThan(2.4);
    expect(achieved).toBeLessThanOrEqual(3.5);
  });

  it("never renders a frame twice or out of order", () => {
    vi.useFakeTimers();
    const seen: number[] = [];
    const buf = new JitterBuffer((f) => seen.push(f.seq));
    for (let i = 0; i < 40; i++) buf.push(frame(i, i * 40));
    vi.advanceTimersByTime(4000);
    buf.stop();
    expect(seen.length).toBeGreaterThan(0);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("drops frames older than the last rendered one", () => {
    const buf = new JitterBuffer(() => {});
    for (let i = 0; i < 10; i++) buf.push(frame(i, i * 40));
    vi.advanceTimersByTime(2000);
    buf.push(frame(0, 0));
    expect(buf.droppedStale).toBe(1);
    buf.stop();
  });
});
