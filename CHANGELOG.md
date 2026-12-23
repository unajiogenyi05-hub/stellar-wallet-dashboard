# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- `scripts/check_claims.sh`: rewritten to parse `docs/claims-audit.md` directly for cited files and test names, using an embedded Python script. No hard-coded lists — adding a new citation to the audit document is automatically enforced on the next CI run. Demonstrates self-checking: renaming a test name in the audit causes the script to exit non-zero.
- `tests/render.test.js`: three new tests for R6 — `renderTransactions: operation count is shown in .tx-ops`, `renderTransactions: singular operation label for count of 1`, `renderTransactions: relative timestamp appears in .tx-time`. These load the real `src/render.js` and assert that `operation_count` text and a `timeAgo`-formatted timestamp appear in the rendered DOM.
- `tests/integration.test.js`: four new integration tests — `integration: testnet checkbox sends next search to testnet Horizon` (R9); `integration: contract inspector calls getLedgerEntries RPC method` (R14); `integration: contract inspector calls getEvents for recent events` (R20); `integration: contract inspector renders <details> with "Raw XDR" summary` (R19). All load the real `app.js` with fetch mocked.
- `tests/wasm-hash.test.js`: one new test for R18 — `decodeXdrEntry (data entry): scValToNative converts i128 value to native bigint string`. Builds real XDR with the installed `@stellar/stellar-sdk` and asserts `scValToNative` produces the native `42` representation for a persistent contractData entry.

### Changed
- `docs/claims-audit.md`: updated proof entries for R6, R9, R14, R18, R19, R20 to cite the new tests. Removed MANUAL ONLY designation from R19 (now has an automated test). Updated R27 test count from 119 to 127.

### Changed
- `README.md` Quick Start: removed `open index.html` instructions — ES modules (`<script type="module">`) fail when loaded from a `file://` URL. The section now requires a local HTTP server and explains why.
- `CONTRIBUTING.md` Development Setup: replaced "zero build tools / `open index.html`" with the actual workflow (`npm ci`, `npm run dev` / `python3 -m http.server 8080`). Added `npm test`, `npm run lint`, `npx html-validate`, and the Rust checks. Removed `open index.html` for the same reason as above.
- `CONTRIBUTING.md` PR checklist: replaced "I tested the change in a browser" with "`npm test`, `npm run lint`, and `npx html-validate index.html` all pass", matching what CI enforces.
- `.github/workflows/ci.yml`: added "Check claims" step that runs `bash scripts/check_claims.sh` after `npm test`, so CI fails if a file or test name cited in `docs/claims-audit.md` stops existing.

### Added
- `docs/claims-audit.md`: audit of every factual claim in `README.md` and `SECURITY.md`. Each claim cites the test name or code location that proves it; claims only verifiable by hand are marked MANUAL ONLY. Claims that lacked proof were reworded or removed (see "Claims changed or removed" table in the document).
- `scripts/check_claims.sh`: enumerates every file path and test name cited in `docs/claims-audit.md` and exits non-zero if any is missing. Proves both directions: removing a file and renaming a test both cause it to fail.
- `.github/pull_request_template.md`: PR checklist with `npm test` / `npm run lint` / `html-validate` checkboxes and a `CHANGELOG.md` entry reminder.

### Changed
- `README.md`: added unaudited-software notice near the top; fixed test count (113 → 119); added missing `src/wallet.js` and `src/loadmore.js` to Project Structure; added missing `tests/wasm-hash.test.js` to Project Structure; added `docs/` and `scripts/` directories to Project Structure; corrected `pages.yml` description from "on push to main" to "after CI succeeds on main (workflow_run trigger)"; updated the Soroban panel note to state it has been verified against the demo-counter contract on testnet and linked `docs/testnet-run.md`.
- `SECURITY.md`: corrected supported version from `0.1.x` to `1.0.x` (matches `package.json`); added unaudited-software notice at the top.

