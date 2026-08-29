// Preset thumbnails: one smug, hand-drawn cat, redrawn at the preset's real
// resolution and pushed through the real codec — so each tile is an honest
// sample of that quality. The mark is a wobbly ink silhouette with a fur inset
// (the gap between them *is* the keyline), a half-lidded side-eye and a lopsided
// smirk. Every coordinate is hardcoded, so the drawing is byte-identical on
// every call. The only hairlines are the whiskers: crisp at 128x128, soft at
// 90x90, shredded at 45x45. That contrast is the point of the tiles.

import { paintToImageData, quantise, type Bpp } from "../chain/codec";

function drawCat(g: CanvasRenderingContext2D, w: number, h: number) {
  const INK = "#121016"; // near-black ink    luma 17  -> grey level 1
  const BG = "#24688a"; // flat teal ground   luma 88  -> grey level 5
  const NOSE = "#e8467d"; // one small pink    luma 125 -> grey level 7
  const FUR = "#f0932b"; // one fur colour     luma 163 -> grey level 10
  const EYE = "#e6ff70"; // single accent      luma 231 -> grey level 14

  // The whole character is authored upright and then cocked by TILT about the
  // head centre, so head, ears and every feature lean together.
  const TILT = -0.1;
  const CT = Math.cos(TILT);
  const ST = Math.sin(TILT);
  const px = (x: number, y: number): [number, number] => {
    const dx = x - 0.5;
    const dy = y - 0.58;
    return [(0.5 + dx * CT - dy * ST) * w, (0.58 + dx * ST + dy * CT) * h];
  };
  const M = (x: number, y: number) => {
    const p = px(x, y);
    g.moveTo(p[0], p[1]);
  };
  const L = (x: number, y: number) => {
    const p = px(x, y);
    g.lineTo(p[0], p[1]);
  };
  const Q = (cx: number, cy: number, x: number, y: number) => {
    const c = px(cx, cy);
    const p = px(x, y);
    g.quadraticCurveTo(c[0], c[1], p[0], p[1]);
  };
  // Polyline in ink-ish marker: weight is a fraction of h, so thin marks go
  // sub-pixel at 45x45 and stay crisp at 128x128.
  const mark = (t: number, color: string, pts: [number, number][]) => {
    g.strokeStyle = color;
    g.lineWidth = t * h;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) M(pts[i][0], pts[i][1]);
      else L(pts[i][0], pts[i][1]);
    }
    g.stroke();
  };
  const blob = (cx: number, cy: number, rx: number, ry: number, rot: number, color: string) => {
    const p = px(cx, cy);
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(p[0], p[1], rx * w, ry * h, rot + TILT, 0, Math.PI * 2);
    g.fill();
  };

  // Head + ears as ONE closed hand-drawn contour: [x, y, sharpCorner, keyline].
  // Smooth points are hit as quadratics through their midpoints, sharp ones as
  // straight corners — that's what keeps the ear tips pointy while the jaw stays
  // lumpy. Left ear is tall and upright, right ear is smaller with a flopped
  // tip, the jaw wobbles in and out, and the 4th number pushes the fur further
  // from that point so the keyline fattens and thins like a marker line.
  const HEAD: [number, number, number, number][] = [
    [0.1, 0.618, 0, 1.25], // left cheek
    [0.126, 0.47, 0, 0.7], // left temple
    [0.1, 0.395, 1, 1.0], // big ear, outer base
    [0.212, 0.075, 1, 1.35], // big ear, tip
    [0.4, 0.262, 1, 0.8], // big ear, inner base
    [0.512, 0.315, 0, 1.15], // dip between the ears
    [0.62, 0.25, 1, 0.75], // bent ear, inner base
    [0.79, 0.078, 1, 0.85], // bent ear, where it folds over
    [0.898, 0.163, 1, 0.9], // bent ear, flopped tip
    [0.872, 0.408, 1, 0.7], // bent ear, outer base
    [0.902, 0.542, 0, 0.85], // right cheek
    [0.908, 0.688, 0, 1.3],
    [0.782, 0.845, 0, 0.75], // jaw
    [0.688, 0.958, 0, 1.25],
    [0.472, 0.915, 0, 0.8], // chin
    [0.345, 0.938, 0, 1.2],
    [0.168, 0.826, 0, 0.75],
    [0.138, 0.732, 0, 1.1],
  ];
  // The same contour pulled toward the head centre: k=1 is the ink silhouette,
  // k<1 the fur inside it, and the gap between them is the keyline.
  const contour = (k: number) => {
    const n = HEAD.length;
    const s = (i: number): [number, number] => {
      const kk = 1 - (1 - k) * HEAD[i][3];
      return [0.5 + (HEAD[i][0] - 0.5) * kk, 0.58 + (HEAD[i][1] - 0.58) * kk];
    };
    const anchor = (i: number): [number, number] => {
      if (HEAD[i][2]) return s(i);
      const a = s(i);
      const b = s((i + 1) % n);
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    };
    g.beginPath();
    const start = anchor(n - 1);
    M(start[0], start[1]);
    for (let i = 0; i < n; i++) {
      const p = s(i);
      if (HEAD[i][2]) {
        L(p[0], p[1]);
      } else {
        const a = anchor(i);
        Q(p[0], p[1], a[0], a[1]);
      }
    }
    g.closePath();
  };

  // 1. flat ground
  g.fillStyle = BG;
  g.fillRect(0, 0, w, h);
  // 2. ink silhouette
  contour(1);
  g.fillStyle = INK;
  g.fill();
  // 3. fur inset — the sliver left over is the keyline
  contour(0.905);
  g.fillStyle = FUR;
  g.fill();
  // 4-6. strokes that run on past the ear tips and cross, the way a marker
  // sketch overshoots a corner
  mark(0.024, INK, [
    [0.32, 0.19],
    [0.187, 0.05],
  ]);
  mark(0.024, INK, [
    [0.145, 0.29],
    [0.225, 0.037],
  ]);
  mark(0.02, INK, [
    [0.845, 0.118],
    [0.928, 0.19],
  ]);

  // 7-8. eyes: fat accent discs, not the same size, both tipped a little
  blob(0.335, 0.545, 0.135, 0.125, 0.2, EYE);
  blob(0.675, 0.52, 0.115, 0.108, -0.15, EYE);
  // 9-10. pupils shoved outward and down — the side-eye
  blob(0.372, 0.557, 0.088, 0.088, 0.2, INK);
  blob(0.708, 0.532, 0.074, 0.076, -0.15, INK);
  // 11-12. half-lids: fur crops the top of each eye, then a fat lash line lands
  // on the cut. The right lid hangs lower, so that eye is the squinty one.
  const lid = (x1: number, y1: number, x2: number, y2: number, ov: number) => {
    const dx = (x2 - x1) * ov;
    const dy = (y2 - y1) * ov;
    g.fillStyle = FUR;
    g.beginPath();
    M(x1 - dx, y1 - dy);
    L(x2 + dx, y2 + dy);
    L(x2 + dx, y2 + dy - 0.13);
    L(x1 - dx, y1 - dy - 0.13);
    g.closePath();
    g.fill();
    mark(0.03, INK, [
      [x1, y1],
      [x2, y2],
    ]);
  };
  lid(0.215, 0.487, 0.465, 0.523, 0.18);
  lid(0.565, 0.535, 0.775, 0.487, 0.17);
  // 13. one brow up, because of course
  mark(0.028, INK, [
    [0.605, 0.398],
    [0.778, 0.365],
  ]);

  // 14. crooked pink nose
  g.fillStyle = NOSE;
  g.beginPath();
  M(0.442, 0.688);
  L(0.562, 0.7);
  Q(0.532, 0.752, 0.487, 0.765);
  g.closePath();
  g.fill();
  // 15. the smirk: one long curve that hooks up on one side only
  g.strokeStyle = INK;
  g.lineWidth = 0.036 * h;
  g.lineCap = "round";
  g.beginPath();
  M(0.415, 0.775);
  Q(0.495, 0.815, 0.575, 0.808);
  Q(0.685, 0.798, 0.7, 0.72);
  g.stroke();

  // 16-20. whiskers — the only hairlines in the mark, three left, two right
  const WHISK: [number, number, number, number][] = [
    [0.235, 0.755, 0.015, 0.7],
    [0.245, 0.805, 0.012, 0.8],
    [0.25, 0.848, 0.035, 0.918],
    [0.775, 0.745, 0.985, 0.69],
    [0.762, 0.795, 0.972, 0.845],
  ];
  for (let i = 0; i < WHISK.length; i++) {
    mark(0.014, INK, [
      [WHISK[i][0], WHISK[i][1]],
      [WHISK[i][2], WHISK[i][3]],
    ]);
  }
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
