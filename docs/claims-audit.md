# Claims Audit

Every factual claim about the behaviour of this project drawn from `README.md`
and `SECURITY.md`, with the automated test or code location that proves each
one.  Where only a manual check is possible that is stated explicitly.

Claims that lacked any proof when this audit was written either had a test
added, were reworded to match the code, or were removed.  Those changes are
noted inline.

---

## How to read this document

Each row gives:

| Column | Meaning |
|--------|---------|
| **Claim** | Quoted or paraphrased from README / SECURITY |
| **Source** | File and section the claim appears in |
| **Proof** | Test name + file, or code location + file |
| **Notes** | Anything that cannot be automated |

A "proof" is automated unless the **Notes** column says **MANUAL ONLY**.

---

## README.md claims

### Quick Start

| # | Claim | Proof |
|---|-------|-------|
| R1 | The app uses `<script type="module">` and must be served over HTTP (ES modules fail from `file://`) | **Code:** `index.html` line 229 — `<script type="module" src="app.js">`. Browser restriction is documented at MDN; the README was updated in this PR to remove the misleading `open index.html` instruction. **MANUAL ONLY**: actually opening without a server confirms the error. |
| R2 | `python3 -m http.server 8080` works as a local server | **MANUAL ONLY** — requires running in a shell. |
| R3 | `npm start` runs `npx serve .` | **Code:** `package.json` `scripts.start`. |

### Features — Horizon wallet panel

| # | Claim | Proof |
|---|-------|-------|
| R4 | Accepts any Stellar public key (G..., 56 chars) | **Code:** `src/utils.js` `isValidStellarAddress` — regex `^G[A-Z2-7]{55}$`. **Tests:** `tests/utils.test.js` — `isValidStellarAddress: valid G-address returns true`, `isValidStellarAddress: invalid address returns false`, `isValidStellarAddress: C-contract id returns false`. |
| R5 | Displays all balances, XLM first, formatted amounts | **Code:** `src/render.js` `renderBalances` — sorts native first, calls `formatAmount`. **Tests:** `tests/render.test.js` — `renderBalances: XLM sorts before other assets`, `renderBalances: renders XLM balance`, `renderBalances: renders non-native asset`. |
| R6 | Displays recent transactions: hash, operation count, relative timestamps, success/failure badges | **Code:** `src/render.js` `renderTransactions`. **Tests:** `tests/render.test.js` — `renderTransactions: renders a successful transaction`, `renderTransactions: renders a failed transaction`, `renderTransactions: operation count is shown in .tx-ops`, `renderTransactions: singular operation label for count of 1`, `renderTransactions: relative timestamp appears in .tx-time`. |
| R7 | Displays account details: sequence number, subentry count, home domain, last modified ledger | **Code:** `src/render.js` `renderAccount`. **Tests:** `tests/render.test.js` — `renderAccount: renders plain account fields`, `renderAccount: missing home_domain shows em-dash`. |
| R8 | Paginated "Load More" using Horizon cursor-based pagination | **Code:** `src/wallet.js` `runLoadMore`, `src/loadmore.js`. **Tests:** `tests/app.test.js` — `runLoadMore: multi-page produces next session with updated cursor`, `runLoadMore: last page produces null next session`. **Integration:** `tests/integration.test.js` — `integration: Load More appends transaction rows`. |
| R9 | "Use Testnet" checkbox switches Horizon between mainnet and testnet | **Code:** `app.js` `horizonTestnetToggle` change listener. **Integration:** `tests/integration.test.js` — `integration: Load More links stay on original network after checkbox toggle`, `integration: testnet checkbox sends next search to testnet Horizon`. |
| R10 | Transaction explorer links follow the network (mainnet vs testnet) | **Code:** `src/render.js` `renderTransactions` — `explorerBase` set from `network` param. **Tests:** `tests/render.test.js` — `renderTransactions: testnet uses testnet explorer links`. |
| R11 | Network is frozen at search time; toggling the checkbox during a pending fetch does not corrupt results | **Code:** `src/wallet.js` `runWalletSearch` — `network` captured before first `await`. **Tests:** `tests/fixes.test.js` — `Bug B case (a): runWalletSearch gives correct network when horizonUrl changes during fetch`, `Bug B case (b): runLoadMore gives correct network when horizonUrl changes before Load More`, `runWalletSearch: testnet search stays testnet even when horizonUrl changes to mainnet`. |
| R12 | Timeout, rate-limit (429), network-failure, and not-found errors are shown as messages | **Code:** `src/api.js` `fetchWithTimeout`, `fetchAccount`, `fetchTransactions`, `sorobanRpc`. **Tests:** `tests/api.test.js` — `fetchAccount: AbortError throws "Request timed out"`, `fetchAccount: 404 throws "Account not found"`, `fetchAccount: 429 with Retry-After header includes wait seconds`, `fetchAccount: non-AbortError network failure throws "Network error"`. |

