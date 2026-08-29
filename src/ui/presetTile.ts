// Preset thumbnails: a pixel-art cat, drawn at the preset's real resolution and
// pushed through the real codec — so each tile is an honest sample of that
// quality. The fine detail (whiskers, tabby stripes, slit pupils) survives at
// 128x128, smears at 90x90 and falls apart at 45x45, which is the point.

import { paintToImageData, quantise, type Bpp } from "../chain/codec";

function drawCat(g: CanvasRenderingContext2D, w: number, h: number) {
  const r = (x: number, y: number, rw: number, rh: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(
      Math.round(x * w),
      Math.round(y * h),
      Math.max(1, Math.round(rw * w)),
      Math.max(1, Math.round(rh * h)),
    );
  };
  const e = (cx: number, cy: number, rx: number, ry: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(cx * w, cy * h, rx * w, ry * h, 0, 0, Math.PI * 2);
    g.fill();
  };
  const tri = (pts: [number, number][], color: string) => {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h)));
    g.closePath();
    g.fill();
  };

  const FUR = "#e08a2e";
  const FUR_DARK = "#a85f18";
  const CREAM = "#f7e4c2";
  const INK = "#2a1a0e";
  const PINK = "#f2909e";

  // backdrop
  r(0, 0, 1, 1, "#1f3450");
  e(0.5, 0.62, 0.52, 0.46, "#27436a");

  // chest
  e(0.5, 1.1, 0.4, 0.3, INK);
  e(0.5, 1.11, 0.37, 0.28, FUR);
  e(0.5, 1.13, 0.15, 0.24, CREAM);

  // ears
  tri(
    [
      [0.2, 0.42],
      [0.28, 0.06],
      [0.5, 0.3],
    ],
    INK,
  );
  tri(
    [
      [0.8, 0.42],
      [0.72, 0.06],
      [0.5, 0.3],
    ],
    INK,
  );
  tri(
    [
      [0.24, 0.4],
      [0.3, 0.12],
      [0.46, 0.31],
    ],
    FUR,
  );
  tri(
    [
      [0.76, 0.4],
      [0.7, 0.12],
      [0.54, 0.31],
    ],
    FUR,
  );
  tri(
    [
      [0.29, 0.36],
      [0.32, 0.19],
      [0.42, 0.32],
    ],
    PINK,
  );
  tri(
    [
      [0.71, 0.36],
      [0.68, 0.19],
      [0.58, 0.32],
    ],
    PINK,
  );

  // head
  e(0.5, 0.53, 0.33, 0.29, INK);
  e(0.5, 0.53, 0.31, 0.27, FUR);

  // tabby stripes — the first detail to go at low resolution
  r(0.47, 0.28, 0.025, 0.09, FUR_DARK);
  r(0.53, 0.28, 0.025, 0.09, FUR_DARK);
  r(0.41, 0.3, 0.02, 0.06, FUR_DARK);
  r(0.59, 0.3, 0.02, 0.06, FUR_DARK);
  r(0.2, 0.5, 0.09, 0.018, FUR_DARK);
  r(0.71, 0.5, 0.09, 0.018, FUR_DARK);
  r(0.21, 0.56, 0.08, 0.018, FUR_DARK);
  r(0.71, 0.56, 0.08, 0.018, FUR_DARK);

  // eyes: green almonds with slit pupils
  e(0.35, 0.5, 0.085, 0.075, INK);
  e(0.65, 0.5, 0.085, 0.075, INK);
  e(0.35, 0.5, 0.072, 0.062, "#8fd14a");
  e(0.65, 0.5, 0.072, 0.062, "#8fd14a");
  r(0.339, 0.445, 0.022, 0.115, "#20180f");
  r(0.639, 0.445, 0.022, 0.115, "#20180f");
  r(0.316, 0.462, 0.016, 0.016, "#ffffff");
  r(0.616, 0.462, 0.016, 0.016, "#ffffff");

  // muzzle, nose, mouth
  e(0.43, 0.685, 0.09, 0.065, CREAM);
  e(0.57, 0.685, 0.09, 0.065, CREAM);
  tri(
    [
      [0.45, 0.615],
      [0.55, 0.615],
      [0.5, 0.665],
    ],
    PINK,
  );
  r(0.495, 0.66, 0.012, 0.035, INK);
  r(0.44, 0.69, 0.06, 0.014, INK);
  r(0.5, 0.69, 0.06, 0.014, INK);

  // whiskers — only 128x128 keeps all six
  r(0.06, 0.64, 0.17, 0.012, CREAM);
  r(0.05, 0.7, 0.18, 0.012, CREAM);
  r(0.07, 0.76, 0.16, 0.012, CREAM);
  r(0.77, 0.64, 0.17, 0.012, CREAM);
  r(0.77, 0.7, 0.18, 0.012, CREAM);
  r(0.77, 0.76, 0.16, 0.012, CREAM);
}

/** Draws the sprite at (width x height), quantised to bpp, into `canvas`. */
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
  drawCat(g, width, height);

  const payload = quantise(g.getImageData(0, 0, width, height).data, width, height, bpp);

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(width, height);
  paintToImageData(payload, width, height, bpp, img);
  ctx.putImageData(img, 0, 0);
}
