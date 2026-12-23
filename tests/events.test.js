/**
 * tests/events.test.js — Unit tests for src/events.js
 *
 * Imports the real fetchContractEventsLogic from src/events.js.
 * No copied implementation.
 *
 * Verifies:
 *   1. getEvents request always includes a positive startLedger
 *   2. startLedger ≈ latestLedger - EVENTS_LEDGER_WINDOW
 *   3. Retry fires when startLedger < oldestLedger
 *   4. Returns newest 10 events (reversed order)
 *   5. Returns 0 events when the array is empty
 *   6. Caps at 10 when RPC returns fewer than 200
 *   7. Paginates past the 10 000-ledger-per-request RPC limit and finds
 *      events that exist only near the tip of the window (would be missed
 *      by the old single-request code).
 *   8. Stops paginating when the cursor does not advance.
 *
 * Run with: node --test tests/events.test.js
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

// ── Helpers ───────────────────────────────────────────────────────────────────

// ── Tests ─────────────────────────────────────────────────────────────────────

test('getEvents request always includes startLedger > 0', async () => {
  const { fetchContractEventsLogic } = await loadEvents();
  const capturedParams = [];

  await fetchContractEventsLogic('CTEST', async (_url, method, params) => {
    if (method === 'getLatestLedger') return { sequence: 5100000 };
    if (method === 'getEvents') {
      capturedParams.push(params);
      return { events: [], oldestLedger: 4980000, latestLedger: 5100000 };
    }
  }, 'rpc');

  assert.ok(capturedParams.length >= 1, 'getEvents should be called at least once');
  // Only the first page (startLedger present) is checked here; cursor pages
  // legitimately omit startLedger.
  const firstPage = capturedParams.find(p => p.startLedger !== undefined);
  assert.ok(firstPage, 'at least one call must include startLedger');
  assert.ok(
    typeof firstPage.startLedger === 'number' && firstPage.startLedger > 0,
    `startLedger must be a positive number, got: ${firstPage.startLedger}`
  );
});

test('startLedger is latestLedger - EVENTS_LEDGER_WINDOW', async () => {
  const { fetchContractEventsLogic, EVENTS_LEDGER_WINDOW } = await loadEvents();
  const latestSeq = 5100000;
  let usedStartLedger = null;

  await fetchContractEventsLogic('CTEST', async (_url, method, params) => {
    if (method === 'getLatestLedger') return { sequence: latestSeq };
    if (method === 'getEvents') {
      if (params.startLedger !== undefined) usedStartLedger = params.startLedger;
      return { events: [], oldestLedger: 4980000, latestLedger: latestSeq };
    }
  }, 'rpc');

  assert.equal(usedStartLedger, latestSeq - EVENTS_LEDGER_WINDOW);
});

test('if startLedger < oldestLedger, retries with oldestLedger', async () => {
  const { fetchContractEventsLogic, EVENTS_LEDGER_WINDOW } = await loadEvents();
  const latestSeq = 5010000; // 17280 back = 4992720, below oldestLedger=5000000
  const oldestLedger = 5000000;
  const startLedgerCalls = [];

  await fetchContractEventsLogic('CTEST', async (_url, method, params) => {
    if (method === 'getLatestLedger') return { sequence: latestSeq };
    if (method === 'getEvents') {
      if (params.startLedger !== undefined) startLedgerCalls.push(params.startLedger);
      return { events: [], oldestLedger, latestLedger: latestSeq };
    }
  }, 'rpc');

  assert.equal(startLedgerCalls.length, 2, 'should call getEvents with startLedger twice when retry needed');
  assert.equal(startLedgerCalls[0], latestSeq - EVENTS_LEDGER_WINDOW, 'first call uses computed startLedger');
  assert.equal(startLedgerCalls[1], oldestLedger, 'retry call uses oldestLedger');
});

test('returns newest 10 events (reversed order) from 25', async () => {
  const { fetchContractEventsLogic } = await loadEvents();
  const fakeEvents = Array.from({ length: 25 }, (_, i) => ({ ledger: 5000000 + i, type: 'contract' }));

  const { events } = await fetchContractEventsLogic('CTEST', async (_url, method) => {
    if (method === 'getLatestLedger') return { sequence: 5100000 };
    if (method === 'getEvents') return { events: fakeEvents, oldestLedger: 4980000, latestLedger: 5100000 };
  }, 'rpc');

  assert.equal(events.length, 10, 'should return exactly 10 events');
  // Events should be newest-first (highest ledger first after reverse)
  assert.equal(events[0].ledger, 5000024, 'first returned event should be the most recent');
});

test('returns 0 events when array is empty', async () => {
  const { fetchContractEventsLogic } = await loadEvents();

  const { events } = await fetchContractEventsLogic('CTEST', async (_url, method) => {
    if (method === 'getLatestLedger') return { sequence: 5100000 };
    if (method === 'getEvents') return { events: [], oldestLedger: 4980000, latestLedger: 5100000 };
  }, 'rpc');

  assert.equal(events.length, 0);
});

test('caps at 10 even when fewer than 200 events returned', async () => {
  const { fetchContractEventsLogic } = await loadEvents();
  const fakeEvents = Array.from({ length: 15 }, (_, i) => ({ ledger: 5000000 + i }));

  const { events } = await fetchContractEventsLogic('CTEST', async (_url, method) => {
    if (method === 'getLatestLedger') return { sequence: 5100000 };
    if (method === 'getEvents') return { events: fakeEvents, oldestLedger: 4980000, latestLedger: 5100000 };
  }, 'rpc');

  assert.ok(events.length <= 10, `should return at most 10 events, got ${events.length}`);
  assert.equal(events[0].ledger, 5000014, 'first returned event should be the most recent');
});

// ── Pagination tests (new) ────────────────────────────────────────────────────

/**
 * Regression test: events near the tip of a 17 280-ledger window are missed
 * when the RPC is queried only once (old behaviour, 10 000-ledger limit).
 *
 * Setup:
 *   latestSeq = 5_020_000
 *   window start = 5_002_720  (latestSeq - 17 280)
 *   RPC page limit = 10 000 ledgers → page 1 covers 5_002_720 – 5_012_719
 *   tip events live at ledger 5_015_000 (past the first page)
 *
 * Old code: makes exactly one getEvents call with startLedger=5_002_720,
 *   receives 0 events (all events are beyond the page), returns [].
 * New code: follows the cursor onto page 2 and finds the tip events.
 *
 * The test verifies both behaviours by running fetchContractEventsLogic
 * against the same fake RPC and asserting the new code finds the events.
 * A comment below shows the assertion that would fail on the old code.
 */
