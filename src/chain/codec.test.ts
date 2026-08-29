import { describe, expect, it } from "vitest";
import { guessSquareSide, paintToImageData, payloadBytes, quantise } from "./codec";

// node lacks ImageData; a minimal stand-in is enough for the codec.
function imageData(w: number, h: number): ImageData {
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } as ImageData;
}

function flatRgba(w: number, h: number, r: number, g: number, b: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) d.set([r, g, b, 255], p * 4);
  return d;
}

describe("4bpp grayscale", () => {
  it("round-trips palette-exact grays exactly", () => {
    for (const level of [0, 1, 7, 8, 15]) {
      const gray = level * 17;
      const rgba = flatRgba(4, 4, gray, gray, gray);
      const packed = quantise(rgba, 4, 4, 4);
      expect(packed.length).toBe(8);
      const img = imageData(4, 4);
      paintToImageData(packed, 4, 4, 4, img);
      for (let p = 0; p < 16; p++) {
        expect(img.data[p * 4]).toBe(gray);
        expect(img.data[p * 4 + 3]).toBe(255);
      }
    }
  });

  it("pads the trailing low nibble with zero on odd pixel counts", () => {
    const rgba = flatRgba(3, 3, 255, 255, 255); // 9 px -> 5 bytes
    const packed = quantise(rgba, 3, 3, 4);
    expect(packed.length).toBe(5);
    expect(packed[4] >> 4).toBe(15); // 9th pixel, high nibble
    expect(packed[4] & 15).toBe(0); // padding
  });

  it("packs high-nibble-first", () => {
    // pixel 0 white, pixel 1 black
    const rgba = flatRgba(2, 1, 0, 0, 0);
    rgba.set([255, 255, 255, 255], 0);
    const packed = quantise(rgba, 2, 1, 4);
    expect(packed[0]).toBe(0xf0);
  });

  it("dithers a mid-gray into neighbouring levels only", () => {
    const rgba = flatRgba(8, 8, 127, 127, 127); // 127/17 ≈ 7.47, between levels
    const packed = quantise(rgba, 8, 8, 4);
    const levels = new Set<number>();
    for (let p = 0; p < 64; p++) {
      levels.add((p & 1) === 0 ? packed[p >> 1] >> 4 : packed[p >> 1] & 15);
    }
    for (const l of levels) expect([6, 7, 8]).toContain(l);
    expect(levels.size).toBeGreaterThan(1); // dithering actually happened
  });
});

describe("8bpp RGB332", () => {
  it("round-trips black and white exactly, mid-levels within one dither step", () => {
    // endpoints clamp, so they survive dithering exactly
    for (const [r, g, b] of [
      [0, 0, 0],
      [255, 255, 255],
    ]) {
      const packed = quantise(flatRgba(4, 4, r, g, b), 4, 4, 8);
      const img = imageData(4, 4);
      paintToImageData(packed, 4, 4, 8, img);
      for (let p = 0; p < 16; p++) {
        expect([img.data[p * 4], img.data[p * 4 + 1], img.data[p * 4 + 2]]).toEqual([r, g, b]);
      }
    }
    // dithering may push a palette-exact mid-level to a neighbour — never further
    const r = Math.round((3 * 255) / 7);
    const packed = quantise(flatRgba(4, 4, r, r, 0), 4, 4, 8);
    const img = imageData(4, 4);
    paintToImageData(packed, 4, 4, 8, img);
    for (let p = 0; p < 16; p++) {
      expect(Math.abs(img.data[p * 4] - r)).toBeLessThanOrEqual(Math.ceil(255 / 7));
    }
  });

  it("payload is one byte per pixel", () => {
    expect(quantise(flatRgba(5, 3, 9, 9, 9), 5, 3, 8).length).toBe(15);
  });
});

describe("sizes", () => {
  it("matches the preset payload sizes from the study", () => {
    expect(payloadBytes(45, 45, 4)).toBe(1013);
    expect(payloadBytes(90, 90, 4)).toBe(4050);
    expect(payloadBytes(128, 128, 4)).toBe(8192);
    expect(payloadBytes(90, 90, 8)).toBe(8100);
  });

  it("guesses a square side for meta-less 4bpp streams", () => {
    expect(guessSquareSide(1013)).toBe(45);
    expect(guessSquareSide(8192)).toBe(128);
  });
});
