// Preset thumbnails: a tiny first-person corridor in the 8-bit style of early
// DOS shooters, drawn at the preset's real resolution and pushed through the
// real codec — so each tile shows exactly what that quality looks like on chain.

import { paintToImageData, quantise, type Bpp } from "../chain/codec";

type Rect = (x: number, y: number, w: number, h: number, color: string) => void;

function drawScene(g: CanvasRenderingContext2D, w: number, h: number) {
  const r: Rect = (x, y, rw, rh, color) => {
    g.fillStyle = color;
    g.fillRect(
      Math.round(x * w),
      Math.round(y * h),
      Math.max(1, Math.round(rw * w)),
      Math.max(1, Math.round(rh * h)),
    );
  };
  const poly = (pts: [number, number][], color: string) => {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h)));
    g.closePath();
    g.fill();
  };

  // ceiling and floor meet at the horizon
  r(0, 0, 1, 0.5, "#2f3444");
  r(0, 0.5, 1, 0.5, "#6d5735");

  // side walls converging on the far end of the corridor
  poly(
    [
      [0, 0],
      [0.32, 0.3],
      [0.32, 0.7],
      [0, 1],
    ],
    "#3d4453",
  );
  poly(
    [
      [1, 0],
      [0.68, 0.3],
      [0.68, 0.7],
      [1, 1],
    ],
    "#8f9ab1",
  );

  // far wall with two brick seams
  r(0.32, 0.3, 0.36, 0.4, "#68738a");
  r(0.32, 0.43, 0.36, 0.015, "#4f596b");
  r(0.32, 0.57, 0.36, 0.015, "#4f596b");

  // door, straight out of a 1992 corridor
  r(0.42, 0.4, 0.16, 0.3, "#2b5384");
  r(0.42, 0.4, 0.16, 0.035, "#9cc0e8");
  r(0.4975, 0.4, 0.008, 0.3, "#24486f");
  r(0.44, 0.52, 0.025, 0.035, "#e8c33a");

  // wall torch — the warm hue the colour preset gets to keep
  r(0.78, 0.35, 0.035, 0.11, "#4a3a2a");
  r(0.765, 0.26, 0.06, 0.1, "#ff8c1a");
  r(0.78, 0.235, 0.03, 0.06, "#ffe066");

  // a guard, holding the corridor
  const gx = 0.28;
  r(gx + 0.015, 0.555, 0.06, 0.025, "#33343f");
  r(gx + 0.015, 0.58, 0.06, 0.055, "#e0a878");
  r(gx, 0.635, 0.09, 0.15, "#2f5fa0");
  r(gx + 0.09, 0.67, 0.05, 0.02, "#33343f");
  r(gx, 0.785, 0.035, 0.07, "#23262e");
  r(gx + 0.055, 0.785, 0.035, 0.07, "#23262e");

  // gold on the floor
  r(0.62, 0.85, 0.07, 0.05, "#e8c33a");
  r(0.62, 0.85, 0.07, 0.014, "#fff0a8");
}

/** Draws the scene at (width x height), quantised to bpp, into `canvas`. */
export function renderPresetTile(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  bpp: Bpp,
): void {
  const scene = document.createElement("canvas");
  scene.width = width;
  scene.height = height;
  const g = scene.getContext("2d");
  if (!g) return;
  drawScene(g, width, height);

  const payload = quantise(g.getImageData(0, 0, width, height).data, width, height, bpp);

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(width, height);
  paintToImageData(payload, width, height, bpp, img);
  ctx.putImageData(img, 0, 0);
}
