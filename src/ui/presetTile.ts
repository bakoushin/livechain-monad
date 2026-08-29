// Preset thumbnails: a bold cat icon, drawn at the preset's real resolution and
// pushed through the real codec — so each tile is an honest sample of that
// quality. The mark is deliberately few, fat shapes with a heavy keyline, so the
// silhouette survives every size; the only hairlines are the whiskers, which stay
// crisp at 128x128, soften at 90x90 and break up at 45x45. That contrast is the point.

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
  // Hairline stroke: thickness is a fraction of h, so it lands sub-pixel at
  // 45x45 (antialiased, then dithered to bits) and crisp at 128x128.
  const hair = (x1: number, y1: number, x2: number, y2: number, t: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = t * h;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x1 * w, y1 * h);
    g.lineTo(x2 * w, y2 * h);
    g.stroke();
  };

  const BG = "#1f5d7a"; // flat teal ground
  const FUR = "#f0932b"; // one fur colour
  const INK = "#141014"; // near-black keyline
  const EYE = "#b6f36a"; // single accent
  const NOSE = "#d92662"; // one small pink

  // flat backdrop
  r(0, 0, 1, 1, BG);

  // ears + head as one dark silhouette, then the fur inset — that gap is the keyline
  tri(
    [
      [0.08, 0.42],
      [0.2, 0.03],
      [0.55, 0.3],
    ],
    INK,
  );
  tri(
    [
      [0.92, 0.42],
      [0.8, 0.03],
      [0.45, 0.3],
    ],
    INK,
  );
  e(0.5, 0.56, 0.42, 0.38, INK);
  e(0.5, 0.56, 0.38, 0.34, FUR);
  tri(
    [
      [0.12, 0.4],
      [0.235, 0.13],
      [0.49, 0.305],
    ],
    FUR,
  );
  tri(
    [
      [0.88, 0.4],
      [0.765, 0.13],
      [0.51, 0.305],
    ],
    FUR,
  );

  // eyes: two fat accent discs with slit pupils
  e(0.34, 0.55, 0.105, 0.12, EYE);
  e(0.66, 0.55, 0.105, 0.12, EYE);
  e(0.34, 0.55, 0.042, 0.095, INK);
  e(0.66, 0.55, 0.042, 0.095, INK);

  // nose
  tri(
    [
      [0.435, 0.705],
      [0.565, 0.705],
      [0.5, 0.785],
    ],
    NOSE,
  );

  // whiskers — the only hairlines in the mark
  hair(0.33, 0.7, 0.03, 0.63, 0.014, INK);
  hair(0.33, 0.76, 0.03, 0.8, 0.014, INK);
  hair(0.67, 0.7, 0.97, 0.63, 0.014, INK);
  hair(0.67, 0.76, 0.97, 0.8, 0.014, INK);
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
