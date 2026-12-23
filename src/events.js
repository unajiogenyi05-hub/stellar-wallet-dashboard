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
 * Maximum ledgers the Soroban RPC will scan per getEvents request.
 * @type {number}
 */
export const EVENTS_PAGE_LEDGER_LIMIT = 10000;

/**
 * Decode the ledger number from a Soroban RPC cursor string.
 *
 * The cursor is a decimal string of the form "<19 digits>-<10 digits>".
 * The ledger number is the 19-digit integer shifted right by 32 bits:
 *
 *   ledger = BigInt(cursor.split('-')[0]) >> 32n
 *
 * @param {string} cursor
 * @returns {number} ledger sequence number, or -1 if the cursor is invalid
 */
export function cursorToLedger(cursor) {
  if (typeof cursor !== 'string') return -1;
  const idx = cursor.indexOf('-');
  if (idx === -1) return -1;
  try {
    return Number(BigInt(cursor.slice(0, idx)) >> 32n);
  } catch {
    return -1;
  }
}

/**
 * Fetch contract events from the Soroban RPC, handling the startLedger
 * boundary and the 10 000-ledger-per-request scan limit automatically.
 *
 * Algorithm:
 *   1. Call getLatestLedger to get the current sequence (latestSeq).
 *   2. Set startLedger = max(latestSeq - EVENTS_LEDGER_WINDOW, 1).
 *   3. Call getEvents with startLedger.  If the RPC reports
 *      startLedger < oldestLedger, retry once with oldestLedger.
 *   4. After each page, read result.cursor (top-level field on the
 *      response — events themselves carry no cursor).  Decode the cursor
 *      to a ledger number.  If that ledger is below latestLedger, send
 *      another request omitting startLedger and passing
 *      pagination.cursor.  Stop when:
 *        • result.cursor is absent or unchanged (stuck-cursor guard)
 *        • the cursor's decoded ledger >= latestLedger
 *   5. Accumulate all events across pages, reverse (oldest→newest), and
 *      return the newest 10.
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
  let pageResult = await rpcFn(rpcUrl, 'getEvents', {
    startLedger,
    filters: [{ type: 'contract', contractIds: [contractId] }],
    pagination: { limit: 200 },
  });

  // Retry if startLedger precedes the RPC's oldest retained ledger
  const oldestLedger = pageResult && pageResult.oldestLedger;
  if (oldestLedger && startLedger < oldestLedger) {
    startLedger = oldestLedger;
    pageResult = await rpcFn(rpcUrl, 'getEvents', {
      startLedger,
      filters: [{ type: 'contract', contractIds: [contractId] }],
      pagination: { limit: 200 },
    });
  }

  // Step 4: paginate using result.cursor until it reaches latestLedger
  const allEvents = [];
  let lastCursor = null;

  while (pageResult) {
    const pageEvents = pageResult.events || [];
    allEvents.push(...pageEvents);

    // The cursor lives on the result object, not on individual events.
    const nextCursor = pageResult.cursor || null;

    // Stop: no cursor returned, or cursor is unchanged (stuck-cursor guard)
    if (!nextCursor || nextCursor === lastCursor) break;

    // Decode the ledger the cursor points to
    const cursorLedger = cursorToLedger(nextCursor);

    // Stop: cursor has advanced past (or reached) latestLedger — full window covered
    if (cursorLedger >= latestSeq) break;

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
