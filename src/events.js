/**
 * src/events.js — Contract-event fetch logic for Stellar Wallet Dashboard.
 *
 * Exports the core event-window algorithm so it can be imported by both
 * app.js and tests/events.test.js from the same source of truth.
 *
 * No DOM dependency; callers supply the RPC function and receive the raw
 * result object (rendering is left to app.js).
 */

'use strict';

/**
 * ~24-hour ledger window.
 * Stellar closes ~1 ledger every 5 seconds → 17 280 per day.
 * @type {number}
 */
export const EVENTS_LEDGER_WINDOW = 17280;

/**
 * Maximum ledgers the RPC will scan per getEvents request.
 * The Soroban RPC enforces a 10 000-ledger scan limit per call.  When the
 * desired window is wider than this we must page through multiple requests
 * using the cursor returned in each response, omitting startLedger on every
 * page after the first.
 * @type {number}
 */
export const EVENTS_PAGE_LEDGER_LIMIT = 10000;

/**
 * Fetch contract events from the Soroban RPC, handling the startLedger
 * boundary and the 10 000-ledger-per-request scan limit automatically.
 *
 * Algorithm:
 *   1. Call getLatestLedger to get the current sequence (latestSeq).
 *   2. Set startLedger = max(latestSeq - EVENTS_LEDGER_WINDOW, 1).
 *   3. If startLedger < oldestLedger from the first response, retry once
 *      with oldestLedger as the floor (existing behaviour, unchanged).
 *   4. After each page, if the response latestLedger has not yet been
 *      reached and the response contains a cursor, send another request
 *      omitting startLedger and passing the cursor via pagination.cursor.
 *      Stop if the cursor does not advance (safety guard against an RPC
 *      that returns the same cursor repeatedly).
 *   5. Accumulate all events across pages, then reverse (oldest→newest)
 *      and return the newest 10.
 *
 * @param {string} contractId
 * @param {Function} rpcFn — async (url, method, params) => result
 * @param {string} rpcUrl
 * @returns {Promise<{ events: object[], startLedgerUsed: number }>}
 */
export async function fetchContractEventsLogic(contractId, rpcFn, rpcUrl) {
  // Step 1: get latest ledger
  const ledgerInfo = await rpcFn(rpcUrl, 'getLatestLedger', {});
  const latestSeq = (ledgerInfo && ledgerInfo.sequence) ? ledgerInfo.sequence : 0;

  // Step 2: compute start ledger
  let startLedger = Math.max(latestSeq - EVENTS_LEDGER_WINDOW, 1);

  // Step 3: first fetch
  const firstResult = await rpcFn(rpcUrl, 'getEvents', {
    startLedger,
    filters: [{ type: 'contract', contractIds: [contractId] }],
    pagination: { limit: 200 },
  });

  // Retry if startLedger precedes the RPC's oldest retained ledger
  const oldestLedger = firstResult && firstResult.oldestLedger;
  let pageResult = firstResult;
  if (oldestLedger && startLedger < oldestLedger) {
    startLedger = oldestLedger;
    pageResult = await rpcFn(rpcUrl, 'getEvents', {
      startLedger,
      filters: [{ type: 'contract', contractIds: [contractId] }],
      pagination: { limit: 200 },
    });
  }

  // Step 4: paginate until the response's latestLedger is reached
  const allEvents = [];
  let lastCursor = null;

  while (pageResult) {
    const pageEvents = (pageResult.events) || [];
    allEvents.push(...pageEvents);

    // The last event on this page is the cursor candidate
    const lastEvent = pageEvents[pageEvents.length - 1];
    const nextCursor = lastEvent && lastEvent.cursor ? lastEvent.cursor : null;

    // latestLedger reported in this response — once reached we have everything
    const pageLatestLedger = pageResult.latestLedger;

    // Stop conditions:
    //  • no events on this page (nothing left to scan)
    //  • no cursor to advance with
    //  • cursor did not advance (RPC safety guard)
    //  • the page already covers up to latestLedger
    if (
      pageEvents.length === 0 ||
      !nextCursor ||
      nextCursor === lastCursor ||
      (pageLatestLedger && lastEvent && lastEvent.ledger >= pageLatestLedger)
    ) {
      break;
    }

    lastCursor = nextCursor;

    // Fetch next page: omit startLedger, pass cursor
    pageResult = await rpcFn(rpcUrl, 'getEvents', {
      filters: [{ type: 'contract', contractIds: [contractId] }],
      pagination: { limit: 200, cursor: nextCursor },
    });
  }

  // Step 5: reverse (newest-first) and cap at 10
  const events = allEvents.slice().reverse().slice(0, 10);

  return { events, startLedgerUsed: startLedger };
}
