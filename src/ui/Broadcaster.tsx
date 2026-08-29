import { useEffect, useRef, useState } from "react";
import { formatEther } from "viem";
import {
  FUNDING_QUICK_PICKS_MON,
  monPerMinute,
  PRESETS,
  type PresetId,
} from "../chain/constants";
import { startCapture, type CaptureHandle } from "../stream/capture";
import {
  connect,
  deriveKey,
  fund,
  ownStreamKey,
  pushFrame,
  startStreaming,
  stopStreaming,
  sweepBack,
  useBroadcaster,
} from "../stream/broadcaster";
import { hasInjectedWallet } from "../wallet/connect";
import { subscribeFrames, useRegistry } from "../watch/registry";
import { paintFrame } from "./paint";
import { useTabHidden } from "./HiddenTabBanner";

function shortAddr(a: string): string {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

function LiveMirror({ streamKey }: { streamKey: string }) {
  // "as viewers see it" — decoded from the real log subscription, not loopback
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    return subscribeFrames(streamKey, (frame) => {
      const meta = useRegistry.getState().streams[streamKey]?.meta;
      if (canvasRef.current) paintFrame(canvasRef.current, frame, meta);
    });
  }, [streamKey]);
  return <canvas ref={canvasRef} className="pixelated cam-pane" />;
}

