# LiveChain

Live video where Monad testnet is the only thing between sender and viewer:
webcam frames are written to the chain as calldata and played back from event
logs. Entirely client-side — no backend, no indexer, no CDN. Built on the
measurements in `../video-study/HANDOFF.md`.

- **Watch**: one WebSocket subscription to all `FrameCast2` logs + a 100-block
  `eth_getLogs` backfill. Any `streamId` seen in the last 8 s is live (pruned on a 1 s tick).
- **Stream**: connect a wallet (chain 10143), sign once to derive a
  deterministic throwaway session key, fund it with one popup, then a Web
  Worker signs and submits frames popup-free. Stop returns the remaining MON
  to your wallet (3 quiet blocks, then a single sweep transaction).

Contract `FrameCast2` (events only, no storage):
`0x7B52e0022F4Ba5696eA891E4C26074AE90FEE533` on Monad testnet (10143).

## Run

```sh
pnpm install
pnpm dev          # needs .env — copy .env.example and fill VITE_*
pnpm build        # typecheck + production bundle
npx vitest run    # codec + log-decoder unit tests
```

## Scripts

- `scripts/deploy.sh` — build + deploy `FrameCast2` with `DEPLOYER_PK` from
  `.env`. The deployer must hold **> 10 MON** (below Monad's reserve floor,
  balance-reducing txs are throttled).
- `scripts/test-emitter.mjs` — synthetic broadcaster (plasma + frame counter)
  for testing the viewer without a camera or wallet:
  `node scripts/test-emitter.mjs --w 90 --h 90 --fps 3 --minutes 2`

## Deploy (Vercel)

Static SPA: build `pnpm build`, output `dist/`, SPA rewrite in `vercel.json`.
Set `VITE_RPC_URL`, `VITE_WSS_URL`, `VITE_CONTRACT` in the Vercel project.

## Costs (why the UI shows burn rate)

Monad charges gas on the **limit**, base fee fixed at 100 gwei. A frame costs
`gas = ceil((24640 + 39.93 × bytes) × 1.02)` at 105 gwei effective:

| preset | px | payload | MON/min |
|---|---|---|---|
| Low 2 fps | 45×45 gray | 1013 B | ~0.8 |
| Standard 3 fps | 90×90 gray | 4050 B | ~3.6 |
| High 3 fps | 128×128 gray | 8 KB | ~6.8 |
| Color 3 fps | 90×90 RGB332 | 8.1 KB | ~6.7 |

Testnet-only. Frames are public and permanent. Never paste a real private key
anywhere near this project.