### Fixed
- `src/soroban.js` `decodeEvent`: Soroban RPC `getEvents` returns `value` as a plain base64 XDR string (e.g. `"AAAABQAAAAAAAAAF"`), not an object with a `.xdr` property. The old code read `event.value.xdr`, which is `undefined` on a string, so `valXdr` was always falsy and every event's value was silently left blank. Fixed in both the SDK-present path (`valXdr` derivation) and the SDK-absent path (`valueRaw` derivation) by checking `typeof event.value === 'string'` first, with a fallback to `event.value.xdr` for any callers that still send the old object shape. Confirmed against a live testnet `getEvents` call on contract `CCH3W2WUSEKFE2VPMJ6B7MG5YBUN36VBSCPKVDCAYELNAXZMSO66RMEN` (ledgers 6399047–6399049, 2026-12-23): `value` field is a plain string in the actual JSON response.

### Changed
- `tests/app.test.js`: updated three existing `decodeEvent` tests that passed `value: { xdr: '…' }` to use the real wire shape `value: '…'` (plain base64 string). Added two new tests that build real XDR with the installed SDK (no hand-made mock objects): "real RPC wire format" asserts the topic decodes to `"increment"` and the value decodes to `"5"` — it fails on the unfixed code because `event.value.xdr` is `undefined` on a string, leaving `valueStr` blank; "legacy `{xdr:…}` shape" confirms the old object form still works as a fallback. Total tests: 119 (up from 117).

### Fixed
- `src/soroban.js` `decodeXdrEntry`: in `@stellar/stellar-sdk` 17.1.0, `exec.wasmHash` is a `Hash` object (class `BytesValue`); its 32 raw bytes are in `exec.wasmHash.value`, not on the object itself. `Array.from(exec.wasmHash)` returns `[]` because `Hash` is not iterable, so the returned `wasmHash` string was always `""` and the UI showed nothing for the Wasm Hash line. Fixed by reading `Array.from(exec.wasmHash.value)`.
- `app.js` `inspectContract`: the fallback label shown when `wasmHash` is `null` and the contract is not a stellar_asset was `"(SDK not loaded — XDR decode unavailable)"` even when the SDK was present and the hash failed to decode for another reason. Now checks `window.StellarSdk` directly: absent → `"(SDK not loaded — XDR decode unavailable)"`, present → `"(wasm hash could not be decoded)"`.

### Added
- `tests/wasm-hash.test.js` (2 tests): builds real `LedgerEntryData` XDR with the installed SDK (no hand-made mock objects) for a Wasm contract and a stellar_asset contract and passes each through `decodeXdrEntry`. The Wasm test asserts `wasmHash === <64-char hex>` — it fails on the unfixed code (which returns `""`) and passes only after the fix. The stellar_asset test asserts `wasmHash === null` and `isStellarAsset === true`. Total tests: 117 (up from 113).

### Fixed
- `.github/workflows/pages.yml`: the previous workflow ran build and deploy in a single job triggered on `push` to `main`, so a push that broke CI could deploy a broken build. Replaced with two jobs — `build` (checkout, configure-pages, upload-pages-artifact) and `deploy` (needs: build, deploy-pages) — triggered by `workflow_run` on the `CI` workflow completing with `conclusion == 'success'`. The checkout step pins to `github.event.workflow_run.head_sha` so the deployed files are exactly the commit CI verified. `workflow_dispatch` is kept for manual runs; the `if` condition allows it through because there is no `workflow_run.conclusion` on a manual trigger.

### Fixed
- `src/events.js` `fetchContractEventsLogic`: PR 37's pagination fix read the cursor from the last event in each page. The real Soroban RPC puts the cursor on `result.cursor` (a top-level field); events carry no cursor field. When a page is empty — the common case when events exist only near the tip of a 17 280-ledger window — there is no last event and PR 37's code stopped immediately, still returning 0 events. Fixed by reading `result.cursor` instead, decoding the ledger it represents (`BigInt(cursor.split('-')[0]) >> 32n`), and continuing to fetch cursor pages until that ledger reaches `latestLedger` or the cursor stops advancing. The exported helper `cursorToLedger(cursor)` performs the decode. Proved on testnet: `fetchContractEventsLogic` called against contract `CCH3W2WUSEKFE2VPMJ6B7MG5YBUN36VBSCPKVDCAYELNAXZMSO66RMEN` (deployed 2026-12-23, ledger 6399046) returned **3 events** (two increments at ledgers 6399047–6399048, one reset at ledger 6399049).
- `docs/testnet-run.md`: appended the 2026-12-23 run that proved the fix (contract `CCH3W2…`, ledgers 6399046–6399049, `fetchContractEventsLogic` returned 3 events).

