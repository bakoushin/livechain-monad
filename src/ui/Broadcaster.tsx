import { useEffect, useRef, useState } from "react";
import { formatEther } from "viem";
import { monPerMinute, PRESETS, type PresetId } from "../chain/constants";
import { startCapture, type CaptureHandle } from "../stream/capture";
import type { Phase } from "../stream/broadcaster";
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
import { renderPresetTile } from "./presetTile";
import { useTabHidden } from "./HiddenTabBanner";

// leaves room for the transfer's own gas (21000 x 150 gwei) plus a margin
const WALLET_GAS_HEADROOM_MON = 0.02;
const MIN_LOCK_MON = 0.1;
const PCT_PICKS = [25, 50, 75, 100];

function fmtRunway(minutes: number): string {
  if (!isFinite(minutes) || minutes <= 0) return "0 s";
  return minutes < 1 ? `${Math.round(minutes * 60)} s` : `${minutes.toFixed(1)} min`;
}

function QualityCard({
  id,
  active,
  balanceMon,
}: {
  id: PresetId;
  active: boolean;
  balanceMon: number;
}) {
  const p = PRESETS[id];
  const perMin = monPerMinute(p);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) renderPresetTile(ref.current, p.width, p.height, p.bpp);
  }, [p]);
  return (
    <button
      className={active ? "qcard active" : "qcard"}
      onClick={() => useBroadcaster.setState({ presetId: id })}
    >
      <canvas ref={ref} className="pixelated" />
      <span className="qcard-text">
        <span className="qcard-name">
          {p.width}×{p.height}
        </span>
        <span className="qcard-spec">
          {p.bpp === 8 ? "Color" : "Grayscale"} · {p.fps} fps
          <br />
          {fmtRunway(balanceMon / perMin)} @ {perMin.toFixed(2)} MON/min
        </span>
      </span>
    </button>
  );
}

