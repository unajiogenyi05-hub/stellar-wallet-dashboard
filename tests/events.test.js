/**
 * tests/events.test.js — Unit tests for src/events.js
 *
 * Imports the real fetchContractEventsLogic from src/events.js.
 * No copied implementation.
 *
 * Verifies:
 *   1.  getEvents first request includes a positive startLedger
 *   2.  startLedger = latestLedger - EVENTS_LEDGER_WINDOW
 *   3.  Retry fires when startLedger < oldestLedger
 *   4.  Returns newest 10 events (reversed order) from 25
 *   5.  Returns 0 events when every page is empty and cursor covers the window
 *   6.  Caps at 10 when RPC returns fewer than 200 events
 *   7.  Paginates past the 10 000-ledger limit: first page is empty, single
 *       event sits 10 ledgers below latest — found on the cursor page.
 *       Demonstrates the fix is needed: PR 37's code (cursor from event)
 *       returns 0 events for this input.
 *   8.  Stops paginating when result.cursor does not advance.
 *
 * Run with: node --test tests/events.test.js
 *
 * Fake-RPC contract (mirrors the real Soroban RPC):
 *   - Scans at most EVENTS_PAGE_LEDGER_LIMIT (10 000) ledgers per call.
 *   - Returns result.cursor as "<19 decimal digits>-<10 decimal digits>".
 *     The 19-digit integer encodes the last-scanned ledger:
 *       cursor_int = BigInt(ledger) << 32n  (suffix "0000000000" means 0xFFFFFFFF-capped tx/op)
 *     Formatted with leading zeros to 19 digits, dash, suffix padded to 10 digits.
 *   - Events carry NO cursor field of their own.
 */

'use strict';

const { test } = require('node:test');
const assert   = require('node:assert/strict');
const { pathToFileURL } = require('url');
const { resolve } = require('path');

async function loadEvents() {
  const url = pathToFileURL(resolve(__dirname, '../src/events.js')).href;
  return import(url);
}

// ── Fake-RPC helpers ──────────────────────────────────────────────────────────

/**
 * Encode a ledger number to the 19-digit cursor prefix, right-padded with
 * the max suffix "4294967295" (0xFFFFFFFF) to represent "end of ledger".
 * This matches the real Soroban RPC format: "<19 digits>-<10 digits>".
 *
 * @param {number} ledger
 * @returns {string}
 */
function ledgerToCursor(ledger) {
  const prefix = (BigInt(ledger) << 32n).toString().padStart(19, '0');
  return `${prefix}-4294967295`;
}

/**
 * Build a fake Soroban RPC function that:
 *  - Enforces a 10 000-ledger scan limit per getEvents call.
 *  - Returns result.cursor (never puts cursor on events).
 *  - Puts events only in ledgers listed in `eventsMap` (ledger → event[]).
 *
 * @param {number} latestSeq
 * @param {Map<number, object[]>} eventsMap  ledger → array of event objects
 * @returns {Function} async rpcFn(url, method, params) => result
 */
