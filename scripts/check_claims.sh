#!/usr/bin/env bash
# scripts/check_claims.sh
#
# Verify that every file and test name cited in docs/claims-audit.md
# actually exists.  Reads the audit document directly — not a hard-coded
# list — so the script automatically picks up new citations without
# manual edits.
#
# File citations: any `path` token (backtick-delimited) that ends with a
# recognised extension (.js .html .css .json .md .yml .toml .lock .rs .sh)
# or matches a known directory pattern (src/ tests/ docs/ etc.).
#
# Test citations: patterns of the form
#   `tests/file.test.js` — `test name`
# extracted from **Tests:** and **Integration:** lines.
#
# Exits non-zero when any cited item is absent, so CI fails with a clear
# message.
#
# Run from the repository root:
#   bash scripts/check_claims.sh

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

ERRORS=0
AUDIT_FILE="docs/claims-audit.md"

# ── Helpers ───────────────────────────────────────────────────────────────────

check_file() {
  local path="$1"
  if [ ! -f "$path" ]; then
    echo "MISSING FILE: $path"
    ERRORS=$((ERRORS + 1))
  fi
}

check_dir() {
  local path="$1"
  if [ ! -d "$path" ]; then
    echo "MISSING DIR:  $path"
    ERRORS=$((ERRORS + 1))
  fi
}

check_test() {
  local file="$1"
  local title="$2"
  if ! grep -qF "$title" "$file" 2>/dev/null; then
    echo "MISSING TEST: '$title' in $file"
    ERRORS=$((ERRORS + 1))
  fi
}

# ── Parse docs/claims-audit.md ────────────────────────────────────────────────
# Use Python (available on all supported platforms alongside Node) to extract
# test citations and file paths without relying on gawk-only regex features.

PARSE_OUTPUT=$(python3 - "$AUDIT_FILE" <<'PYEOF'
import re, sys

audit = open(sys.argv[1]).read()

# ── Extract test citations ────────────────────────────────────────────────────
# Match either:
#   `tests/file.test.js` — `name1`, `name2`
# at any position in a line (covers **Tests:** and **Integration:** prefixes).
#
# Pattern: backtick-quoted test file path, em-dash or regular dash, then one
# or more backtick-quoted test names separated by ", ".

FILE_TESTS_RE = re.compile(
    r'`(tests/[^`]+\.test\.js)`\s*\u2014\s*'  # `tests/file` —
    r'((?:`[^`]+`(?:,\s*)?)+)',               # `name1`, `name2`, ...
)

NAME_RE = re.compile(r'`([^`]+)`')

for m in FILE_TESTS_RE.finditer(audit):
    file = m.group(1)
    names = NAME_RE.findall(m.group(2))
    for name in names:
        print(f"TEST\t{file}\t{name}")

# ── Extract file/dir paths ────────────────────────────────────────────────────
# Pick up backtick-quoted tokens that look like project paths.

KNOWN_EXTS = {'.js', '.html', '.css', '.json', '.md', '.yml', '.yaml',
              '.toml', '.lock', '.rs', '.sh'}
PATH_RE = re.compile(r'`([A-Za-z0-9_./-]+)`')

seen = set()
for m in PATH_RE.finditer(audit):
    p = m.group(1)
    # Skip pure words / labels, and bare extension tokens like `.js`, `.html`
    if p.startswith('.') and '/' not in p:
        continue
    if '/' not in p and not any(p.endswith(e) for e in KNOWN_EXTS):
        continue
    # Accept paths: either contain / or end with known extension
    if p in seen:
        continue
    seen.add(p)
    # Is it a directory indicator (ends with /)?
    if p.endswith('/'):
        print(f"DIR\t{p.rstrip('/')}")
    elif any(p.endswith(e) for e in KNOWN_EXTS):
        print(f"FILE\t{p}")
PYEOF
)

# ── Check everything the parser found ────────────────────────────────────────

while IFS=$'\t' read -r kind arg1 arg2; do
  case "$kind" in
    TEST) check_test "$arg1" "$arg2" ;;
    FILE) check_file "$arg1" ;;
    DIR)  check_dir  "$arg1" ;;
  esac
done <<< "$PARSE_OUTPUT"

# ─────────────────────────────────────────────────────────────────────────────

if [ "$ERRORS" -gt 0 ]; then
  echo ""
  echo "check_claims.sh: $ERRORS item(s) missing. Update docs/claims-audit.md or add the missing files/tests."
  exit 1
fi

echo "check_claims.sh: all cited files and test names present."
