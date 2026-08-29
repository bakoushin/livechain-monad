import { useEffect, useRef } from "react";
import { useRegistry, type StreamEntry } from "../watch/registry";
import { paintFrame } from "./paint";

function shortAddr(a: string): string {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

function Tile({ entry, onOpen }: { entry: StreamEntry; onOpen: (id: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastPaintRef = useRef(0);

  // thumbnails repaint at most 1 fps so a busy grid stays cheap
  useEffect(() => {
    if (!entry.lastFrame || !canvasRef.current) return;
    const now = Date.now();
    if (now - lastPaintRef.current < 1000) return;
    lastPaintRef.current = now;
    paintFrame(canvasRef.current, entry.lastFrame, entry.meta);
  }, [entry.lastFrame, entry.meta]);

  const name = entry.meta?.name || "unidentified stream";
  const dims = entry.meta ? `${entry.meta.width}×${entry.meta.height}` : "?";
  return (
    <button className="tile" onClick={() => onOpen(entry.id)}>
      <canvas ref={canvasRef} className="pixelated" />
      <div className="tile-label">
        <span className="tile-name">
          <span className="live-dot" />
          <span className="tile-title">{name}</span>
        </span>
        <span className="tile-sub">
          {dims} · {entry.fpsEstimate ? `${entry.fpsEstimate.toFixed(1)} fps` : "…"}
          {entry.meta ? ` · ${shortAddr(entry.meta.owner)}` : ""}
        </span>
      </div>
    </button>
  );
}

export function StreamGrid({ onOpen }: { onOpen: (id: string) => void }) {
  const streams = useRegistry((s) => s.streams);
  const status = useRegistry((s) => s.status);
  const entries = Object.values(streams).sort((a, b) => b.lastSeenAt - a.lastSeenAt);

  if (entries.length === 0) {
    return (
      <div className="empty-state">
        {status === "live"
          ? "No one is streaming right now. Be the first — go live below."
          : `Connecting to Monad testnet… (${status})`}
      </div>
    );
  }
  return (
    <div className="grid">
      {entries.map((e) => (
        <Tile key={e.id} entry={e} onOpen={onOpen} />
      ))}
    </div>
  );
}
