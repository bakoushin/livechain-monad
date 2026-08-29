// Pixel codec — an app-level convention keyed off StreamMeta.bpp.
// The chain sees opaque bytes; broadcaster and viewer must agree byte-for-byte,
// so both directions live in this one file.
//
//   bpp=4 : 16-level grayscale, 4×4 Bayer ordered dithering,
//           packed high-nibble-first, trailing low nibble zero-padded.
//   bpp=8 : RGB332 color (3 bits red, 3 green, 2 blue), per-channel dithering.

export type Bpp = 4 | 8;

// Classic 4×4 Bayer threshold matrix, values 0..15.
const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export function payloadBytes(width: number, height: number, bpp: Bpp): number {
  const px = width * height;
  return bpp === 4 ? Math.ceil(px / 2) : px;
}

function clamp(v: number, max: number): number {
  return v < 0 ? 0 : v > max ? max : v;
}

// rgba: ImageData.data (RGBA, w*h*4). Returns the packed payload.
export function quantise(rgba: Uint8ClampedArray, width: number, height: number, bpp: Bpp): Uint8Array {
  return bpp === 4 ? quantise4(rgba, width, height) : quantise8(rgba, width, height);
}

function quantise4(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const out = new Uint8Array(Math.ceil((width * height) / 2));
  for (let y = 0; y < height; y++) {
    const row = BAYER4[y & 3];
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const luma = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      const dither = (row[x & 3] / 16 - 0.5) * 16;
      const level = clamp(Math.round((luma + dither) / 17), 15);
      const p = y * width + x;
      if ((p & 1) === 0) out[p >> 1] = level << 4;
      else out[p >> 1] |= level;
    }
  }
  return out;
}

function quantise8(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = BAYER4[y & 3];
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const d = row[x & 3] / 16 - 0.5;
      const r = clamp(Math.round((rgba[i] + d * (255 / 7)) * 7 / 255), 7);
      const g = clamp(Math.round((rgba[i + 1] + d * (255 / 7)) * 7 / 255), 7);
      const b = clamp(Math.round((rgba[i + 2] + d * (255 / 3)) * 3 / 255), 3);
      out[y * width + x] = (r << 5) | (g << 2) | b;
    }
  }
  return out;
}

// Dequant LUTs: value -> RGBA, same paint shape as the study's spike.
const LUT_GRAY16 = buildGray16();
const LUT_RGB332 = buildRgb332();

function buildGray16(): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(16 * 4);
  for (let v = 0; v < 16; v++) {
    const g = v * 17; // 0..15 -> 0..255 exactly
    lut[v * 4] = g;
    lut[v * 4 + 1] = g;
    lut[v * 4 + 2] = g;
    lut[v * 4 + 3] = 255;
  }
  return lut;
}

function buildRgb332(): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 4);
  for (let v = 0; v < 256; v++) {
    lut[v * 4] = Math.round(((v >> 5) & 7) * 255 / 7);
    lut[v * 4 + 1] = Math.round(((v >> 2) & 7) * 255 / 7);
    lut[v * 4 + 2] = Math.round((v & 3) * 255 / 3);
    lut[v * 4 + 3] = 255;
  }
  return lut;
}

// Paint a packed payload into an ImageData of exactly width×height.
// Tolerates short payloads (leaves the tail black).
export function paintToImageData(payload: Uint8Array, width: number, height: number, bpp: Bpp, img: ImageData): void {
  const out = img.data;
  const px = width * height;
  if (bpp === 4) {
    const n = Math.min(px, payload.length * 2);
    for (let p = 0; p < n; p++) {
      const byte = payload[p >> 1];
      const level = (p & 1) === 0 ? byte >> 4 : byte & 15;
      out.set(LUT_GRAY16.subarray(level * 4, level * 4 + 4), p * 4);
    }
  } else {
    const n = Math.min(px, payload.length);
    for (let p = 0; p < n; p++) {
      const v = payload[p];
      out.set(LUT_RGB332.subarray(v * 4, v * 4 + 4), p * 4);
    }
  }
}

// For meta-less streams: guess a square edge from the payload size (assume 4bpp).
export function guessSquareSide(byteLen: number): number {
  return Math.max(1, Math.floor(Math.sqrt(byteLen * 2)));
}
