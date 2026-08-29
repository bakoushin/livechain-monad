# LiveChain

**Live video where the blockchain is the only thing between sender and viewer.**
Webcam frames go out as transaction calldata and come back as event logs. No
backend, no indexer, no CDN — just static files in your browser talking to an
RPC endpoint.

- **Live app:** https://livechain-monad.vercel.app
- **Pitch deck:** [`docs/index.html`](docs/index.html) — arrow keys or click to advance; ⌘P → Save as PDF for one slide per page
- **Testnet MON:** https://faucet.monad.xyz — needed to stream; watching is free
- **Contract:** [`0x7B52e0022F4Ba5696eA891E4C26074AE90FEE533`](https://testnet.monadexplorer.com/address/0x7B52e0022F4Ba5696eA891E4C26074AE90FEE533) on Monad testnet (10143)

## Why

Nobody can feel a benchmark. "10,000 TPS" and "300 ms blocks" are numbers only
engineers can interpret; everyone else takes them on faith.

Video needs no interpretation layer. If the picture moves smoothly the chain is
keeping up, and if it stutters it isn't. The frame rate *is* the throughput
number; the wave-to-pixel delay *is* the latency number.

It works here because a [measurement study](../video-study/HANDOFF.md) checked
first, against the live chain: ~300–400 ms blocks, a fixed 100 gwei base fee, a
150M-gas block running at 0.3% utilisation, and **p50 287 ms from send to log**
over a WebSocket. Sub-second delivery into a nearly empty block is what makes
live video plausible — on 12-second blocks it would be a slideshow.

And no backend, on purpose: nothing buffers, transcodes or caches between the
two browsers, so the latency you see is the network's, not a server's.

## How it works

**Watching** — one WebSocket subscription to every `FrameCast2` log, plus a
100-block `eth_getLogs` backfill on load. Any `streamId` seen in the last 8 s is
live. Frames arrive in per-block bursts (25 fps lands ~8–10 at once every
~400 ms), so a jitter buffer re-spaces them at the rate inferred from the
sender's own clock.

**Streaming** — connect a wallet, sign once to derive a deterministic throwaway
**session key**, lock MON into it with one popup, then a Web Worker signs and
submits every frame popup-free. Unlocking returns the remainder in a single
transaction. The key comes from your wallet signature, so the same wallet always
recovers it — nothing gets stranded.

**Codec** — 16 greys (4bpp) or RGB332 (8bpp) with 4×4 Bayer dithering, packed
into calldata and decoded straight from the log payload. The quality tiles in
the UI are drawn through this same codec at each preset's real resolution.

## Cost

It's expensive — and the UI says so before you start, then burns the number down
while you stream. Runway is from a 200 MON balance.

| preset | payload | MON/min | runway |
|---|---|---|---|
| 45×45 gray · 2 fps | 1013 B | 0.84 | ~4 h |
| 128×128 gray · 5 fps | 8 KB | 11.3 | 18 min |
| 90×90 gray · 15 fps | 4 KB | 18.0 | 11 min |
| 90×90 colour · 25 fps | 8.1 KB | 55.9 | 3.6 min |

Gas is charged on the **limit**, not usage, so limits come tightly from
`gas = ceil((24640 + 39.93 × bytes) × 1.02)` at 105 gwei effective. Treat 25 fps
as a burst: the faucet refills at roughly 60 MON/hour.

Verified at the top tier: 199 frames at 90×90 colour 25 fps, **0 rejected**, all
included on chain (median 8 per block) and all rendered by the player at
23.5 fps.

## Run

```sh
pnpm install
cp .env.example .env   # VITE_RPC_URL, VITE_WSS_URL, VITE_CONTRACT
pnpm dev
pnpm build             # typecheck + production bundle
npx vitest run         # codec, log decoder, jitter buffer
```

Deploy is static: build `pnpm build`, output `dist/`, SPA rewrite in
`vercel.json`, the three `VITE_*` vars in the project. No serverless functions.

- `scripts/deploy.sh` — deploys `FrameCast2` using `DEPLOYER_PK` from `.env`.
  The deployer needs **> 10 MON**: below that floor Monad throttles
  balance-reducing transactions to about one per three blocks.
- `scripts/test-emitter.mjs` — synthetic broadcaster, for the viewer without a
  camera or wallet: `node scripts/test-emitter.mjs --w 90 --h 90 --fps 3 --minutes 2`

## Worth knowing

- **Testnet only.** Frames are public and permanent, and the stream name and
  session-key address stay linkable to your wallet.
- **Keep the tab visible while streaming** — browsers throttle timers in hidden
  tabs, and the app says so rather than quietly reporting a low rate.
- **Unlocking waits for quiet.** Returning MON is a value transfer, which below
  10 MON only lands via the "emptying transaction" exception: nothing sent for
  three blocks, then one transfer. The app handles the wait.
- Never paste a real private key anywhere near this project.
