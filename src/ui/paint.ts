// Shared canvas painter: frame payload -> canvas pixels. Used by the grid
// thumbnails, the player, and the broadcaster's "as viewers see it" pane.

import { guessSquareSide, paintToImageData, type Bpp } from "../chain/codec";
import type { FrameLog } from "../chain/frameLog";
import type { StreamMetaLog } from "../chain/frameLog";

export function paintFrame(
  canvas: HTMLCanvasElement,
  frame: FrameLog,
  meta: StreamMetaLog | undefined,
): void {
  let w: number, h: number, bpp: Bpp;
  if (meta && (meta.bpp === 4 || meta.bpp === 8)) {
    w = meta.width;
    h = meta.height;
    bpp = meta.bpp as Bpp;
  } else {
    // meta not seen yet: assume a 4bpp square
    w = h = guessSquareSide(frame.payload.length);
    bpp = 4;
  }
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(w, h);
  paintToImageData(frame.payload, w, h, bpp, img);
  ctx.putImageData(img, 0, 0);
}
