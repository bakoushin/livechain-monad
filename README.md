# LiveChain

**Live video where the blockchain is the only thing between sender and viewer.**
Webcam frames are written to Monad testnet as transaction calldata and played
back from event logs. No backend, no indexer, no CDN — the whole app is static
files in your browser talking to an RPC endpoint.

- **Live app:** https://livechain-monad.vercel.app
- **Testnet MON:** https://faucet.monad.xyz — you need some to stream; watching is free
- **Contract:** [`0x7B52e0022F4Ba5696eA891E4C26074AE90FEE533`](https://testnet.monadexplorer.com/address/0x7B52e0022F4Ba5696eA891E4C26074AE90FEE533) on Monad testnet (10143)

---

## Why build this

**A benchmark anyone can read.** Chain performance is normally reported in
numbers only engineers can interpret — "2,000 TPS", "400 ms blocks", "p95 465
ms". Video needs no interpretation layer: if the picture moves smoothly the
chain is keeping up, and if it stutters it isn't. The frame rate *is* the
throughput figure, and the delay between someone waving at their camera and the
pixels appearing *is* the latency figure.

**Because the measurements came first.** This app exists because a
[measurement study](../video-study/HANDOFF.md) established the numbers against
the live chain rather than a spec sheet:

| | measured |
|---|---|
| Block time | ~300–400 ms |
| Base fee | fixed 100 gwei, never moves |
| Block gas limit | 150,000,000 — running at ~0.3% utilisation |
| Calldata gas | ~39.93 per non-zero byte |
| Send → log over WebSocket | **p50 287 ms, p95 465 ms** |
| Burst tolerance | 200/200 frames accepted; 40 in a single block |
| Log retention | full archive — frames read back intact from 14,725 blocks ago |

Sub-second glass-to-glass and a nearly empty 150M-gas block are the two facts
that make live video plausible here. On a chain with 12-second blocks this would
be a slideshow; on a congested one it would be unaffordable.

**No backend, on purpose.** Everything runs client-side, so the latency claim is
honest — there is no server buffering, transcoding or caching between the two
browsers. Discovery works the same way: subscribe to every `Frame` log, treat
any `streamId` seen recently as live, backfill 100 blocks on load. No database,
no indexer, nothing to trust.

**Cost you can see.** Onchain data isn't free, and a demo that hides that is
lying. Every frame has a price, so the UI shows MON/min and how many minutes of
runway your balance buys *before* you start, then burns it down in front of you
while you stream.

**It doubles as a load generator with a legible output.** 90×90 in colour at 25
fps is ~8 frames in every block, sustained — a real load on a public testnet,
where the picture itself tells you whether the chain absorbed it.

---

## How it works

**Watching** — one WebSocket subscription to all `FrameCast2` logs plus a
100-block `eth_getLogs` backfill on load. Any `streamId` seen in the last 8 s is
live, and a stream leaves the grid about a second after its final frame. Frames
arrive in per-block bursts (25 fps lands ~8–10 frames at once every ~400 ms), so
a jitter buffer re-spaces them at the rate inferred from the sender's own clock.

**Streaming** — connect a wallet, sign once to derive a deterministic throwaway
**session key**, lock MON into it with one popup, then a Web Worker signs and
submits every frame popup-free. Unlocking returns whatever is left in a single
transaction. The key is derived from your wallet signature, so the same wallet
always recovers the same key — nothing gets stranded.

**Codec** — frames are quantised to 16 greys (4bpp) or RGB332 (8bpp) with 4×4
Bayer dithering, packed into calldata, and decoded straight from the log payload
by viewers. The quality tiles in the UI are drawn through this same codec at
each preset's real resolution, so the tile shows exactly what the chain carries.

---

## Quality and cost

Frame rate is the expensive axis: at a fixed size, doubling fps doubles the
burn. Runway is from a 200 MON balance.

| preset | payload | MON/min | runway |
|---|---|---|---|
| 45×45 gray · 2 fps | 1013 B | 0.84 | ~4 h |
| 128×128 gray · 5 fps | 8 KB | 11.3 | 18 min |
| 90×90 gray · 15 fps | 4 KB | 18.0 | 11 min |
| 90×90 colour · 25 fps | 8.1 KB | 55.9 | 3.6 min |

Gas is charged on the **limit**, not on usage, so limits are set tightly from
the calibrated formula `gas = ceil((24640 + 39.93 × bytes) × 1.02)` at a 105
gwei effective price. Treat 25 fps as a burst rather than something to leave
running — the faucet refills at roughly 60 MON/hour.

Verified end to end at the top tier: 199 frames at 90×90 colour 25 fps, **0
rejected**, all 199 included on chain (median 8 per block), all 199 rendered by
the player at 23.5 fps.

---

## Run locally

```sh
pnpm install
cp .env.example .env   # fill VITE_RPC_URL, VITE_WSS_URL, VITE_CONTRACT
pnpm dev
pnpm build             # typecheck + production bundle
npx vitest run         # codec, log decoder and jitter buffer tests
```

## Deploy

Static SPA: build `pnpm build`, output `dist/`, SPA rewrite in `vercel.json`.
Set `VITE_RPC_URL`, `VITE_WSS_URL` and `VITE_CONTRACT` in the Vercel project.
There are no serverless functions in the data path.

## Scripts

- `scripts/deploy.sh` — build and deploy `FrameCast2` with `DEPLOYER_PK` from
  `.env`. The deployer must hold **> 10 MON**: below that floor Monad throttles
  balance-reducing transactions to roughly one per three blocks.
- `scripts/test-emitter.mjs` — synthetic broadcaster (plasma + frame counter)
  for exercising the viewer without a camera or wallet:
  `node scripts/test-emitter.mjs --w 90 --h 90 --fps 3 --minutes 2`

## Things worth knowing

- **Testnet only.** Frames are public and permanent, and the stream name and
  session-key address stay linkable to your wallet forever.
- **Keep the tab visible while streaming.** Browsers throttle timers in hidden
  tabs; the app detects it and says so rather than quietly reporting a low rate.
- **Unlocking waits for quiet.** Returning MON is a value transfer, which below
  10 MON only lands via the "emptying transaction" exception — nothing sent for
  three blocks, then a single transfer. The app handles that wait for you.
- Never paste a real private key anywhere near this project.
