/**
 * src/wallet.js — Wallet search and Load-More flow for Stellar Wallet Dashboard.
 *
 * Exports two async functions that contain the search and load-more logic.
 * All I/O and rendering dependencies are injected so the functions are
 * testable without a real DOM or network.
 *
 * app.js wires these to the actual DOM elements and API functions.
 */

'use strict';

import { TX_PAGE_SIZE } from './api.js';
import { createLoadMoreSession, advanceLoadMoreSession } from './loadmore.js';

/**
 * @typedef {Object} WalletDeps
 * @property {Function} fetchAccount        - (address, horizonUrl) => Promise<account>
 * @property {Function} fetchTransactions   - (address, horizonUrl, pageUrl?) => Promise<txPage>
 * @property {Function} renderAccount       - (account) => void
 * @property {Function} renderBalances      - (balances) => void
 * @property {Function} renderNetworkBadge  - (label) => void
 * @property {Function} renderTransactions  - (txs, append, network) => void
 * @property {Function} setTxCount          - (n) => void
 */

/**
 * Run the wallet-lookup flow.
 *
 * Reads the network ONCE at the start (before any await) and uses that
 * snapshot for all subsequent work, including the Load-More session.
 * This ensures that toggling the network checkbox during a pending fetch
 * does not corrupt the results.
 *
 * @param {object} opts
 * @param {string}       opts.address       - Stellar public key
 * @param {string}       opts.horizonUrl    - Horizon base URL, read once here
 * @param {string}       opts.horizonTestnetUrl - Testnet Horizon URL (for comparison)
 * @param {WalletDeps}   opts.deps          - injected functions
 * @returns {Promise<{ session: object|null, error: string|null }>}
 *   session — a loadMoreSession if more pages exist, else null
 *   error   — user-facing error string on failure, else null
 */
export async function runWalletSearch({ address, horizonUrl, horizonTestnetUrl, deps }) {
  // ── Snapshot the network BEFORE any await ──────────────────────────────────
  // Any checkpoint between here and the last use of `network` could allow the
  // checkbox to change `horizonUrl`.  Capturing it here makes all downstream
  // work consistent regardless of when the user toggles.
  const network = horizonUrl === horizonTestnetUrl ? 'testnet' : 'mainnet';

  try {
    const [account, txPage] = await Promise.all([
      deps.fetchAccount(address, horizonUrl),
      deps.fetchTransactions(address, horizonUrl),
    ]);

    deps.renderAccount(account);
    deps.renderBalances(account.balances);
    deps.renderNetworkBadge(network === 'testnet' ? 'Testnet' : 'Mainnet');

    const txs = txPage._embedded?.records ?? [];
    deps.setTxCount(txs.length);
    deps.renderTransactions(txs, false, network);

    const nextHref = txPage._links?.next?.href;
    const session = (nextHref && txs.length === TX_PAGE_SIZE)
      ? createLoadMoreSession(network, nextHref)
      : null;

    return { session, error: null };
  } catch (err) {
    return { session: null, error: err.message || 'Something went wrong. Please try again.' };
  }
}

/**
 * Run one Load-More page fetch.
 *
 * Uses the network frozen in `session` — does not read horizonUrl again.
 *
 * @param {object} opts
 * @param {string}       opts.address       - Stellar public key (for the fetch)
 * @param {string}       opts.horizonUrl    - Horizon base URL (for the fetch call; cursor URL takes precedence)
 * @param {object}       opts.session       - loadMoreSession from createLoadMoreSession
 * @param {WalletDeps}   opts.deps          - injected functions
 * @returns {Promise<{ session: object|null, error: string|null }>}
 */
export async function runLoadMore({ address, horizonUrl, session, deps }) {
  if (!session || !session.nextUrl) return { session: null, error: null };

  try {
    const txPage = await deps.fetchTransactions(address, horizonUrl, session.nextUrl);
    const txs = txPage._embedded?.records ?? [];

    // Use the frozen network from the session, not the current horizonUrl.
    deps.renderTransactions(txs, true, session.network);

    const nextHref = txPage._links?.next?.href;
    const nextSession = (nextHref && txs.length === TX_PAGE_SIZE)
      ? advanceLoadMoreSession(session, nextHref)
      : null;

    return { session: nextSession, error: null };
  } catch (err) {
    return { session, error: err.message || 'Failed to load more transactions.' };
  }
}