### Features — Soroban Contract Explorer panel

| # | Claim | Proof |
|---|-------|-------|
| R13 | Accepts contract IDs (C..., 56 chars); checksum is verified | **Code:** `src/utils.js` `isValidContractId` (regex), `src/strkey.js` `strKeyToBytes` (CRC16-XModem check). **Tests:** `tests/utils.test.js` — `isValidContractId: valid C-address returns true`, `isValidContractId: G-address returns false`. `tests/soroban.test.js` — `strKeyToBytes: returns null for bad checksum`, `strKeyToBytes: returns null for invalid base32 character`. |
| R14 | Reads contract instance entry via Soroban RPC `getLedgerEntries` | **Code:** `app.js` `inspectContract` calls `sorobanRpc(rpcUrl, 'getLedgerEntries', ...)`. **Tests:** `tests/api.test.js` — `sorobanRpc: sends correct JSON-RPC body`, `sorobanRpc: success returns result field`. **Integration:** `tests/integration.test.js` — `integration: contract inspector calls getLedgerEntries RPC method`. |
| R15 | Decodes entries using `@stellar/stellar-sdk` 17.1.0 from unpkg with SRI | **Code:** `index.html` line 227 — `integrity="sha384-..."` and `crossorigin="anonymous"`. **MANUAL ONLY**: verifying that the browser enforces the SRI hash requires network testing. |
| R16 | Wasm hash decoded from contract instance entry | **Code:** `src/soroban.js` `decodeXdrEntry` reads `exec.wasmHash.value`. **Tests:** `tests/wasm-hash.test.js` — `decodeXdrEntry (wasm contract): wasmHash is the correct 64-char hex string`. |
| R17 | `isStellarAsset` flag set for built-in stellar_asset contracts (no wasm) | **Code:** `src/soroban.js` `decodeXdrEntry`. **Tests:** `tests/wasm-hash.test.js` — `decodeXdrEntry (stellar_asset contract): wasmHash is null and isStellarAsset is true`. |
| R18 | `scValToNative` conversion for data entries | **Code:** `src/soroban.js` `decodeXdrEntry` fallback branch. **Tests:** `tests/fixes.test.js` — `decodeXdrEntry: SDK present + invalid XDR → decoded does NOT say "SDK not loaded"`. `tests/wasm-hash.test.js` — `decodeXdrEntry (data entry): scValToNative converts i128 value to native bigint string`. |
| R19 | Raw XDR in a collapsible `<details>` element | **Code:** `app.js` `inspectContract` — creates `<details>` with `<summary>Raw XDR</summary>`. **Integration:** `tests/integration.test.js` — `integration: contract inspector renders <details> with "Raw XDR" summary`. |
| R20 | "Recent Events" via `getEvents`, decoded with the same SDK | **Code:** `app.js` `fetchContractEvents` → `fetchContractEventsLogic`, `decodeEvent`. **Tests:** `tests/events.test.js` (8 tests), `tests/app.test.js` — `decodeEvent: real RPC wire format — value is a plain base64 string, topic and value decoded`. **Integration:** `tests/integration.test.js` — `integration: contract inspector calls getEvents for recent events`. |
| R21 | `event.value` read as a plain base64 string (not `{xdr:"…"}`) | **Code:** `src/soroban.js` `decodeEvent` — `typeof event.value === 'string'` check. **Tests:** `tests/app.test.js` — `decodeEvent: real RPC wire format — value is a plain base64 string, topic and value decoded`. Verified against live testnet response (contract `CCH3W2WUSEKFE2VPMJ6B7MG5YBUN36VBSCPKVDCAYELNAXZMSO66RMEN`, ledgers 6399047–6399049; see `docs/testnet-run.md`). |
| R22 | `(SDK not loaded)` fallback with truncated XDR if the CDN script fails | **Code:** `src/soroban.js` `decodeXdrEntry` and `decodeEvent` — both check `window.StellarSdk` before proceeding. **Tests:** `tests/fixes.test.js` — `decodeXdrEntry: SDK absent → decoded says "SDK not loaded"`. `tests/app.test.js` — `decodeEvent: SDK absent → topic and value include "SDK not loaded"`. |
| R23 | Soroban panel verified against demo-counter contract on testnet (ledgers 6399046–6399049) | **MANUAL ONLY**: see `docs/testnet-run.md` for the verbatim run record. |

### Tech Stack

