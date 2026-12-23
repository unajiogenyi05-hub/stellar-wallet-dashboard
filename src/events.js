/**
 * src/events.js — Contract-event fetch logic for Stellar Wallet Dashboard.
 *
 * Exports the core event-window algorithm so it can be imported directly
 * by both app.js and tests/events.test.js, eliminating the copied
 * implementation that previously lived only in tests/events.test.js.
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
 * Fetch contract events from the Soroban RPC, handling the startLedger
 * boundary automatically.
 *
 * Algorithm:
 *   1. Call getLatestLedger to get the current sequence.
 *   2. Set startLedger = max(latestSeq - EVENTS_LEDGER_WINDOW, 1).
 *   3. Call getEvents with up to 200 results.
 *   4. If the RPC reports startLedger < oldestLedger, retry with oldestLedger.
 *   5. Reverse (oldest-first → newest-first) and return the newest 10.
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
  const result = await rpcFn(rpcUrl, 'getEvents', {
    startLedger,
    filters: [{ type: 'contract', contractIds: [contractId] }],
    pagination: { limit: 200 },
  });

  // Step 4: retry if needed
  const oldestLedger = result && result.oldestLedger;
  let finalResult = result;
  if (oldestLedger && startLedger < oldestLedger) {
    startLedger = oldestLedger;
    finalResult = await rpcFn(rpcUrl, 'getEvents', {
      startLedger,
      filters: [{ type: 'contract', contractIds: [contractId] }],
      pagination: { limit: 200 },
    });
  }

  // Step 5: reverse (newest-first) and cap at 10
  const allEvents = (finalResult && finalResult.events) || [];
  const events = allEvents.slice().reverse().slice(0, 10);

  return { events, startLedgerUsed: startLedger };
}
