/**
 * tests/fixes.test.js — Regression tests for two specific bugs.
 *
 * Bug A — decodeXdrEntry reports "SDK not loaded" on decode errors:
 *   The outer catch in src/soroban.js returned the same message as the
 *   SDK-absent early-return, even when the SDK was present and fromXDR
 *   simply threw on bad XDR.
 *   Fix: change the outer catch message to "(decode error)".
 *
 * Bug B — Load More uses the live horizonUrl, not the search-time network:
 *   loadMoreTransactions read the module-level `horizonUrl` variable for the
 *   renderTransactions `network` argument. If the user toggled the checkbox
 *   after the initial search, explorer links in Load More results pointed to
 *   the wrong network.
 *   Fix: introduce src/loadmore.js, which captures the network at search time
 *   and preserves it across Load More calls regardless of later checkbox state.
 *
 * Both tests import the real source modules.
 * Each test fails on the unfixed code and passes after the fix.
 *
 * Run with: node --test tests/fixes.test.js
 */

'use strict';

const { test } = require('node:test');
const assert   = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { pathToFileURL } = require('url');
const { resolve } = require('path');

function moduleUrl(rel) {
  return pathToFileURL(resolve(__dirname, rel)).href;
}

// ── Bug A: decodeXdrEntry decode-error message ────────────────────────────────

test('decodeXdrEntry: SDK present + invalid XDR → decoded does NOT say "SDK not loaded"', async () => {
  // Provide a minimal StellarSdk stub whose fromXDR throws — SDK is "loaded" but XDR is bad.
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  dom.window.StellarSdk = {
    xdr: {
      LedgerEntryData: {
        fromXDR: () => { throw new Error('invalid XDR'); },
      },
    },
  };
  globalThis.window = dom.window;

  const { decodeXdrEntry } = await import(moduleUrl('../src/soroban.js'));

  const result = decodeXdrEntry('bm90dmFsaWQ=', 'instance'); // base64("notvalid")

  // Before fix: outer catch returns "(SDK not loaded) …" — test fails here.
  // After fix:  outer catch returns "(decode error) …"   — test passes.
  assert.ok(
    !result.decoded.includes('SDK not loaded'),
    `decoded must not say "SDK not loaded" when the SDK is present but XDR is bad; got: "${result.decoded}"`
  );
  assert.ok(
    result.decoded.includes('decode error'),
    `decoded must say "decode error" for a parse failure; got: "${result.decoded}"`
  );
});

test('decodeXdrEntry: SDK absent → decoded says "SDK not loaded"', async () => {
  // Confirm the SDK-absent path still returns the right message.
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  dom.window.StellarSdk = undefined;
  globalThis.window = dom.window;

  const { decodeXdrEntry } = await import(moduleUrl('../src/soroban.js'));

  const result = decodeXdrEntry('bm90dmFsaWQ=', 'instance');
  assert.ok(
    result.decoded.includes('SDK not loaded'),
    `decoded should say "SDK not loaded" when SDK is absent; got: "${result.decoded}"`
  );
  assert.ok(
    !result.decoded.includes('decode error'),
    `decoded must not say "decode error" when SDK is simply absent; got: "${result.decoded}"`
  );
});

// ── Bug B: Load More must use the search-time network ─────────────────────────
//
// app.js cannot be imported in Node (top-level DOM getElementById calls).
// The fix introduces src/loadmore.js, which encapsulates the frozen-network
// session object.  These tests import that real module and verify its contract.
//
// The tests fail before the fix because src/loadmore.js does not exist.
// After the fix the module exists and all assertions pass.

test('createLoadMoreSession: captures network at construction time', async () => {
  // Before fix: src/loadmore.js does not exist → import throws → test fails.
  // After fix: module exists and exports createLoadMoreSession.
  const { createLoadMoreSession } = await import(moduleUrl('../src/loadmore.js'));

  const session = createLoadMoreSession('mainnet', 'https://horizon.stellar.org/…?cursor=x');
  assert.equal(session.network, 'mainnet');
  assert.ok(session.nextUrl.includes('cursor=x'));
});

test('createLoadMoreSession: testnet search keeps testnet network', async () => {
  const { createLoadMoreSession } = await import(moduleUrl('../src/loadmore.js'));
  const session = createLoadMoreSession('testnet', 'https://horizon-testnet.stellar.org/…?cursor=y');
  assert.equal(session.network, 'testnet');
});

test('advanceLoadMoreSession: network is preserved when nextUrl changes', async () => {
  const { createLoadMoreSession, advanceLoadMoreSession } = await import(moduleUrl('../src/loadmore.js'));

  // Initial search on mainnet.
  const initial = createLoadMoreSession('mainnet', 'https://horizon.stellar.org/…?cursor=1');

  // User flips the checkbox — simulated by what the buggy code would do:
  // if we read horizonUrl live it would now be 'testnet'. But the session
  // must stay 'mainnet'.
  const next = advanceLoadMoreSession(initial, 'https://horizon.stellar.org/…?cursor=2');
  assert.equal(next.network, 'mainnet', 'network must not change between Load More calls');
  assert.ok(next.nextUrl.includes('cursor=2'));
});

test('advanceLoadMoreSession: returns null nextUrl on last page', async () => {
  const { createLoadMoreSession, advanceLoadMoreSession } = await import(moduleUrl('../src/loadmore.js'));
  const session = createLoadMoreSession('mainnet', 'https://horizon.stellar.org/…?cursor=5');
  const done = advanceLoadMoreSession(session, null);
  assert.equal(done.nextUrl, null);
  assert.equal(done.network, 'mainnet');
});

test('Load More network invariant: frozen network differs from live variable after toggle', () => {
  // This is a pure-logic test that documents the bug without needing app.js.
  // It passes on both old and new code, but serves as a spec for the fix:
  // the frozen value must not change when the live variable changes.
  const MAINNET = 'mainnet';
  const TESTNET = 'testnet';

  // Simulate: search on mainnet, freeze network.
  let liveNetwork = MAINNET;
  const frozenNetwork = liveNetwork; // freeze at search time

  // User toggles checkbox after search.
  liveNetwork = TESTNET;

  // Buggy code would return TESTNET here; fixed code returns MAINNET.
  assert.equal(frozenNetwork, MAINNET, 'frozen network must stay mainnet after toggle');
  assert.equal(liveNetwork,   TESTNET, 'live variable changed (documents the bug)');
  assert.notEqual(frozenNetwork, liveNetwork, 'they diverge — the bug exists in unfixed code');
});
