// Preset thumbnails: an invented sprite face in the style of an early-90s
// status-bar portrait, drawn at the preset's real resolution and pushed through
// the real codec — so each tile shows exactly what that quality looks like on
// chain: chunkier at 45x45, dithered greys at 4bpp, RGB332 hues at 8bpp.

import { paintToImageData, quantise, type Bpp } from "../chain/codec";

function drawFace(g: CanvasRenderingContext2D, w: number, h: number) {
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

  const SKIN = "#f0c091";
  const SHADE = "#cf9265";
  const INK = "#1c1610";
  const HAIR = "#7a4a22";

  // panel
  r(0, 0, 1, 1, "#4e5a75");
  r(0, 0, 1, 0.04, "#2a3247");
  r(0, 0.96, 1, 0.04, "#2a3247");

  // shoulders in a dark uniform
  e(0.5, 1.04, 0.44, 0.32, INK);
  e(0.5, 1.05, 0.41, 0.3, "#25457a");
  r(0.45, 0.78, 0.1, 0.14, "#16233b"); // collar opening

  // neck
  r(0.42, 0.6, 0.16, 0.22, INK);
  r(0.435, 0.6, 0.13, 0.21, SHADE);

  // head
  e(0.5, 0.46, 0.26, 0.31, INK);
  e(0.5, 0.46, 0.24, 0.29, SKIN);
  e(0.262, 0.5, 0.035, 0.055, SKIN); // ears
  e(0.738, 0.5, 0.035, 0.055, SKIN);

  // hair: a cap laid over the top of the head
  e(0.5, 0.33, 0.258, 0.245, HAIR);
  e(0.5, 0.53, 0.235, 0.25, SKIN);
  r(0.26, 0.36, 0.045, 0.13, HAIR); // sideburns
  r(0.695, 0.36, 0.045, 0.13, HAIR);

  // brow line, low and heavy
  r(0.335, 0.4, 0.13, 0.04, "#4a2c12");
  r(0.535, 0.4, 0.13, 0.04, "#4a2c12");

  // eyes
  e(0.4, 0.465, 0.055, 0.042, "#f2f2f2");
  e(0.6, 0.465, 0.055, 0.042, "#f2f2f2");
  e(0.405, 0.47, 0.026, 0.03, "#1b2438");
  e(0.595, 0.47, 0.026, 0.03, "#1b2438");

  // nose and its shadow
  e(0.5, 0.555, 0.042, 0.055, SHADE);
  r(0.465, 0.585, 0.018, 0.016, "#8d5c39");
  r(0.517, 0.585, 0.018, 0.016, "#8d5c39");

  // a grin with teeth
  r(0.4, 0.635, 0.2, 0.05, "#5e2a1e");
  r(0.42, 0.638, 0.16, 0.018, "#efe6d8");

  // cheeks and a shadow under the jaw
  e(0.315, 0.55, 0.045, 0.05, SHADE);
  e(0.685, 0.55, 0.045, 0.05, SHADE);
  e(0.5, 0.735, 0.13, 0.03, SHADE);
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
  drawFace(g, width, height);

  const payload = quantise(g.getImageData(0, 0, width, height).data, width, height, bpp);

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(width, height);
  paintToImageData(payload, width, height, bpp, img);
  ctx.putImageData(img, 0, 0);
}
