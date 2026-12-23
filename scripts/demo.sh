#!/usr/bin/env bash
# scripts/demo.sh
#
# End-to-end demo of the demo-counter Soroban contract on Stellar testnet.
#
# What it does:
#   1. Builds the contract WASM with `stellar contract build`.
#   2. Creates (or reuses) a throwaway testnet identity called demo-runner.
#      The secret key is NEVER printed or stored anywhere outside stellar-cli's
#      own keystore (~/.config/stellar/).
#   3. Funds the account from Friendbot.
#   4. Deploys the contract with __constructor(admin=demo-runner, value=0).
#   5. Calls increment(caller=demo-runner, by=5)  — expects 5.
#   6. Calls increment(caller=demo-runner, by=3)  — expects 8.
#   7. Calls reset(value=2)                        — expects 2.
#   8. Calls value()                               — expects 2.
#   Stops immediately on the first failure (set -e + set -o pipefail).
#
# Usage:
#   cd <repo-root>
#   bash scripts/demo.sh
#
# Requirements:
#   stellar-cli >= 30.1.0, curl, Rust toolchain with wasm32v1-none target.

set -euo pipefail

# ── helpers ───────────────────────────────────────────────────────────────────

log()  { echo "[demo] $*"; }
fail() { echo "[demo] FAIL: $*" >&2; exit 1; }

check_eq() {
    local label="$1" got="$2" want="$3"
    if [[ "$got" == "$want" ]]; then
        log "  OK  $label: $got"
    else
        fail "$label: expected $want, got $got"
    fi
}

# ── 1. build ──────────────────────────────────────────────────────────────────

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTRACT_DIR="$REPO_ROOT/contracts/demo-counter"

log "Building contract (stellar contract build)…"
(cd "$CONTRACT_DIR" && stellar contract build)
WASM="$CONTRACT_DIR/target/wasm32v1-none/release/demo_counter.wasm"
[[ -f "$WASM" ]] || fail "WASM not found at $WASM"
log "WASM: $WASM"

# ── 2. identity ───────────────────────────────────────────────────────────────

IDENTITY="demo-runner"
NETWORK="testnet"

log "Setting up identity '$IDENTITY' (secret key never printed)…"
if stellar keys address "$IDENTITY" &>/dev/null; then
    log "  identity already exists, reusing"
else
    stellar keys generate "$IDENTITY"
    log "  generated new identity"
fi

ADMIN_ADDRESS="$(stellar keys address "$IDENTITY")"
log "Admin address: $ADMIN_ADDRESS"

# ── 3. fund ───────────────────────────────────────────────────────────────────

log "Funding via Friendbot…"
# Use --no-fail (-sL only, no -f) so an HTTP 400 "already funded" response
# does not make curl exit non-zero and trip set -e.
FUND_RESP="$(curl -sSL --max-time 30 \
    "https://friendbot.stellar.org/?addr=${ADMIN_ADDRESS}")"
if echo "$FUND_RESP" | grep -q '"hash"'; then
    FUND_HASH="$(echo "$FUND_RESP" | python3 -c "import sys,json; print(json.load(sys.stdin)['hash'])")"
    log "  funded, tx hash: $FUND_HASH"
elif echo "$FUND_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if 'createAccountAlreadyExist' in d.get('detail','') or 'already' in str(d).lower() else 1)" 2>/dev/null; then
    log "  account already funded, continuing"
else
    # Unexpected response — log it and treat as fatal
    log "  unexpected Friendbot response: $FUND_RESP"
    fail "Friendbot returned an unexpected response (see above)"
fi

# ── 4. deploy ─────────────────────────────────────────────────────────────────

log "Deploying contract…"
DEPLOY_OUT="$(stellar contract deploy \
    --wasm "$WASM" \
    --source-account "$IDENTITY" \
    --network "$NETWORK" \
    -- \
    --admin "$ADMIN_ADDRESS" \
    --value 0 2>&1)"
echo "$DEPLOY_OUT"
CONTRACT_ID="$(echo "$DEPLOY_OUT" | grep -E '^C[A-Z2-7]{55}$' | tail -1)"
[[ -n "$CONTRACT_ID" ]] || fail "Could not parse contract ID from deploy output"
log "Contract ID: $CONTRACT_ID"

# ── 5. increment by 5 (expect 5) ─────────────────────────────────────────────

log "increment(by=5)…"
INC1_OUT="$(stellar contract invoke \
    --id "$CONTRACT_ID" \
    --source-account "$IDENTITY" \
    --network "$NETWORK" \
    -- \
    increment \
    --caller "$ADMIN_ADDRESS" \
    --by 5 2>&1)"
echo "$INC1_OUT"
INC1="$(echo "$INC1_OUT" | tail -1 | tr -d '"')"
check_eq "increment(5)" "$INC1" "5"

# ── 6. increment by 3 (expect 8) ─────────────────────────────────────────────

log "increment(by=3)…"
INC2_OUT="$(stellar contract invoke \
    --id "$CONTRACT_ID" \
    --source-account "$IDENTITY" \
    --network "$NETWORK" \
    -- \
    increment \
    --caller "$ADMIN_ADDRESS" \
    --by 3 2>&1)"
echo "$INC2_OUT"
INC2="$(echo "$INC2_OUT" | tail -1 | tr -d '"')"
check_eq "increment(3)" "$INC2" "8"

# ── 7. reset to 2 (expect 2) ─────────────────────────────────────────────────

log "reset(value=2)…"
RST_OUT="$(stellar contract invoke \
    --id "$CONTRACT_ID" \
    --source-account "$IDENTITY" \
    --network "$NETWORK" \
    -- \
    reset \
    --value 2 2>&1)"
echo "$RST_OUT"
RST="$(echo "$RST_OUT" | tail -1 | tr -d '"')"
check_eq "reset(2)" "$RST" "2"

# ── 8. value() (expect 2) ────────────────────────────────────────────────────

log "value()…"
VAL_OUT="$(stellar contract invoke \
    --id "$CONTRACT_ID" \
    --source-account "$IDENTITY" \
    --network "$NETWORK" \
    -- \
    value 2>&1)"
echo "$VAL_OUT"
VAL="$(echo "$VAL_OUT" | tail -1 | tr -d '"')"
check_eq "value()" "$VAL" "2"

# ── done ──────────────────────────────────────────────────────────────────────

log ""
log "All checks passed."
log "Contract ID : $CONTRACT_ID"
log "Network     : $NETWORK"
log "Admin       : $ADMIN_ADDRESS"