### Changed
- `tests/events.test.js`: replaced PR 37's pagination tests with a correct fake RPC that (a) scans at most 10 000 ledgers per call, (b) returns `result.cursor` in `"<19 digits>-<10 digits>"` format, (c) puts no cursor on events, and (d) models the key failure scenario — one event 10 ledgers below `latestLedger`, first page empty. The inline PR 37 regression proof shows `pr37Cursor === null` (event has no cursor field) and `pr37Result.length === 0`; the test fails on the PR 37 code and passes on the fixed code.

### Added
- `scripts/demo.sh`: end-to-end testnet demo script — builds the contract with `stellar contract build`, creates (or reuses) a throwaway `demo-runner` identity, funds it via Friendbot, deploys with `__constructor(admin, value=0)`, calls `increment(by=5)` (expects 5), `increment(by=3)` (expects 8), `reset(value=2)` (expects 2), and `value()` (expects 2); stops on the first failure (`set -euo pipefail`). The secret key is stored only in stellar-cli's keystore and is never printed or committed.
- `docs/testnet-run.md`: verbatim record of the testnet run executed 2026-12-23. Contract ID `CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2` on testnet, all five transactions confirmed (Friendbot fund ledger 6398803, deploy ledger 6398804, increment×2 ledgers 6398805–6398806, reset ledger 6398807). All checked return values matched expectations.

<!-- previously Fixed bullets from PR 37 (ci.yml stellar-cli install, demo.sh Friendbot) and Changed bullets (CHANGELOG consolidation, docs/testnet-run.md re-runs, tests/events.test.js PR 37 additions) are listed below as they appeared in prior merges -->

<!-- 2026-12-23 -->

### Changed
- `contracts/demo-counter/src/lib.rs`:
  - Replaced `init` with `__constructor` — the admin is now set at deploy time
    by the host and cannot be re-set.
  - Removed `Error::NotInitialized` and `Error::Unauthorized`; the only error
    is `Error::Overflow`.  `reset` no longer returns `Unauthorized`:
    `require_auth` on the stored admin address rejects non-admin callers at the
    host level before Rust code runs.
  - TTL constants corrected against the mainnet network settings published at
    <https://developers.stellar.org/docs/networks/resource-limits-fees>
    (read 2026-12-03, Protocol 30): `min_persistent_ttl` = 2,073,600 ledgers
    (~120 days), `max_entry_ttl` = 3,110,400 ledgers (~180 days).
    `TTL_THRESHOLD` is now 1,036,800 (~60 days, half the minimum persistent
    TTL) and `TTL_EXTEND_TO` is 3,110,400 (~180 days, the network maximum),
    so an extension only fires when necessary and always reaches the maximum.
    The previous "24 h / 17 280 ledgers" wording was the minimum *temporary*
    TTL, not the persistent minimum; it is removed.
  - Test count: 17 (down from 20; init-related tests replaced by constructor
    tests, `NotInitialized` tests removed, `test_reset_non_admin_rejected`
    added).
- `.github/workflows/ci.yml`: WASM build step now uses `stellar contract build`
  (stellar-cli 30.1.0, pinned to match soroban-sdk 30.1.0) instead of
  `cargo build --release --target wasm32v1-none` with a manual
  `STELLAR_CLI_VERSION` env var.  stellar-cli sets the version gate itself.
- `README.md`: updated Demo Contract section and development commands to use
  `stellar contract build`; removed all `wasm32-unknown-unknown` and
  `wasm32v1-none` mentions; corrected TTL wording; fixed error list.

<!-- 2026-12-23 -->

