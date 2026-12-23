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
  for (const p of capturedParams) {
    assert.ok(
      typeof p.startLedger === 'number' && p.startLedger > 0,
      `startLedger must be a positive number, got: ${p.startLedger}`
    );
  }
});

test('startLedger is latestLedger - EVENTS_LEDGER_WINDOW', async () => {
  const { fetchContractEventsLogic, EVENTS_LEDGER_WINDOW } = await loadEvents();
  const latestSeq = 5100000;
  let usedStartLedger = null;

  await fetchContractEventsLogic('CTEST', async (_url, method, params) => {
    if (method === 'getLatestLedger') return { sequence: latestSeq };
    if (method === 'getEvents') {
      usedStartLedger = params.startLedger;
      return { events: [], oldestLedger: 4980000, latestLedger: latestSeq };
    }
  }, 'rpc');

  assert.equal(usedStartLedger, latestSeq - EVENTS_LEDGER_WINDOW);
});

test('if startLedger < oldestLedger, retries with oldestLedger', async () => {
  const { fetchContractEventsLogic, EVENTS_LEDGER_WINDOW } = await loadEvents();
  const latestSeq = 5010000; // 17280 back = 4992720, below oldestLedger=5000000
  const oldestLedger = 5000000;
  const calls = [];

  await fetchContractEventsLogic('CTEST', async (_url, method, params) => {
    if (method === 'getLatestLedger') return { sequence: latestSeq };
    if (method === 'getEvents') {
      calls.push(params.startLedger);
      return { events: [], oldestLedger, latestLedger: latestSeq };
    }
  }, 'rpc');

  assert.equal(calls.length, 2, 'should call getEvents twice when retry needed');
  assert.equal(calls[0], latestSeq - EVENTS_LEDGER_WINDOW, 'first call uses computed startLedger');
  assert.equal(calls[1], oldestLedger, 'retry call uses oldestLedger');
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