export function Broadcaster() {
  const state = useBroadcaster();
  const videoRef = useRef<HTMLVideoElement>(null);
  const captureRef = useRef<CaptureHandle | null>(null);
  const [fundAmount, setFundAmount] = useState(2);
  const tabHidden = useTabHidden();

  const preset = PRESETS[state.presetId];
  const costPerMin = monPerMinute(preset);
  const sessionMon = state.sessionBalanceWei ? Number(formatEther(state.sessionBalanceWei)) : 0;
  const runwayMin = costPerMin > 0 ? sessionMon / costPerMin : 0;
  const live = state.phase === "live";

  // capture follows the live phase
  useEffect(() => {
    if (!live || !videoRef.current) return;
    let cancelled = false;
    void startCapture(videoRef.current, {
      width: preset.width,
      height: preset.height,
      bpp: preset.bpp,
      fps: preset.fps,
      onFrame: pushFrame,
    })
      .then((h) => {
        if (cancelled) h.stop();
        else captureRef.current = h;
      })
      .catch((e) => {
        stopStreaming();
        useBroadcaster.setState({ error: `camera: ${(e as Error).message}` });
      });
    return () => {
      cancelled = true;
      captureRef.current?.stop();
      captureRef.current = null;
    };
  }, [live, preset]);

  if (!state.walletAddress) {
    return (
      <div className="empty-state">
        <button
          className="primary"
          disabled={!hasInjectedWallet() || state.phase === "connecting"}
          onClick={() => void connect()}
        >
          {state.phase === "connecting" ? "Connecting…" : "Connect wallet to go live"}
        </button>
        <p>
          Streaming writes each webcam frame to Monad testnet as calldata, signed popup-free by a
          throwaway session key derived from one wallet signature.
        </p>
        {!hasInjectedWallet() && (
          <p className="tile-sub">No injected wallet found — install MetaMask.</p>
        )}
        {state.error && <p className="warn">{state.error}</p>}
      </div>
    );
  }

  // wallet is in, session key is not: the one signature still has to happen
  if (!state.sessionAddress) {
    return (
      <div className="empty-state">
        <button
          className="primary"
          disabled={state.phase === "deriving"}
          onClick={() => void deriveKey()}
        >
          {state.phase === "deriving"
            ? "Check your wallet — sign to continue"
            : "Sign to create your session key"}
        </button>
        <p>
          One signature derives a throwaway session key — deterministic, so the same wallet always
          gets the same key back. It signs frames inside a worker, so streaming needs no further
          popups. Nothing is sent on chain by this step.
        </p>
        {state.error && <p className="warn">{state.error}</p>}
      </div>
    );
  }

  return (
    <div className="broadcaster">
      <div className="session-row">
        <span className="bal-label" title={state.sessionAddress}>
          session key · {shortAddr(state.sessionAddress)}
        </span>
        <strong className={live ? "burning" : undefined}>
          {state.sessionBalanceWei === undefined ? "…" : sessionMon.toFixed(3)} MON
        </strong>
      </div>
      {state.error && <div className="banner warn">{state.error}</div>}
      {state.stopReason && (
        <div className="banner warn">stream auto-stopped ({state.stopReason})</div>
      )}
      {state.sweptMon && (
        <div className="banner ok">
          Returned {Number(state.sweptMon).toFixed(4)} MON to your wallet.
        </div>
      )}
      {live && tabHidden && <span />}
      {state.wasHiddenWhileLive && (
        <div className="banner warn">
          This tab was backgrounded while live — the browser throttled capture, so the achieved
          frame rate dropped below target. Keep the tab visible while streaming.
        </div>
      )}

      {!live && state.phase !== "sweeping" && (
        <div className="controls">
          <label>
            Quality
            <select
              value={state.presetId}
              onChange={(e) =>
                useBroadcaster.setState({ presetId: e.target.value as PresetId })
              }
            >
              {Object.values(PRESETS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} — {monPerMinute(p).toFixed(2)} MON/min
                </option>
              ))}
            </select>
          </label>
          <label>
            Stream name
            <input
              value={state.streamName}
              maxLength={48}
              placeholder="my stream"
              onChange={(e) => useBroadcaster.setState({ streamName: e.target.value })}
            />
          </label>
          <label>
            Spend cap (MON)
            <input
              type="number"
              min={0.1}
              step={0.5}
              value={state.spendCapMon}
              onChange={(e) =>
                useBroadcaster.setState({ spendCapMon: Number(e.target.value) || 0 })
              }
            />
          </label>

          <div className="fund-row">
            <label>
              Top up session key
              <span className="quick-picks">
                {FUNDING_QUICK_PICKS_MON.map((m) => (
                  <button
                    key={m}
                    className={m === fundAmount ? "pick active" : "pick"}
                    onClick={() => setFundAmount(m)}
                  >
                    {m}
                  </button>
                ))}
                <input
                  type="number"
                  min={0.1}
                  step={0.5}
                  value={fundAmount}
                  onChange={(e) => setFundAmount(Number(e.target.value) || 0)}
                />
                MON
              </span>
            </label>
            <button
              className="ghost"
              disabled={state.phase !== "ready" || fundAmount <= 0}
              onClick={() => void fund(fundAmount)}
            >
              {state.phase === "funding"
                ? "Check your wallet…"
                : state.phase === "warming"
                  ? "Warming up (3 blocks)…"
                  : "Fund"}
            </button>
          </div>

          <div className="go-row">
            <span className="tile-sub">
              Session runway at this quality: <strong>{runwayMin.toFixed(1)} min</strong> (
              {costPerMin.toFixed(2)} MON/min burn)
            </span>
            <button
              className="primary"
              disabled={state.phase !== "ready" || runwayMin < 0.5}
              onClick={startStreaming}
            >
              {runwayMin < 0.5 ? "Fund at least ~30 s of runway" : "Go live"}
            </button>
            {sessionMon > 0.02 && (
              <button className="ghost" disabled={state.phase !== "ready"} onClick={sweepBack}>
                Return session funds to wallet
              </button>
            )}
          </div>
        </div>
      )}

      {state.phase === "sweeping" && (
        <div className="empty-state">Waiting 3 quiet blocks, then sweeping funds back…</div>
      )}

      <div className="cam-row" style={{ display: live ? undefined : "none" }}>
        <figure>
          <video ref={videoRef} className="cam-pane" playsInline />
          <figcaption>camera</figcaption>
        </figure>
        <figure>
          {live && ownStreamKey() && <LiveMirror streamKey={ownStreamKey()!} />}
          <figcaption>as viewers see it (decoded from chain logs)</figcaption>
        </figure>
      </div>

      {live && (
        <div className="live-stats">
          <span>
            <strong>{state.achievedFps?.toFixed(1) ?? "…"}</strong> / {preset.fps} fps
          </span>
          <span>
            send→log <strong>{state.latencyMs != null ? `${state.latencyMs} ms` : "…"}</strong>
          </span>
          <span>
            burn <strong>{costPerMin.toFixed(2)} MON/min</strong>
          </span>
          <span>
            runway{" "}
            <strong>
              {state.stats?.runwaySec != null ? `${Math.max(0, state.stats.runwaySec)} s` : "…"}
            </strong>
          </span>
          <span>
            spent{" "}
            <strong>
              {state.stats ? Number(formatEther(BigInt(state.stats.spentWei))).toFixed(3) : "0"}
            </strong>{" "}
            / cap {state.spendCapMon} MON
          </span>
          <span>
            sent {state.stats?.accepted ?? 0} · rejected {state.stats?.rejected ?? 0}
          </span>
          <button className="stop" onClick={stopStreaming}>
            ■ Stop
          </button>
        </div>
      )}
    </div>
  );
}