function makeFakeRpc(latestSeq, eventsMap) {
  const { EVENTS_PAGE_LEDGER_LIMIT: PAGE_LIMIT } = { EVENTS_PAGE_LEDGER_LIMIT: 10000 };

  return async function fakeRpc(_url, method, params) {
    if (method === 'getLatestLedger') {
      return { sequence: latestSeq };
    }

    if (method === 'getEvents') {
      let scanStart;

      if (params.startLedger !== undefined) {
        // First page (or retry): scan from startLedger
        scanStart = params.startLedger;
      } else if (params.pagination && params.pagination.cursor) {
        // Cursor page: start scanning from the ledger after the cursor
        const cursorInt = BigInt(params.pagination.cursor.split('-')[0]);
        scanStart = Number(cursorInt >> 32n) + 1;
      } else {
        return { events: [], cursor: ledgerToCursor(latestSeq), latestLedger: latestSeq, oldestLedger: 1 };
      }

      // Enforce 10 000-ledger scan limit
      const scanEnd = Math.min(scanStart + PAGE_LIMIT - 1, latestSeq);

      // Collect events within [scanStart, scanEnd] — events have no cursor
      const pageEvents = [];
      for (let l = scanStart; l <= scanEnd; l++) {
        if (eventsMap.has(l)) {
          for (const ev of eventsMap.get(l)) {
            // Deliberately do NOT add a cursor field to events
            pageEvents.push({ ...ev });
          }
        }
      }

      // result.cursor points to the last ledger scanned
      const resultCursor = ledgerToCursor(scanEnd);

      return {
        events: pageEvents,
        cursor: resultCursor,
        latestLedger: latestSeq,
        oldestLedger: 1,
      };
    }
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test('getEvents first request includes a positive startLedger', async () => {
  const { fetchContractEventsLogic } = await loadEvents();
  const latestSeq = 5_100_000;
  let firstStartLedger = null;

  await fetchContractEventsLogic('CTEST', async (_url, method, params) => {
    if (method === 'getLatestLedger') return { sequence: latestSeq };
    if (method === 'getEvents') {
      if (params.startLedger !== undefined && firstStartLedger === null) {
        firstStartLedger = params.startLedger;
      }
      return { events: [], cursor: ledgerToCursor(latestSeq), latestLedger: latestSeq, oldestLedger: 1 };
    }
  }, 'rpc');

  assert.ok(typeof firstStartLedger === 'number' && firstStartLedger > 0,
    `startLedger must be a positive number, got: ${firstStartLedger}`);
});

test('startLedger is latestLedger - EVENTS_LEDGER_WINDOW', async () => {
  const { fetchContractEventsLogic, EVENTS_LEDGER_WINDOW } = await loadEvents();
  const latestSeq = 5_100_000;
  let usedStartLedger = null;

  await fetchContractEventsLogic('CTEST', async (_url, method, params) => {
    if (method === 'getLatestLedger') return { sequence: latestSeq };
    if (method === 'getEvents') {
      if (params.startLedger !== undefined && usedStartLedger === null) {
        usedStartLedger = params.startLedger;
      }
      return { events: [], cursor: ledgerToCursor(latestSeq), latestLedger: latestSeq, oldestLedger: 1 };
    }
  }, 'rpc');

  assert.equal(usedStartLedger, latestSeq - EVENTS_LEDGER_WINDOW);
});

test('if startLedger < oldestLedger, retries with oldestLedger', async () => {
  const { fetchContractEventsLogic, EVENTS_LEDGER_WINDOW } = await loadEvents();
  const latestSeq = 5_010_000; // latestSeq - 17280 = 4_992_720 < oldestLedger
  const oldestLedger = 5_000_000;
  const startLedgerCalls = [];

  await fetchContractEventsLogic('CTEST', async (_url, method, params) => {
    if (method === 'getLatestLedger') return { sequence: latestSeq };
    if (method === 'getEvents') {
      if (params.startLedger !== undefined) startLedgerCalls.push(params.startLedger);
      return { events: [], cursor: ledgerToCursor(latestSeq), latestLedger: latestSeq, oldestLedger };
    }
  }, 'rpc');

  assert.equal(startLedgerCalls.length, 2, 'getEvents must be called twice with startLedger when retry needed');
  assert.equal(startLedgerCalls[0], latestSeq - EVENTS_LEDGER_WINDOW, 'first call uses computed startLedger');
  assert.equal(startLedgerCalls[1], oldestLedger, 'retry call uses oldestLedger');
});

test('returns newest 10 events (reversed) from 25 on one page', async () => {
  const { fetchContractEventsLogic } = await loadEvents();
  const latestSeq = 5_100_000;
  // All 25 events fit on one page (well within 10 000-ledger limit)
  const eventsMap = new Map();
  for (let i = 0; i < 25; i++) {
    eventsMap.set(latestSeq - 100 + i, [{ ledger: latestSeq - 100 + i, type: 'contract' }]);
  }
  const rpcFn = makeFakeRpc(latestSeq, eventsMap);

  const { events } = await fetchContractEventsLogic('CTEST', rpcFn, 'rpc');

  assert.equal(events.length, 10, 'should return exactly 10 events');
  assert.equal(events[0].ledger, latestSeq - 100 + 24, 'first returned event must be the most recent');
});

test('returns 0 events when every page is empty and cursor covers the window', async () => {
  const { fetchContractEventsLogic } = await loadEvents();
  const latestSeq = 5_100_000;
  const rpcFn = makeFakeRpc(latestSeq, new Map()); // no events anywhere

  const { events } = await fetchContractEventsLogic('CTEST', rpcFn, 'rpc');

  assert.equal(events.length, 0);
});

test('caps at 10 when RPC returns fewer than 200 events', async () => {
  const { fetchContractEventsLogic } = await loadEvents();
  const latestSeq = 5_100_000;
  const eventsMap = new Map();
  for (let i = 0; i < 15; i++) {
    eventsMap.set(latestSeq - 50 + i, [{ ledger: latestSeq - 50 + i, type: 'contract' }]);
  }
  const rpcFn = makeFakeRpc(latestSeq, eventsMap);

  const { events } = await fetchContractEventsLogic('CTEST', rpcFn, 'rpc');

  assert.ok(events.length <= 10, `should return at most 10 events, got ${events.length}`);
  assert.equal(events[0].ledger, latestSeq - 50 + 14, 'first event must be the most recent');
});

// ── Pagination regression test ────────────────────────────────────────────────

/**
 * Key scenario:
 *   latestSeq = 5_020_000
 *   window start = 5_002_720  (latestSeq - 17 280)
 *   RPC limit = 10 000 ledgers → page 1 covers 5_002_720..5_012_719  (empty)
 *   single event at ledger 5_019_990  (10 ledgers below latest, page 2)
 *
 * PR 37's approach (cursor from last event) fails because:
 *   - Page 1 is empty → no last event → no cursor → stops → returns []
 *
 * The correct approach (cursor from result.cursor):
 *   - Page 1 returns result.cursor pointing to ledger 5_012_719
 *   - 5_012_719 < 5_020_000 → fetch page 2
 *   - Page 2 contains the event → returned
 */
test('paginates past 10 000-ledger limit: empty first page, event 10 ledgers below latest', async () => {
  const { fetchContractEventsLogic } = await loadEvents();

  const latestSeq = 5_020_000;
  const eventLedger = latestSeq - 10; // 5_019_990 — well past the first page

  const eventsMap = new Map([
    [eventLedger, [{ ledger: eventLedger, type: 'contract', id: 'tip-event' }]],
  ]);
  const rpcFn = makeFakeRpc(latestSeq, eventsMap);

  // ── Demonstrate that PR 37's approach returns 0 for this input ────────────
  // PR 37 took the cursor from the last event. When a page is empty there is
  // no last event, so it stopped. Simulate that behaviour inline:
  {
    const ledgerInfo = await rpcFn('rpc', 'getLatestLedger', {});
    const startLedger = Math.max(ledgerInfo.sequence - 17280, 1);
    const page1 = await rpcFn('rpc', 'getEvents', {
      startLedger,
      filters: [],
      pagination: { limit: 200 },
    });
    // PR 37: cursor = last event's cursor field (events have none → null)
    const lastEvent = (page1.events || []).slice(-1)[0];
    const pr37Cursor = lastEvent && lastEvent.cursor ? lastEvent.cursor : null;
    // PR 37 would stop here (pr37Cursor is null)
    assert.equal(pr37Cursor, null, 'PR 37: event has no cursor field, so pr37Cursor is null');
    // Therefore PR 37 never fetches page 2 and returns 0 events:
    const pr37Result = (page1.events || []).slice().reverse().slice(0, 10);
    assert.equal(pr37Result.length, 0, 'PR 37 returns 0 events — misses the event at the tip');
  }

  // ── New code (cursor from result.cursor) finds the event ─────────────────
  const { events } = await fetchContractEventsLogic('CTEST', rpcFn, 'rpc');

  assert.ok(events.length > 0,
    `new code must find the event at ledger ${eventLedger}; got ${events.length} events`);
  assert.ok(
    events.some(e => e.ledger === eventLedger),
    `expected event at ledger ${eventLedger}; got ledgers: ${events.map(e => e.ledger).join(', ')}`
  );
});

test('stops paginating when result.cursor does not advance', async () => {
  const { fetchContractEventsLogic } = await loadEvents();
  const latestSeq = 5_100_000;
  const STUCK_CURSOR = ledgerToCursor(latestSeq - 500); // valid format, never changes
  let callCount = 0;

  const { events } = await fetchContractEventsLogic('CTEST', async (_url, method, _params) => {
    if (method === 'getLatestLedger') return { sequence: latestSeq };
    if (method === 'getEvents') {
      callCount++;
      return {
        events: [{ ledger: latestSeq - 500, type: 'contract' }],
        cursor: STUCK_CURSOR,  // same cursor every time
        latestLedger: latestSeq,
        oldestLedger: 1,
      };
    }
  }, 'rpc');

  // Should stop after the second call: page 1 → cursor, page 2 → same cursor → stop
  assert.ok(callCount <= 3, `should stop quickly on stuck cursor, got ${callCount} calls`);
  assert.ok(events.length > 0, 'collected events from the first page must be returned');
});