| # | Claim | Proof |
|---|-------|-------|
| R24 | Vanilla JavaScript, ES modules, no build step | **Code:** `index.html` `<script type="module">`, `src/*.js` use `import`/`export`. No bundler config file exists. **MANUAL ONLY**: absence of a build step cannot be confirmed by a test. |
| R25 | `@stellar/stellar-sdk` 17.1.0 from unpkg CDN with SRI | **Code:** `index.html` line 226–228 — `src="https://unpkg.com/@stellar/stellar-sdk@17.1.0/..."`, `integrity="sha384-..."`. |

### Project Structure

| # | Claim | Proof |
|---|-------|-------|
| R26 | All files listed in Project Structure exist | **Script:** `scripts/check_claims.sh` — enumerates every file and directory named in the structure block and exits non-zero if any is missing. Run in CI. |

### Development section

| # | Claim | Proof |
|---|-------|-------|
| R27 | `npm test` runs 127 tests | **Code:** `package.json` `scripts.test` lists all 9 test files. Run `npm test` to confirm current count; CI enforces that no test fails. |
| R28 | Node 22 or newer required | **Code:** `package.json` `engines.node` = `">=22.0.0"`. |
| R29 | `npm run lint` runs ESLint over `app.js src/ tests/` | **Code:** `package.json` `scripts.lint`. |

---

## SECURITY.md claims

### Data Architecture

| # | Claim | Proof |
|---|-------|-------|
| S1 | Private keys: never requested, accepted, or processed | **Code:** grep `private.key\|seed.phrase\|type.*password\|input.*password` across all `.js` and `.html` files returns nothing. **MANUAL ONLY**: complete absence of a UI element requesting a private key requires visual inspection. |
| S2 | Seed phrases: never requested, accepted, or processed | Same as S1. |
| S3 | No backend server; requests go directly from the browser | **Code:** `src/api.js` — all calls use browser `fetch` to `horizon.stellar.org` / `soroban-testnet.stellar.org` / `soroban-mainnet.stellar.org`. No server-side code or proxy exists in the repository. **MANUAL ONLY**: absence of a server cannot be confirmed by a unit test. |
| S4 | No `localStorage`, `sessionStorage`, cookies, or IndexedDB | **Code:** grep `localStorage\|sessionStorage\|cookie\|IndexedDB` across `src/*.js`, `app.js`, `index.html` returns nothing. |
| S5 | Only public keys and contract IDs are transmitted | **Code:** `src/api.js` — `fetchAccount` and `fetchTransactions` use the address in the URL path; `sorobanRpc` sends the contract ID in the JSON body. No other user-supplied data is sent. **MANUAL ONLY**: network inspection in browser DevTools can verify this at runtime. |
| S6 | No third-party tracking | **Code:** `index.html` has one external script (`@stellar/stellar-sdk` from unpkg) and no analytics, pixel, or tracking snippet. Grep for `analytics\|gtag\|_gaq\|fbq\|track` in all source files returns nothing. **MANUAL ONLY**: runtime network traffic inspection is the definitive check. |
| S7 | `@stellar/stellar-sdk` loaded from unpkg with Subresource Integrity hash | **Code:** `index.html` line 226–228 — `integrity="sha384-..."` and `crossorigin="anonymous"`. |

### Scope — In scope

| # | Claim | Proof |
|---|-------|-------|
| S8 | XSS via Horizon API data is in-scope | **Code:** `src/render.js` uses `escapeHtml` on all API-supplied fields rendered via `innerHTML`; the remaining fields use `textContent`. **Tests:** `tests/render.test.js` — `renderBalances: hostile asset_code produces no script or img nodes`, `renderBalances: hostile asset_issuer produces no injected nodes`, `renderAccount: hostile home_domain is stored as text, no img node created`, `renderAccount: hostile account_id is stored as text`, `renderTransactions: hostile tx hash is set as textContent, no injected nodes`, `renderTransactions: hostile memo_type is set as textContent`. |

---

## Claims changed or removed in this PR

| Item | Original text | Change |
|------|---------------|--------|
| README Quick Start | "No installation needed" / `open index.html` | Removed. Replaced with a server-required notice and `python3 -m http.server 8080` / `npm start`. ES modules fail from `file://` and the original instructions would not work. |
| CONTRIBUTING.md | "This project requires zero build tools. … `open index.html`" | Rewritten. Added `npm ci`, `npm test`, `npm run lint`, `npx html-validate`, and the Rust checks. Removed the `open index.html` instructions for the same reason. |
| CONTRIBUTING.md PR checklist | "I tested the change in a browser" | Replaced with "`npm test`, `npm run lint`, and `npx html-validate index.html` all pass", which is what CI actually checks. |
