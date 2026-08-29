// Preset thumbnails: a bold pixel-art cat, drawn at the preset's real
// resolution and pushed through the real codec — so each tile is an honest
// sample of that quality. Heavy outlines keep the silhouette readable at every
// size, while the fine detail (whiskers, stripes, slit pupils) survives at
// 128x128, thickens at 90x90 and breaks up at 45x45. That contrast is the point.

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

  const FUR = "#f0932b";
  const FUR_DARK = "#9c520d";
  const CREAM = "#fdf1d8";
  const INK = "#150f09";
  const PINK = "#ff8fa3";
  const EYE = "#8fe04a";

  // flat backdrop
  r(0, 0, 1, 1, "#1d3350");

  // chest, outlined
  e(0.5, 1.12, 0.4, 0.28, INK);
  e(0.5, 1.13, 0.35, 0.25, FUR);
  e(0.5, 1.16, 0.16, 0.22, CREAM);

  // ears: big triangles, ink first so they carry an outline
  tri(
    [
      [0.1, 0.5],
      [0.2, 0.02],
      [0.56, 0.3],
    ],
    INK,
  );
  tri(
    [
      [0.9, 0.5],
      [0.8, 0.02],
      [0.44, 0.3],
    ],
    INK,
  );
  tri(
    [
      [0.16, 0.45],
      [0.235, 0.11],
      [0.5, 0.31],
    ],
    FUR,
  );
  tri(
    [
      [0.84, 0.45],
      [0.765, 0.11],
      [0.5, 0.31],
    ],
    FUR,
  );
  tri(
    [
      [0.225, 0.39],
      [0.27, 0.19],
      [0.43, 0.33],
    ],
    PINK,
  );
  tri(
    [
      [0.775, 0.39],
      [0.73, 0.19],
      [0.57, 0.33],
    ],
    PINK,
  );

  // head
  e(0.5, 0.55, 0.4, 0.35, INK);
  e(0.5, 0.55, 0.365, 0.315, FUR);

  // forehead tabby marks: fat bars, not hairlines
  r(0.465, 0.26, 0.07, 0.12, FUR_DARK);
  r(0.375, 0.29, 0.055, 0.09, FUR_DARK);
  r(0.57, 0.29, 0.055, 0.09, FUR_DARK);

  // eyes: wide, heavy-lidded, slit pupils
  e(0.335, 0.52, 0.125, 0.105, INK);
  e(0.665, 0.52, 0.125, 0.105, INK);
  e(0.335, 0.525, 0.1, 0.082, EYE);
  e(0.665, 0.525, 0.1, 0.082, EYE);
  r(0.32, 0.45, 0.03, 0.155, INK);
  r(0.65, 0.45, 0.03, 0.155, INK);
  r(0.28, 0.475, 0.028, 0.028, "#ffffff");
  r(0.61, 0.475, 0.028, 0.028, "#ffffff");

  // muzzle and nose
  e(0.415, 0.735, 0.115, 0.075, INK);
  e(0.585, 0.735, 0.115, 0.075, INK);
  e(0.415, 0.73, 0.098, 0.062, CREAM);
  e(0.585, 0.73, 0.098, 0.062, CREAM);
  tri(
    [
      [0.435, 0.645],
      [0.565, 0.645],
      [0.5, 0.715],
    ],
    INK,
  );
  tri(
    [
      [0.452, 0.658],
      [0.548, 0.658],
      [0.5, 0.702],
    ],
    PINK,
  );
  r(0.489, 0.705, 0.022, 0.045, INK);
  r(0.425, 0.745, 0.075, 0.022, INK);
  r(0.5, 0.745, 0.075, 0.022, INK);

  // whiskers — thin enough that 45x45 can't hold them
  r(0.02, 0.665, 0.19, 0.016, CREAM);
  r(0.01, 0.735, 0.2, 0.016, CREAM);
  r(0.03, 0.805, 0.18, 0.016, CREAM);
  r(0.79, 0.665, 0.19, 0.016, CREAM);
  r(0.79, 0.735, 0.2, 0.016, CREAM);
  r(0.79, 0.805, 0.18, 0.016, CREAM);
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