/** Modal: pick an amount and move it from the wallet into the session key. */
function LockDialog({
  spendable,
  costPerMin,
  phase,
  onClose,
}: {
  spendable: number;
  costPerMin: number;
  phase: Phase;
  onClose: () => void;
}) {
  const [lockMon, setLockMon] = useState(() => Math.min(2, spendable));
  const amount = Math.min(lockMon, spendable);
  const sliderMax = Math.max(spendable, MIN_LOCK_MON);
  const busy = phase === "funding" || phase === "warming";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Lock funds"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="lock-head">
          <span className="modal-title">Lock funds from wallet</span>
          <span className="vault-sub">{spendable.toFixed(3)} MON available</span>
        </div>

        <div className="lock-slider">
          <input
            type="range"
            min={0}
            max={sliderMax}
            step={0.1}
            value={amount}
            disabled={spendable <= 0 || busy}
            style={{ "--fill": `${(amount / sliderMax) * 100}%` } as React.CSSProperties}
            onChange={(e) => setLockMon(Number(e.target.value))}
          />
          <input
            type="number"
            className="lock-amount"
            min={0}
            max={spendable}
            step={0.1}
            value={Number(amount.toFixed(3))}
            disabled={spendable <= 0 || busy}
            onChange={(e) => setLockMon(Math.max(0, Number(e.target.value) || 0))}
          />
          <span className="lock-unit">MON</span>
        </div>

        <div className="lock-picks">
          {PCT_PICKS.map((p) => (
            <button
              key={p}
              className="pick"
              disabled={spendable <= 0 || busy}
              // floored to the slider's step so the two controls always agree
              onClick={() => setLockMon(Math.floor((spendable * p) / 10) / 10)}
            >
              {p === 100 ? "Max" : `${p}%`}
            </button>
          ))}
          <span className="lock-preview">
            {amount >= MIN_LOCK_MON
              ? `adds ${fmtRunway(amount / costPerMin)} of streaming`
              : `minimum ${MIN_LOCK_MON} MON`}
          </span>
        </div>

        <p className="vault-note">
          Locked MON lives in your session key and pays for frames. Unlocking returns whatever is
          left to your wallet in one transaction.
        </p>

        <div className="modal-actions">
          <button className="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={busy || amount < MIN_LOCK_MON}
            onClick={async () => {
              await fund(Number(amount.toFixed(4)));
              onClose();
            }}
          >
            {phase === "funding"
              ? "Check your wallet…"
              : phase === "warming"
                ? "Warming up (3 blocks)…"
                : `Lock ${amount.toFixed(2)} MON`}
          </button>
        </div>
      </div>
    </div>
  );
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
  const [lockOpen, setLockOpen] = useState(false);
  const tabHidden = useTabHidden();

  const preset = PRESETS[state.presetId];
  const costPerMin = monPerMinute(preset);
  const sessionMon = state.sessionBalanceWei ? Number(formatEther(state.sessionBalanceWei)) : 0;
  const walletMon = state.walletBalanceWei ? Number(formatEther(state.walletBalanceWei)) : 0;
  const spendable = Math.max(0, walletMon - WALLET_GAS_HEADROOM_MON);
  const runwayMin = costPerMin > 0 ? sessionMon / costPerMin : 0;
  const live = state.phase === "live";
  const liveRunwaySec = state.stats?.runwaySec;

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
      <div className="empty-state gate">
        <button
          className="primary"
          disabled={!hasInjectedWallet() || state.phase === "connecting"}
          onClick={() => void connect()}
        >
          {state.phase === "connecting" ? "Connecting…" : "Connect wallet to go live"}
        </button>
        <p>
          Frames are public and permanent. Streaming costs money.
          <br />
          Stream responsibly.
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
      <div className="empty-state gate">
        {state.phase === "deriving" ? (
          <p className="pending">Check your wallet — sign to continue</p>
        ) : (
          <button className="primary" onClick={() => void deriveKey()}>
            Sign to create your session key
          </button>
        )}
        <p>We need to create a session key for streaming. Nothing is sent on chain by this step.</p>
        {state.error && <p className="warn">{state.error}</p>}
      </div>
    );
  }

  return (
    <div className="broadcaster">
      {state.error && <div className="banner warn">{state.error}</div>}
      {state.stopReason && (
        <div className="banner warn">stream auto-stopped ({state.stopReason})</div>
      )}
      {state.sweptMon && (
        <div className="banner ok">
          Unlocked {Number(state.sweptMon).toFixed(4)} MON back to your wallet.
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
            Stream name
            <input
              value={state.streamName}
              maxLength={48}
              placeholder="my stream"
              onChange={(e) => useBroadcaster.setState({ streamName: e.target.value })}
            />
          </label>
        </div>
      )}

      {state.phase !== "sweeping" && (
        <div className="vault">
          <div className="vault-head">
            <div className="vault-cell">
              <span className="vault-label">Available for stream</span>
              <span className={live ? "vault-amount burning" : "vault-amount"}>
                {state.sessionBalanceWei === undefined ? "…" : sessionMon.toFixed(3)}
                <em>MON</em>
              </span>
              {!live && (
                <div className="vault-actions">
                  <button
                    className="primary"
                    disabled={state.phase !== "ready"}
                    onClick={() => setLockOpen(true)}
                  >
                    Lock funds
                  </button>
                  {sessionMon > 0.01 && (
                    <button
                      className="ghost"
                      disabled={state.phase !== "ready"}
                      onClick={sweepBack}
                    >
                      Unlock funds
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="vault-cell vault-cell-end">
              <span className="vault-label">Runway</span>
              <span className={runwayMin < 0.5 && !live ? "vault-amount warn" : "vault-amount"}>
                {live && liveRunwaySec != null
                  ? fmtRunway(Math.max(0, liveRunwaySec) / 60)
                  : fmtRunway(runwayMin)}
              </span>
              <span className="vault-sub">
                {preset.name} · {costPerMin.toFixed(2)} MON/min
              </span>
            </div>
          </div>

        </div>
      )}

      {lockOpen && (
        <LockDialog
          spendable={spendable}
          costPerMin={costPerMin}
          phase={state.phase}
          onClose={() => setLockOpen(false)}
        />
      )}

      {!live && state.phase !== "sweeping" && (
        <div className="quality">
          <span className="vault-label">Quality</span>
          <div className="quality-grid">
            {Object.values(PRESETS).map((p) => (
              <QualityCard
                key={p.id}
                id={p.id}
                active={p.id === state.presetId}
                balanceMon={sessionMon}
              />
            ))}
          </div>
        </div>
      )}

      {!live && state.phase !== "sweeping" && (
        <div className="go-row">
          <button
            className="primary go"
            disabled={state.phase !== "ready" || runwayMin < 0.5}
            onClick={startStreaming}
          >
            {runwayMin < 0.5 ? "Lock at least ~30 s of runway" : "Go live"}
          </button>
        </div>
      )}

      {state.phase === "sweeping" && (
        <div className="empty-state">Waiting 3 quiet blocks, then unlocking your funds…</div>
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
            spent{" "}
            <strong>
              {state.stats ? Number(formatEther(BigInt(state.stats.spentWei))).toFixed(3) : "0"}
            </strong>{" "}
            MON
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
