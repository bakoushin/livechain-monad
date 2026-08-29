#!/usr/bin/env bash
# Deploy FrameCast2 to Monad testnet from DEPLOYER_PK in ./.env.
# Prerequisite: the deployer address holds > 10 MON (below the reserve floor,
# balance-reducing txs — deployment included — are throttled).
set -euo pipefail
cd "$(dirname "$0")/.."

set -a; source .env; set +a
: "${DEPLOYER_PK:?DEPLOYER_PK missing from .env}"
RPC="${VITE_RPC_URL:-https://testnet-rpc.monad.xyz}"

ADDR=$(cast wallet address "$DEPLOYER_PK")
BAL=$(cast balance --rpc-url "$RPC" "$ADDR")
echo "deployer $ADDR balance $(cast from-wei "$BAL") MON"

forge build
forge create contracts/FrameCast2.sol:FrameCast2 --broadcast \
  --rpc-url "$RPC" --private-key "$DEPLOYER_PK"

echo "Put the 'Deployed to:' address into .env as VITE_CONTRACT (and into Vercel env vars)."