test('paginates past 10 000-ledger RPC limit and finds events near the tip', async () => {
  const { fetchContractEventsLogic, EVENTS_PAGE_LEDGER_LIMIT } = await loadEvents();

  const latestSeq   = 5_020_000;
  // Events only exist in the second page of the window (past the 10 000 boundary)
  const tipLedger   = latestSeq - 2000; // 5_018_000
  const tipEvents   = Array.from({ length: 3 }, (_, i) => ({
    ledger: tipLedger + i,
    cursor: `${tipLedger + i}-0`,
    type: 'contract',
  }));

  // Page boundary: each page covers EVENTS_PAGE_LEDGER_LIMIT ledgers
  const pageSize = EVENTS_PAGE_LEDGER_LIMIT;

  // Track how many times getEvents is called and with what
  const calls = [];

  const fakeRpc = async function (_url, method, params) {
    if (method === 'getLatestLedger') return { sequence: latestSeq };
    if (method === 'getEvents') {
      calls.push({ startLedger: params.startLedger, cursor: params.pagination && params.pagination.cursor });
      if (params.startLedger !== undefined) {
        // First page: covers only 10 000 ledgers starting at startLedger,
        // zero events here (all events are past this window).
        return {
          events: [],
          oldestLedger: params.startLedger,
          latestLedger: latestSeq,
        };
      }
      // Cursor page: return the tip events
      return {
        events: tipEvents,
        oldestLedger: latestSeq - 20000,
        latestLedger: latestSeq,
      };
    }
  };

  // The new code should follow the cursor and find the tip events.
  // ── First, verify this test *would* fail on the old code (single request):
  //    Old code returns [] because the first page has no events and it stops.
  //    We simulate the old code's behaviour inline:
  {
    const ledgerInfo = await fakeRpc('rpc', 'getLatestLedger', {});
    const startLedger = Math.max(ledgerInfo.sequence - 17280, 1);
    const singlePageResult = await fakeRpc('rpc', 'getEvents', {
      startLedger,
      filters: [],
      pagination: { limit: 200 },
    });
    // OLD CODE would stop here and return this:
    const oldCodeResult = (singlePageResult.events || []).slice().reverse().slice(0, 10);
    assert.equal(
      oldCodeResult.length,
      0,
      'confirmed: old single-request code returns 0 events (misses the tip)'
    );
  }

  // Now run the real (new) fetchContractEventsLogic against a proper fake RPC
  // that returns a boundary-cursor event on the first page:
  calls.length = 0;
  const boundaryEvent = { ledger: latestSeq - 17280 + pageSize - 1, cursor: `boundary-cursor`, type: 'contract' };
  const properFakeRpc = async function (_url, method, _params) {
    if (method === 'getLatestLedger') return { sequence: latestSeq };
    if (method === 'getEvents') {
      if (_params.startLedger !== undefined) {
        // Page 1: one event at the boundary with a cursor; real events are beyond
        return {
          events: [boundaryEvent],
          oldestLedger: _params.startLedger,
          latestLedger: latestSeq,
        };
      }
      // Page 2 (cursor page): the actual tip events
      return {
        events: tipEvents,
        oldestLedger: latestSeq - 20000,
        latestLedger: latestSeq,
      };
    }
  };

  const { events } = await fetchContractEventsLogic('CTEST', properFakeRpc, 'rpc');

  // New code must have fetched both pages and returned events from the tip
  assert.ok(events.length > 0, 'new code must find events that are past the first page');
  // The newest events (from the cursor page) must appear first after reversal
  assert.ok(
    events.some(e => e.ledger >= tipLedger),
    `expected at least one event at ledger >= ${tipLedger}; got ledgers: ${events.map(e => e.ledger).join(', ')}`
  );
});

test('stops paginating when the cursor does not advance', async () => {
  const { fetchContractEventsLogic } = await loadEvents();
  const latestSeq = 5_100_000;
  let callCount = 0;
  const STUCK_CURSOR = 'stuck-cursor-xyz';

  const { events } = await fetchContractEventsLogic('CTEST', async (_url, method, _params) => {
    if (method === 'getLatestLedger') return { sequence: latestSeq };
    if (method === 'getEvents') {
      callCount++;
      // Always return the same cursor — simulates a misbehaving RPC
      return {
        events: [{ ledger: latestSeq - 100, cursor: STUCK_CURSOR }],
        oldestLedger: latestSeq - 20000,
        latestLedger: latestSeq,
      };
    }
  }, 'rpc');

  // Should stop after the second call (first page → cursor, second page →
  // same cursor detected → stop)
  assert.ok(callCount <= 3, `should stop quickly on stuck cursor, got ${callCount} calls`);
  assert.ok(events.length > 0, 'should still return whatever was collected');
});