### Added
- `contracts/demo-counter/`: demo Soroban counter contract (Rust, `soroban-sdk 30.1.0`). **Not audited. Not required by the dashboard.** The dashboard is read-only and never interacts with any deployed contract. The contract demonstrates persistent storage (counter value, `DataKey::Counter`), instance storage (admin address, `DataKey::Admin`), a single typed error (`Error::Overflow`), `require_auth` on every state-changing call (non-admin or unauthorised callers are rejected by the host before Rust code runs), TTL extension on every write (threshold ~60 days, extend-to ~180 days, sized against mainnet Protocol 30 limits), and events emitted via `#[contractevent]` on `increment` and `reset`. Admin is set once at deploy time via `__constructor` and cannot be changed.
- 17 Rust unit tests in `contracts/demo-counter/src/lib.rs` covering constructor (zero value, non-zero value, overflow), `increment` (basic, auth check, overflow, `u64::MAX` overflow, event, accumulation), `reset` (admin path, admin-auth check, non-admin rejection, overflow, event), `value`/`admin` read-only accessors, and unauthorised `increment` abort.
- `.github/workflows/ci.yml`: `rust-contract` job (`cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, WASM build via `stellar contract build` targeting `wasm32v1-none`). The existing JavaScript job is unchanged.
- `README.md`: added "Demo Contract" section describing the contract as a demo, not audited, not required; updated project structure and development commands.

<!-- 2026-12-23 -->

### Added
- `tests/api.test.js` (17 tests): covers `src/api.js` — `fetchAccount` success, 404, 429 with and without `Retry-After`, other HTTP errors, `AbortError` timeout via `node:test` mock timers (clock advanced 15000 ms so `api.js`'s own `setTimeout` fires `controller.abort()`), and non-abort network failure; `fetchTransactions` success, `pageUrl` forwarding, 429, and HTTP error; `sorobanRpc` success, 429, HTTP error, generic RPC body error, "not found" body error, and correct JSON-RPC body structure.
- `tests/app.test.js` (27 tests): covers `src/loadmore.js` (`createLoadMoreSession` mainnet and testnet, `advanceLoadMoreSession` with updated and null cursor); `src/wallet.js` `runWalletSearch` (partial page, full page with and without next link, `fetchAccount` error, `fetchTransactions` error, badge label for mainnet and testnet, `setTxCount`, `renderTransactions` network label) and `runLoadMore` (null session early return, last page, multi-page cursor, fetch error with session preserved, `append=true` with frozen network); `src/soroban.js` `xdrValTypeLabel` (type name, null input, missing type) and `decodeEvent` (SDK absent, topic decoded, value decoded, `fromXDR` throws fallback, HTML-escaped topic, missing fields).
- `tests/integration.test.js` (4 tests): loads the real `index.html` and `app.js` into jsdom with `fetch` mocked. Covers: search shows results and transaction rows, invalid address shows an error, Load More appends rows, and toggling the network checkbox after a search keeps all Load More explorer links on the original network. These tests fail when the `runWalletSearch` or `runLoadMore` call in `app.js` is removed.

### Changed
- `package.json`: `npm test` now includes `tests/api.test.js`, `tests/app.test.js`, and `tests/integration.test.js`. Total: 113 tests.

<!-- 2026-12-23 — PR2 entries below -->

### Fixed
- **`src/soroban.js` `decodeXdrEntry`: decode errors misreported as "SDK not loaded"** — the outer `catch` block returned `"(SDK not loaded) …"` even when `window.StellarSdk` was present and `fromXDR` simply threw on malformed XDR. Changed to `"(decode error) …"` so the two failure modes are distinguishable. The SDK-absent early-return is unchanged.
- **Network snapshot in `lookupWallet`**: `app.js` previously read `horizonUrl` in multiple places after `Promise.all` resolved, so toggling the checkbox during a pending fetch or between search and Load More could corrupt the badge, explorer links, and Load-More session network. Extracted search and Load-More flow into `src/wallet.js` (`runWalletSearch`, `runLoadMore`), which derives the `network` label from the passed-in `horizonUrl` value before any `await`. `app.js` passes the value at call time, making the snapshot implicit and impossible to race.

### Added
- `src/loadmore.js`: pure module for per-search Load-More state (`createLoadMoreSession`, `advanceLoadMoreSession`). Freezes `network` at construction time.
- `src/wallet.js`: pure async functions `runWalletSearch` and `runLoadMore` with all I/O injected. `runWalletSearch` derives `network` before any `await`; `runLoadMore` reads `session.network`, never the live `horizonUrl`.
- `tests/fixes.test.js` (5 tests): 2 for `decodeXdrEntry` (SDK-present bad XDR produces "decode error", not "SDK not loaded"; SDK-absent path unchanged), 3 for the network-freeze fix (`runWalletSearch` preserves mainnet when `horizonUrl` changes during fetch; `runLoadMore` reads `session.network` after toggle; testnet search stays testnet when toggled to mainnet).

### Changed
- `app.js`: delegates `lookupWallet` and `loadMoreTransactions` to `runWalletSearch`/`runLoadMore` from `src/wallet.js`. Removed `TX_PAGE_SIZE`, `createLoadMoreSession`, `advanceLoadMoreSession` imports (now internal to `wallet.js`/`loadmore.js`).
- `package.json`: `npm test` now includes `tests/fixes.test.js`.

<!-- 2026-12-23 — PR1 entries below -->

### Added
- `src/strkey.js`: extracted `crc16xmodem`, `strKeyToBytes`, and `buildContractInstanceKey` from `app.js` into a dedicated module. These are pure functions with no DOM or network dependency.
- `src/events.js`: extracted the contract-event fetch/retry algorithm (`fetchContractEventsLogic`, `EVENTS_LEDGER_WINDOW`) from `app.js` into a dedicated module. `app.js` now delegates to it.
- `tests/soroban.test.js`: rewritten to `import` from `src/strkey.js` directly. No copied implementations remain. Added three `crc16xmodem` tests (empty input, single zero byte, round-trip through strkey encoding).
- `tests/events.test.js`: rewritten to `import` from `src/events.js` directly. No copied implementations remain.
- `tests/render.test.js`: rewritten to import and exercise the real `src/render.js` via jsdom. Covers `renderAccount`, `renderBalances`, `renderTransactions`, `renderNetworkBadge`, and `setTxCount`. Includes hostile-value cases (`<img onerror>`, `<script>`) in `asset_code`, `asset_issuer`, `home_domain`, `account_id`, transaction `hash`, and `memo_type` — asserting no injected DOM nodes and no raw `<` in `innerHTML`.

### Changed
- `app.js`: imports `strKeyToBytes`, `buildContractInstanceKey` from `src/strkey.js` and `fetchContractEventsLogic` from `src/events.js`. The inline copies of those functions are deleted.
- `README.md`: updated project structure to list `src/strkey.js`, `src/events.js`, and all four test files. Updated test count from 36 to 60.
- `src/events.js`: removed stale "eliminating the copied implementation" note from the module header.

<!-- 2026-10-09 -->

### Fixed
- **Events panel: "startLedger must be positive" RPC error** (`app.js`): `fetchContractEvents` now calls `getLatestLedger` first, computes `startLedger = max(latestSequence - 17280, 1)` (~24 h window), requests up to 200 events, and displays the newest 10 (reversed). If `startLedger` falls before the RPC's `oldestLedger`, one automatic retry uses `oldestLedger` as the floor. The real RPC error message is shown in the panel instead of a generic string; an empty result shows "No events in the last ~24 hours."
- **Wasm Hash line** (`app.js`, `src/soroban.js`): stellar_asset contracts now show "Built-in Stellar asset contract (no wasm)" instead of "(stellar_asset or SDK unavailable)"; the SDK-not-loaded case shows "(SDK not loaded — XDR decode unavailable)" separately. `decodeXdrEntry` now returns an `isStellarAsset` boolean.
- **Mobile layout — Contract ID overflow** (`styles.css`): added `word-break: break-all; overflow-wrap: anywhere` for `.info-value.mono` so the 56-char contract ID and wasm hash no longer overflow the card on narrow screens.
- **Mobile layout — unstyled contract input and Inspect button** (`styles.css`): `.address-input` and `.btn` classes now have the same background, border, padding, focus ring, and hover/active styles as `.search-input` and `.search-btn`.
- **Missing Contract Info grid styles** (`styles.css`): added `.info-grid`, `.info-item`, `.info-label`, and `.info-value` rules that were referenced in `index.html` but undefined.

### Added
- `tests/events.test.js`: 6 unit tests asserting that `getEvents` requests always include a positive `startLedger`, that the retry logic fires when `startLedger < oldestLedger`, and that the newest 10 events are returned in descending order.

### Changed
- `.eslintrc.json`: added `"argsIgnorePattern": "^_"` to `no-unused-vars` so intentionally-unused callback parameters prefixed with `_` do not generate warnings.


<!-- 2026-10-08 -->

### Fixed
- `.github/workflows/ci.yml`: bump Node.js from 20 to 22; `html-validate@11.12.0` requires `^22.22.0 || >= 24.8.0` and uses `fs.globSync` which is unavailable in Node 20, causing `TypeError: fs.globSync is not a function` in the Validate HTML step.
- `package.json`: updated `engines.node` from `>=18.0.0` to `>=22.0.0` to match the actual minimum required by devDependencies.

<!-- 2026-10-08 -->

### Added
- **Network selector for Horizon** (4a): "Use Testnet" checkbox in the wallet search section wires `horizonUrl` to `HORIZON_TESTNET`; transaction explorer deep-links use `/explorer/testnet/` for testnet, `/explorer/public/` for mainnet.
- **Recent Events panel** (4b): after a successful contract inspect, fetches up to 10 events via Soroban RPC `getEvents` (`filters: [{ type: "contract", contractIds: [id] }]`); topics and values decoded with `decodeEvent` from `src/soroban.js`; non-fatal on error.
- **Accessibility** (4c): visually-hidden `<label>` elements for `#addressInput` and `#contractInput` (`.sr-only` class); `role="alert"` + `aria-live="assertive"` on both error paragraphs; `aria-live="polite"` on `#resultsSection` and `#contractResults`; visible focus rings via `:focus-visible`; `.sr-only`, `.network-selector`, and event-item styles added to `styles.css`.

### Changed
- `src/render.js` `renderTransactions`: added `network` parameter (`'mainnet'`|`'testnet'`) to set the correct stellar.expert explorer base URL.

### Added
- `tests/render.test.js`: 4 jsdom-based tests verifying that `escapeHtml` prevents XSS — a malicious `asset_code` value (`<img src=x onerror=...>`) produces no `<img>` or `<script>` DOM nodes after rendering.

### Changed
- `app.js`: now an ES module that imports from `src/utils.js`, `src/api.js`, `src/render.js` and `src/soroban.js`; the duplicated implementations were deleted.
- `index.html`: `<script src="app.js">` → `<script type="module" src="app.js">`.
- `src/soroban.js` `decodeXdrEntry`: updated XDR access patterns for `@stellar/stellar-sdk` v17 (`ledgerData.type`, `ledgerData.contractData.val`, `instance.executable.type`) instead of the old `.switch().name` / `.val()` method-call style.
- `package.json`: added `jsdom@25.0.1` devDependency; `npm test` now runs all three test files (36 tests).

### Fixed
- `app.js` `renderBalances`: the old monolith used bare `innerHTML` with unescaped `asset_code`/`asset_issuer`; the refactored version delegates to `src/render.js` which escapes all fields through `escapeHtml`.

<!-- 2026-10-08 -->

### Fixed
- `.eslintrc.json`: added `overrides` so `src/**/*.js` and `app.js` are parsed as ES modules (`sourceType: "module"`) and `tests/**/*.js` as CommonJS scripts (`env.node: true`, `sourceType: "script"`); eliminates four parse errors that failed CI.
- `package.json`: `lint` script now includes `tests/` so test files are also linted.
- `app.js` `strKeyToBytes`: version byte check was `0x02`; corrected to `0x10` (the Stellar strkey version byte for contract addresses, `2 << 3`). Added CRC16-XModem (poly=0x1021, little-endian) checksum validation so corrupt or wrong-prefix keys are rejected instead of silently decoded.
- `app.js` `buildContractInstanceKey`: ScVal discriminant at offset 40 was `11` (`scvU256`); corrected to `20` (`scvLedgerKeyContractInstance`). Verified against `@stellar/stellar-sdk` v17.1.0 `xdr.LedgerKey.contractData(...)` output.
- `package.json`: added `@stellar/stellar-sdk@17.1.0` as a dev-only dependency for the new Soroban unit tests.

### Added
- `tests/soroban.test.js`: 9 unit tests covering `strKeyToBytes` (valid decode, wrong prefix, wrong length, bad checksum, invalid base32 character) and `buildContractInstanceKey` (output matches SDK XDR, discriminant values, durability).

<!-- 2026-10-04 -->

### Added
- `src/utils.js`: pure utility functions extracted from `app.js` (`isValidStellarAddress`, `formatAmount`, `truncateMiddle`, `timeAgo`, `formatNative`, `escapeHtml`) as an ES module.
- `src/api.js`: Horizon and Soroban RPC fetch logic as an ES module.
- `src/render.js`: DOM render functions as an ES module.
- `src/soroban.js`: Soroban XDR helpers and contract inspector as an ES module.
- `tests/utils.test.js`: unit tests for all pure utility functions using `node:test`.
- `.github/workflows/pages.yml`: GitHub Pages deploy workflow for static file publishing.

### Changed
- `index.html`: added SRI hash (`integrity` + `crossorigin="anonymous"`) to the unpkg `@stellar/stellar-sdk@17.1.0` script tag.
- `index.html`: `type="button"` on all buttons.
- `package.json`: added `"test": "node --test tests/utils.test.js"` script.
- `.github/workflows/ci.yml`: added `npm test` step.
- `SECURITY.md`: rewritten to be specific to this repository.
- `CONTRIBUTING.md`: rewritten to be specific to this repository.
- README.md: updated to describe the Soroban panel and the CDN-loaded SDK; added live GitHub Pages URL.

<!-- 2026-09-20 -->

### Added
- Soroban Contract Explorer panel (`index.html`, `app.js`, `styles.css`): enter a contract ID (C...), choose testnet or mainnet, read ledger entries through Soroban RPC `getLedgerEntries`.

### Changed
- Panel decodes entries with `@stellar/stellar-sdk` 17.1.0 loaded from unpkg (no npm dependency or build step): wasm hash and instance-storage count from the contract instance entry, ScVal to native conversion for other entries, `escapeHtml` for rendered values, raw XDR in a collapsible `<details>` element, "(SDK not loaded)" fallback with truncated XDR if the CDN fails.

### Fixed
- ESLint: `Buffer` is not defined (2 places in `app.js`; replaced `Buffer.from(...).toString('hex')` with an `Array.from` hex mapping and removed an unreachable `instanceof Buffer` branch).
- html-validate: `void-style` (2 self-closing inputs) and missing `type='button'` on the search button.

## [0.1.0] - 2026-09-02

### Added
- Stellar public key input with client-side validation (`G[A-Z2-7]{55}` regex) and descriptive error messages
- Horizon API integration for account overview: sequence number, subentry count, home domain, last modified ledger
- Multi-asset balance rendering with XLM-first sorting and formatted amounts (up to 7 decimal places, trailing zeros stripped)
- Recent transactions list with hash truncation, operation count, relative timestamps (`timeAgo`), and success/failure badges
- Paginated "Load More" transactions using Horizon cursor-based pagination
- Copy-to-clipboard button for the full wallet address with visual success/failure feedback
- `truncateMiddle()` utility for scannable address display throughout the UI (balances, transaction hashes)
- Two example address quick-launch buttons for immediate demo use
- Responsive layout supporting desktop and mobile viewports
- Deep links to [Stellar Expert](https://stellar.expert) explorer for each transaction hash
- `CONTRIBUTING.md` — contribution guide
- `LICENSE` — MIT license
- `.github/ISSUE_TEMPLATE/` — bug report and feature request templates

[Unreleased]: https://github.com/unajiogenyi05-hub/stellar-wallet-dashboard/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/unajiogenyi05-hub/stellar-wallet-dashboard/releases/tag/v0.1.0
