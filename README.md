# Stellar Wallet Dashboard

A static web dashboard for exploring Stellar wallets and Soroban smart contracts.
Enter a Stellar public key to view balances, recent transactions, and account details
via the Horizon API. Enter a Soroban contract ID to inspect its on-chain ledger entries
and recent events via the Soroban RPC.

[![CI](https://github.com/unajiogenyi05-hub/stellar-wallet-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/unajiogenyi05-hub/stellar-wallet-dashboard/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Live:** https://unajiogenyi05-hub.github.io/stellar-wallet-dashboard/

> **⚠️ UNAUDITED SOFTWARE**  
> This project has not undergone a formal security audit. It is provided as-is for educational and demonstration purposes. Use it at your own risk. See [SECURITY.md](SECURITY.md) for the full disclaimer.

---

## Features

**Horizon wallet panel**
- Enter any Stellar public key (G...) to look up the account
- Balances: all assets held, XLM-first, formatted amounts
- Recent transactions: hash, operation count, relative timestamps, success/failure badges
- Account details: sequence number, subentry count, home domain, last modified ledger
- Paginated "Load More" using Horizon cursor-based pagination
- "Use Testnet" checkbox switches the Horizon lookup between mainnet and testnet (the transaction explorer links follow)
- Timeout, rate-limit (429), network-failure and not-found errors are shown as messages

**Soroban Contract Explorer panel**
- Enter a contract ID (C...; the checksum is verified) and choose Testnet or Mainnet (separate checkbox from the wallet panel)
- Reads the contract instance entry via Soroban RPC `getLedgerEntries`
- Decodes entries using `@stellar/stellar-sdk` 17.1.0 loaded from unpkg:
  - Wasm hash and instance-storage entry count from the contract instance entry
  - `scValToNative` conversion for other data entries
  - Raw XDR in a collapsible `<details>` element for inspection
- "Recent Events" view using `getEvents`, decoded with the same SDK
- `(SDK not loaded)` fallback with truncated XDR if the CDN script fails to load

> **Note:** The Soroban panel shows the contract instance entry and decodes XDR client-side. It has been verified against the demo-counter contract on testnet (contract `CCH3W2WUSEKFE2VPMJ6B7MG5YBUN36VBSCPKVDCAYELNAXZMSO66RMEN`, ledgers 6399046–6399049; see [docs/testnet-run.md](docs/testnet-run.md)) and against mocked responses. Treat it as an inspection tool, not a production data source.

---

## Quick Start

The app uses ES modules (`<script type="module">`). Browsers block ES modules loaded from a `file://` URL, so you must serve the files over HTTP:

```bash
git clone https://github.com/unajiogenyi05-hub/stellar-wallet-dashboard.git
cd stellar-wallet-dashboard
python3 -m http.server 8080
# then visit http://localhost:8080
```

Alternatively, if you have Node installed:

```bash
npm ci
npm start   # runs: npx serve .
```

---

## Tech Stack

| Layer     | Technology |
|-----------|------------|
| Structure | HTML5 |
| Styling   | Vanilla CSS (CSS variables) |
| Logic     | Vanilla JavaScript (ES modules, no build step) |
| Horizon   | [Stellar Horizon REST API](https://developers.stellar.org/docs/data/apis/horizon) |
| Soroban   | [Soroban JSON-RPC](https://developers.stellar.org/docs/data/apis/rpc) |
| XDR decoding | `@stellar/stellar-sdk` 17.1.0 from unpkg CDN (with SRI) |

---

## API Used

| Purpose | Endpoint |
|---------|----------|
| Account info | `GET https://horizon.stellar.org/accounts/{address}` |
| Transactions | `GET https://horizon.stellar.org/accounts/{address}/transactions` |
| Testnet account | `GET https://horizon-testnet.stellar.org/accounts/{address}` |
| Ledger entries | `POST https://soroban-testnet.stellar.org` (`getLedgerEntries`) |
| Contract events | `POST https://soroban-testnet.stellar.org` (`getEvents`) |
| Mainnet RPC | `POST https://soroban-mainnet.stellar.org` |

---

## Demo Contract

`contracts/demo-counter/` contains a small Soroban contract written in Rust.
It is provided for **demonstration purposes only** — it is not audited and is not
required by the dashboard. The dashboard is read-only and never interacts with
any deployed contract.

The contract is a counter with:
- **Instance storage** for the admin address (set at deploy time by `__constructor`)
- **Persistent storage** for the counter value (survives TTL cycles)
- **Events** emitted on `increment` and `reset`
- `require_auth` on every call that changes state; non-admin callers are rejected
  by the host before Rust code runs — there is no `Unauthorized` error
- TTL extension on every write: threshold ~60 days, extend-to ~180 days
  (sized against mainnet `min_persistent_ttl` = 2,073,600 ledgers and
  `max_entry_ttl` = 3,110,400 ledgers, per the
  [Stellar resource limits docs](https://developers.stellar.org/docs/networks/resource-limits-fees),
  read 2026-12-03)
- Typed errors (`Overflow` only)

It uses `soroban-sdk 30.1.0` and `stellar-cli 30.1.0` (pinned to match).
Rust unit tests cover every function, including the non-admin-rejected case,
error cases, and emitted events.

```bash
cd contracts/demo-counter
cargo test                   # run unit tests
cargo fmt --check            # check formatting
cargo clippy -- -D warnings  # lint
stellar contract build       # WASM build (requires stellar-cli 30.1.0 on PATH)
```

Install stellar-cli 30.1.0 from the [GitHub releases page](https://github.com/stellar/stellar-cli/releases/tag/v30.1.0) (pre-built binary, no Rust compilation needed).

---

## Project Structure

```
stellar-wallet-dashboard/
├── index.html              # Main HTML page
├── styles.css              # All CSS styles
├── app.js                  # Orchestrator: wires DOM events to src/ modules
├── src/
│   ├── utils.js            # Pure utility functions (no DOM/network)
│   ├── api.js              # Horizon and Soroban RPC fetch functions
│   ├── render.js           # DOM render functions
│   ├── soroban.js          # XDR decoding helpers (SDK-dependent)
│   ├── strkey.js           # CRC16, strKeyToBytes, buildContractInstanceKey (pure, no DOM)
│   ├── events.js           # fetchContractEventsLogic, EVENTS_LEDGER_WINDOW (pure, no DOM)
│   ├── wallet.js           # runWalletSearch, runLoadMore (pure async, I/O injected)
│   └── loadmore.js         # createLoadMoreSession, advanceLoadMoreSession (pure, no DOM)
├── tests/
│   ├── utils.test.js       # node:test unit tests for src/utils.js
│   ├── soroban.test.js     # strKeyToBytes and buildContractInstanceKey (imports src/strkey.js)
│   ├── render.test.js      # renderAccount, renderBalances, renderTransactions via jsdom (imports src/render.js)
│   ├── events.test.js      # fetchContractEventsLogic fetch/retry algorithm (imports src/events.js)
│   ├── fixes.test.js       # Regression tests for decodeXdrEntry and network-snapshot bugs
│   ├── api.test.js         # fetchAccount, fetchTransactions, sorobanRpc (all error paths)
│   ├── app.test.js         # runWalletSearch, runLoadMore, decodeEvent (src/wallet.js, etc.)
│   ├── wasm-hash.test.js   # decodeXdrEntry wasm-hash decode with real SDK XDR
│   └── integration.test.js # jsdom end-to-end: index.html + app.js with fetch mocked
├── contracts/
│   └── demo-counter/       # Demo Soroban contract (Rust, not audited, not required)
│       ├── Cargo.toml
│       ├── Cargo.lock
│       └── src/lib.rs
├── docs/
│   └── testnet-run.md      # Verbatim record of testnet runs (WASM build, deploy, increment, reset, events)
├── scripts/
│   └── demo.sh             # End-to-end testnet demo script (requires stellar-cli 30.1.0)
├── README.md
├── CHANGELOG.md
├── SECURITY.md
├── CONTRIBUTING.md
├── package.json
├── .eslintrc.json
├── .htmlvalidate.json
└── .github/
    └── workflows/
        ├── ci.yml          # ESLint + html-validate + JS tests + Rust checks (fmt, clippy, test, WASM via stellar contract build)
        └── pages.yml       # Deploy to GitHub Pages after CI succeeds on main (workflow_run trigger)
```

---

## Development

```bash
# Install dev tools
npm ci

# Run JavaScript unit tests (119 tests; Node 22 or newer)
npm test

# Lint
npm run lint

# Validate HTML
npx html-validate index.html

# Demo contract (requires Rust stable + stellar-cli 30.1.0)
cd contracts/demo-counter
cargo test
stellar contract build
```

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

This is a read-only dashboard. It never requests or stores private keys.
See [SECURITY.md](SECURITY.md).

## License

MIT
