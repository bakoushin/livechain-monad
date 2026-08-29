import { useEffect, useRef, useState } from "react";
import type { FrameLog } from "../chain/frameLog";
import { JitterBuffer } from "../watch/jitterBuffer";
import { subscribeFrames, useRegistry } from "../watch/registry";
import { paintFrame } from "./paint";

export function Player({ streamKey, onClose }: { streamKey: string; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const entry = useRegistry((s) => s.streams[streamKey]);
  const metaRef = useRef(entry?.meta);
  metaRef.current = entry?.meta;
  const [lag, setLag] = useState<number | null>(null);
  const [seq, setSeq] = useState<number | null>(null);

  useEffect(() => {
    const buffer = new JitterBuffer((frame: FrameLog) => {
      if (canvasRef.current) paintFrame(canvasRef.current, frame, metaRef.current);
      setSeq(frame.seq);
      setLag(Date.now() - frame.sentAtMs);
    });
    // seed with the thumbnail frame so the player isn't black while buffering
    const seed = useRegistry.getState().streams[streamKey]?.lastFrame;
    if (seed) buffer.push(seed);
    const unsub = subscribeFrames(streamKey, (f) => buffer.push(f));
    return () => {
      unsub();
      buffer.stop();
    };
  }, [streamKey]);

  const gone = !entry;
  return (
    <div className="player">
      <div className="player-head">
        <strong>{entry?.meta?.name || "unidentified stream"}</strong>
        {entry?.meta && <span className="tile-sub">by {entry.meta.owner}</span>}
        <button className="ghost" onClick={onClose}>
          ✕ close
        </button>
      </div>
      <canvas ref={canvasRef} className="pixelated player-canvas" />
      <div className="player-stats">
        {gone ? (
          <span className="warn">stream ended</span>
        ) : (
          <>
            <span>seq {seq ?? "…"}</span>
            <span>
              latency ≈ {lag === null ? "…" : `${(lag / 1000).toFixed(2)} s`}{" "}
              <em>(sender clock + jitter hold)</em>
            </span>
          </>
        )}
      </div>
    </div>
  );
}
