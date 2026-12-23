#!/usr/bin/env bash
# scripts/check_claims.sh
#
# Verify that every file and test name cited in docs/claims-audit.md
# actually exists.  Exits non-zero on the first missing item so CI fails
# with a clear message.
#
# Run from the repository root:
#   bash scripts/check_claims.sh

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

ERRORS=0

# ── Helper: check a file exists ───────────────────────────────────────────────
check_file() {
  local path="$1"
  if [ ! -f "$path" ]; then
    echo "MISSING FILE: $path"
    ERRORS=$((ERRORS + 1))
  fi
}

# ── Helper: check a directory exists ─────────────────────────────────────────
check_dir() {
  local path="$1"
  if [ ! -d "$path" ]; then
    echo "MISSING DIR:  $path"
    ERRORS=$((ERRORS + 1))
  fi
}

# ── Helper: check a test name appears in a test file ─────────────────────────
# Usage: check_test <file> <exact test title>
check_test() {
  local file="$1"
  local title="$2"
  if ! grep -qF "$title" "$file" 2>/dev/null; then
    echo "MISSING TEST: '$title' in $file"
    ERRORS=$((ERRORS + 1))
  fi
}

# ─────────────────────────────────────────────────────────────────────────────
# Files listed in README Project Structure
# ─────────────────────────────────────────────────────────────────────────────

check_file "index.html"
check_file "styles.css"
check_file "app.js"

check_file "src/utils.js"
check_file "src/api.js"
check_file "src/render.js"
check_file "src/soroban.js"
check_file "src/strkey.js"
check_file "src/events.js"
check_file "src/wallet.js"
check_file "src/loadmore.js"

check_file "tests/utils.test.js"
check_file "tests/soroban.test.js"
check_file "tests/render.test.js"
check_file "tests/events.test.js"
check_file "tests/fixes.test.js"
check_file "tests/api.test.js"
check_file "tests/app.test.js"
check_file "tests/wasm-hash.test.js"
check_file "tests/integration.test.js"

check_dir  "contracts/demo-counter"
check_file "contracts/demo-counter/Cargo.toml"
check_file "contracts/demo-counter/Cargo.lock"
check_file "contracts/demo-counter/src/lib.rs"

check_dir  "docs"
check_file "docs/testnet-run.md"
check_file "docs/claims-audit.md"

check_dir  "scripts"
check_file "scripts/demo.sh"
check_file "scripts/check_claims.sh"

check_file "README.md"
check_file "CHANGELOG.md"
check_file "SECURITY.md"
check_file "CONTRIBUTING.md"
check_file "package.json"
check_file ".eslintrc.json"
check_file ".htmlvalidate.json"
check_file ".github/workflows/ci.yml"
check_file ".github/workflows/pages.yml"
check_file ".github/pull_request_template.md"

# ─────────────────────────────────────────────────────────────────────────────
# Test names cited in docs/claims-audit.md
# ─────────────────────────────────────────────────────────────────────────────

# R4 — address validation
check_test "tests/utils.test.js" "isValidStellarAddress: valid G-address returns true"
check_test "tests/utils.test.js" "isValidStellarAddress: invalid address returns false"
check_test "tests/utils.test.js" "isValidStellarAddress: C-contract id returns false"

# R5 — balances
check_test "tests/render.test.js" "renderBalances: XLM sorts before other assets"
check_test "tests/render.test.js" "renderBalances: renders XLM balance"
check_test "tests/render.test.js" "renderBalances: renders non-native asset"

# R6 — transactions
check_test "tests/render.test.js" "renderTransactions: renders a successful transaction"
check_test "tests/render.test.js" "renderTransactions: renders a failed transaction"

# R7 — account details
check_test "tests/render.test.js" "renderAccount: renders plain account fields"
check_test "tests/render.test.js" "renderAccount: missing home_domain shows em-dash"

# R8 — load more
check_test "tests/app.test.js" "runLoadMore: multi-page produces next session with updated cursor"
check_test "tests/app.test.js" "runLoadMore: last page produces null next session"
check_test "tests/integration.test.js" "integration: Load More appends transaction rows"

# R9 / R10 — network toggle and explorer links
check_test "tests/integration.test.js" "integration: Load More links stay on original network after checkbox toggle"
check_test "tests/render.test.js" "renderTransactions: testnet uses testnet explorer links"

# R11 — network freeze
check_test "tests/fixes.test.js" "Bug B case (a): runWalletSearch gives correct network when horizonUrl changes during fetch"
check_test "tests/fixes.test.js" "Bug B case (b): runLoadMore gives correct network when horizonUrl changes before Load More"
check_test "tests/fixes.test.js" "runWalletSearch: testnet search stays testnet even when horizonUrl changes to mainnet"

# R12 — error handling
check_test "tests/api.test.js" "fetchAccount: AbortError throws \"Request timed out\""
check_test "tests/api.test.js" "fetchAccount: 404 throws \"Account not found\""
check_test "tests/api.test.js" "fetchAccount: 429 with Retry-After header includes wait seconds"
check_test "tests/api.test.js" "fetchAccount: non-AbortError network failure throws \"Network error\""

# R13 — contract ID / checksum
check_test "tests/utils.test.js" "isValidContractId: valid C-address returns true"
check_test "tests/utils.test.js" "isValidContractId: G-address returns false"
check_test "tests/soroban.test.js" "strKeyToBytes: returns null for bad checksum"
check_test "tests/soroban.test.js" "strKeyToBytes: returns null for invalid base32 character"

# R14 — getLedgerEntries
check_test "tests/api.test.js" "sorobanRpc: sends correct JSON-RPC body"
check_test "tests/api.test.js" "sorobanRpc: success returns result field"

# R16 — wasm hash
check_test "tests/wasm-hash.test.js" "decodeXdrEntry (wasm contract): wasmHash is the correct 64-char hex string"

# R17 — stellar_asset
check_test "tests/wasm-hash.test.js" "decodeXdrEntry (stellar_asset contract): wasmHash is null and isStellarAsset is true"

# R18 — decode error message
check_test "tests/fixes.test.js" "decodeXdrEntry: SDK present + invalid XDR → decoded does NOT say \"SDK not loaded\""

# R20 / R21 — events
check_test "tests/app.test.js" "decodeEvent: real RPC wire format — value is a plain base64 string, topic and value decoded"

# R22 — SDK-absent fallback
check_test "tests/fixes.test.js" "decodeXdrEntry: SDK absent → decoded says \"SDK not loaded\""
check_test "tests/app.test.js" "decodeEvent: SDK absent → topic and value include \"SDK not loaded\""

# S8 — XSS prevention
check_test "tests/render.test.js" "renderBalances: hostile asset_code produces no script or img nodes"
check_test "tests/render.test.js" "renderBalances: hostile asset_issuer produces no injected nodes"
check_test "tests/render.test.js" "renderAccount: hostile home_domain is stored as text, no img node created"
check_test "tests/render.test.js" "renderAccount: hostile account_id is stored as text"
check_test "tests/render.test.js" "renderTransactions: hostile tx hash is set as textContent, no injected nodes"
check_test "tests/render.test.js" "renderTransactions: hostile memo_type is set as textContent"

# ─────────────────────────────────────────────────────────────────────────────

if [ "$ERRORS" -gt 0 ]; then
  echo ""
  echo "check_claims.sh: $ERRORS item(s) missing. Update docs/claims-audit.md or add the missing files/tests."
  exit 1
fi

echo "check_claims.sh: all cited files and test names present."
