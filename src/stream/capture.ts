// Webcam capture: getUserMedia -> center-crop square -> downscale to the
// preset resolution -> quantise/pack via the shared codec. Runs on the main
// thread (getUserMedia needs a live <video>); the capture timer degrades in
// hidden tabs, which the broadcaster surfaces honestly in the UI.

import { quantise, type Bpp } from "../chain/codec";

export interface CaptureHandle {
  stop: () => void;
  stream: MediaStream;
}

export async function startCapture(
  video: HTMLVideoElement,
  opts: {
    width: number;
    height: number;
    bpp: Bpp;
    fps: number;
    onFrame: (payload: Uint8Array) => void;
  },
): Promise<CaptureHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
    audio: false,
  });
  video.srcObject = stream;
  video.muted = true;
  await video.play();

  const canvas = document.createElement("canvas");
  canvas.width = opts.width;
  canvas.height = opts.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  const timer = setInterval(() => {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return;
    const side = Math.min(vw, vh);
    ctx.drawImage(
      video,
      (vw - side) / 2,
      (vh - side) / 2,
      side,
      side,
      0,
      0,
      opts.width,
      opts.height,
    );
    const img = ctx.getImageData(0, 0, opts.width, opts.height);
    opts.onFrame(quantise(img.data, opts.width, opts.height, opts.bpp));
  }, 1000 / opts.fps);

  return {
    stream,
    stop: () => {
      clearInterval(timer);
      for (const track of stream.getTracks()) track.stop();
      video.srcObject = null;
    },
  };
}
