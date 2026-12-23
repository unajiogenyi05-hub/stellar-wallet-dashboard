/**
 * src/loadmore.js — Load-More state for Stellar Wallet Dashboard.
 *
 * Encapsulates the per-search state needed by the "Load More" button:
 * the next-page URL and the network frozen at search time.
 *
 * The network value is captured once when a new search begins and never
 * changes until the next search, so changing the network checkbox after
 * a search does not affect explorer links or fetch behaviour for that
 * session's Load More calls.
 *
 * Pure module; no DOM, no network calls.
 */

'use strict';

/**
 * Create a new Load-More session object, capturing the network at search time.
 *
 * @param {string} network — 'mainnet' | 'testnet', frozen for this search
 * @param {string|null} nextUrl — the cursor URL from txPage._links.next.href
 * @returns {{ network: string, nextUrl: string|null }}
 */
export function createLoadMoreSession(network, nextUrl) {
  return { network, nextUrl };
}

/**
 * Return an updated session after a successful page load.
 *
 * @param {object} session — existing session from createLoadMoreSession
 * @param {string|null} nextUrl — next cursor URL, or null if last page
 * @returns {{ network: string, nextUrl: string|null }}
 */
export function advanceLoadMoreSession(session, nextUrl) {
  return { network: session.network, nextUrl };
}
