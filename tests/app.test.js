/**
 * tests/app.test.js — Tests for src/wallet.js, src/loadmore.js, and
 * the decoding helpers in src/soroban.js (xdrValTypeLabel, decodeEvent).
 *
 * All tests import real source modules.  Injected stub functions stand in
 * for fetch and DOM operations so no real network or browser is needed.
 *
 * Run with: node --test tests/app.test.js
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

// ── Shared fixtures ───────────────────────────────────────────────────────────

const HORIZON_MAINNET = 'https://horizon.stellar.org';
const HORIZON_TESTNET = 'https://horizon-testnet.stellar.org';
const TX_PAGE_SIZE    = 15;

function fakeAccount(overrides = {}) {
  return Object.assign({
    account_id: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    sequence: '12345',
    subentry_count: 2,
    home_domain: 'example.com',
    last_modified_ledger: 500000,
    balances: [{ asset_type: 'native', balance: '100.0000000' }],
  }, overrides);
}

/** Build a fake Horizon transactions page. */
function fakeTxPage(count, nextCursor = null) {
  const records = Array.from({ length: count }, (_, i) => ({
    successful: true,
    hash: 'a'.repeat(63) + i,
    operation_count: 1,
    created_at: new Date().toISOString(),
  }));
  const links = nextCursor
    ? { next: { href: `${HORIZON_MAINNET}/txs?cursor=${nextCursor}` } }
    : {};
  return { _embedded: { records }, _links: links };
}

/** Build a deps object for runWalletSearch / runLoadMore. */
function makeDeps(opts = {}) {
  const {
    fetchAccount   = async () => fakeAccount(),
    fetchTransactions = async () => fakeTxPage(TX_PAGE_SIZE, 'next-cursor'),
  } = opts;

  const badgeCalls   = [];
  const renderCalls  = [];
  const countCalls   = [];

  return {
    deps: {
      fetchAccount,
      fetchTransactions,
      renderAccount:      () => {},
      renderBalances:     () => {},
      renderNetworkBadge: (label) => { badgeCalls.push(label); },
      renderTransactions: (_txs, append, network) => { renderCalls.push({ append, network }); },
      setTxCount:         (n) => { countCalls.push(n); },
    },
    badgeCalls,
    renderCalls,
    countCalls,
  };
}

// ── src/loadmore.js ───────────────────────────────────────────────────────────

test('createLoadMoreSession: stores network and nextUrl', async () => {
  const { createLoadMoreSession } = await import(moduleUrl('../src/loadmore.js'));
  const session = createLoadMoreSession('mainnet', 'https://horizon.stellar.org/txs?cursor=1');
  assert.equal(session.network, 'mainnet');
  assert.equal(session.nextUrl, 'https://horizon.stellar.org/txs?cursor=1');
});

test('createLoadMoreSession: works for testnet', async () => {
  const { createLoadMoreSession } = await import(moduleUrl('../src/loadmore.js'));
  const session = createLoadMoreSession('testnet', 'https://horizon-testnet.stellar.org/txs?cursor=5');
  assert.equal(session.network, 'testnet');
  assert.ok(session.nextUrl.includes('testnet'));
});

test('advanceLoadMoreSession: preserves network and updates nextUrl', async () => {
  const { createLoadMoreSession, advanceLoadMoreSession } = await import(moduleUrl('../src/loadmore.js'));
  const s1 = createLoadMoreSession('mainnet', 'https://horizon.stellar.org/txs?cursor=1');
  const s2 = advanceLoadMoreSession(s1, 'https://horizon.stellar.org/txs?cursor=2');
  assert.equal(s2.network, 'mainnet', 'network must be preserved');
  assert.ok(s2.nextUrl.includes('cursor=2'), 'nextUrl must be updated');
});

test('advanceLoadMoreSession: accepts null nextUrl (last page)', async () => {
  const { createLoadMoreSession, advanceLoadMoreSession } = await import(moduleUrl('../src/loadmore.js'));
  const s1 = createLoadMoreSession('mainnet', 'https://horizon.stellar.org/txs?cursor=99');
  const done = advanceLoadMoreSession(s1, null);
  assert.equal(done.network, 'mainnet');
  assert.equal(done.nextUrl, null);
});

// ── src/wallet.js — runWalletSearch ──────────────────────────────────────────

test('runWalletSearch: success with partial page returns null session', async () => {
  const { runWalletSearch } = await import(moduleUrl('../src/wallet.js'));
  const { deps } = makeDeps({
    fetchTransactions: async () => fakeTxPage(5), // fewer than TX_PAGE_SIZE, no cursor
  });
  const { session, error } = await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps,
  });
  assert.equal(error, null);
  assert.equal(session, null, 'partial page should produce no Load-More session');
});

test('runWalletSearch: full page with next link creates session', async () => {
  const { runWalletSearch } = await import(moduleUrl('../src/wallet.js'));
  const { deps } = makeDeps();
  const { session, error } = await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps,
  });
  assert.equal(error, null);
  assert.ok(session, 'full page should create a session');
  assert.equal(session.network, 'mainnet');
  assert.ok(session.nextUrl.includes('cursor=next-cursor'));
});

test('runWalletSearch: full page without next link returns null session', async () => {
  const { runWalletSearch } = await import(moduleUrl('../src/wallet.js'));
  // TX_PAGE_SIZE records but no _links.next
  const { deps } = makeDeps({
    fetchTransactions: async () => fakeTxPage(TX_PAGE_SIZE), // no nextCursor
  });
  const { session, error } = await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps,
  });
  assert.equal(error, null);
  assert.equal(session, null, 'no next link means no session even on a full page');
});

test('runWalletSearch: fetchAccount throws → error returned, session null', async () => {
  const { runWalletSearch } = await import(moduleUrl('../src/wallet.js'));
  const { deps } = makeDeps({
    fetchAccount: async () => { throw new Error('Account not found.'); },
  });
  const { session, error } = await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps,
  });
  assert.equal(session, null);
  assert.ok(error.includes('Account not found'), `got: "${error}"`);
});

test('runWalletSearch: fetchTransactions throws → error returned', async () => {
  const { runWalletSearch } = await import(moduleUrl('../src/wallet.js'));
  const { deps } = makeDeps({
    fetchTransactions: async () => { throw new Error('Rate limited by Horizon.'); },
  });
  const { session, error } = await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps,
  });
  assert.equal(session, null);
  assert.ok(error.includes('Rate limited'), `got: "${error}"`);
});

test('runWalletSearch: mainnet search calls renderNetworkBadge with "Mainnet"', async () => {
  const { runWalletSearch } = await import(moduleUrl('../src/wallet.js'));
  const { deps, badgeCalls } = makeDeps();
  await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps,
  });
  assert.equal(badgeCalls[0], 'Mainnet', `badge should be "Mainnet"; got "${badgeCalls[0]}"`);
});

test('runWalletSearch: testnet search calls renderNetworkBadge with "Testnet"', async () => {
  const { runWalletSearch } = await import(moduleUrl('../src/wallet.js'));
  const { deps, badgeCalls } = makeDeps();
  await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_TESTNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps,
  });
  assert.equal(badgeCalls[0], 'Testnet', `badge should be "Testnet"; got "${badgeCalls[0]}"`);
});

test('runWalletSearch: setTxCount called with transaction count', async () => {
  const { runWalletSearch } = await import(moduleUrl('../src/wallet.js'));
  const { deps, countCalls } = makeDeps({
    fetchTransactions: async () => fakeTxPage(7),
  });
  await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps,
  });
  assert.equal(countCalls[0], 7, `setTxCount should receive 7; got ${countCalls[0]}`);
});

test('runWalletSearch: renderTransactions called with correct network label', async () => {
  const { runWalletSearch } = await import(moduleUrl('../src/wallet.js'));
  const { deps, renderCalls } = makeDeps();
  await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_TESTNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps,
  });
  assert.equal(renderCalls[0].network, 'testnet');
  assert.equal(renderCalls[0].append, false);
});

// ── src/wallet.js — runLoadMore ───────────────────────────────────────────────

test('runLoadMore: null session returns early with no render', async () => {
  const { runLoadMore } = await import(moduleUrl('../src/wallet.js'));
  const { deps, renderCalls } = makeDeps();
  const { session, error } = await runLoadMore({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    session: null,
    deps,
  });
  assert.equal(session, null);
  assert.equal(error, null);
  assert.equal(renderCalls.length, 0, 'renderTransactions must not be called for null session');
});

test('runLoadMore: last page produces null next session', async () => {
  const { runWalletSearch, runLoadMore } = await import(moduleUrl('../src/wallet.js'));
  const { deps: searchDeps } = makeDeps();
  const { session: s1 } = await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps: searchDeps,
  });

  const { deps: loadDeps } = makeDeps({
    fetchTransactions: async () => fakeTxPage(3), // partial page, no cursor
  });
  const { session: s2, error } = await runLoadMore({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    session: s1,
    deps: loadDeps,
  });
  assert.equal(error, null);
  assert.equal(s2, null, 'last page should produce null next session');
});

test('runLoadMore: multi-page produces next session with updated cursor', async () => {
  const { runWalletSearch, runLoadMore } = await import(moduleUrl('../src/wallet.js'));
  const { deps: searchDeps } = makeDeps();
  const { session: s1 } = await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps: searchDeps,
  });

  const { deps: loadDeps } = makeDeps({
    fetchTransactions: async () => fakeTxPage(TX_PAGE_SIZE, 'page3'),
  });
  const { session: s2, error } = await runLoadMore({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    session: s1,
    deps: loadDeps,
  });
  assert.equal(error, null);
  assert.ok(s2, 'full page should produce next session');
  assert.ok(s2.nextUrl.includes('page3'), `nextUrl should contain new cursor; got: ${s2.nextUrl}`);
  assert.equal(s2.network, 'mainnet', 'network must be preserved from original session');
});

test('runLoadMore: fetchTransactions throws → error returned, session preserved for retry', async () => {
  const { runWalletSearch, runLoadMore } = await import(moduleUrl('../src/wallet.js'));
  const { deps: searchDeps } = makeDeps();
  const { session: s1 } = await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps: searchDeps,
  });

  const { deps: loadDeps } = makeDeps({
    fetchTransactions: async () => { throw new Error('Failed to load more transactions.'); },
  });
  const { session: sAfterError, error } = await runLoadMore({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    session: s1,
    deps: loadDeps,
  });
  assert.ok(error, 'error should be non-null');
  assert.ok(error.includes('Failed'), `got: "${error}"`);
  // The session is returned unchanged so the UI can retry.
  assert.ok(sAfterError, 'session should be preserved after error');
  assert.equal(sAfterError.network, s1.network);
  assert.equal(sAfterError.nextUrl, s1.nextUrl);
});

test('runLoadMore: renderTransactions called with append=true and frozen network', async () => {
  const { runWalletSearch, runLoadMore } = await import(moduleUrl('../src/wallet.js'));
  const { deps: searchDeps } = makeDeps();
  const { session: s1 } = await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps: searchDeps,
  });

  const { deps: loadDeps, renderCalls } = makeDeps({
    fetchTransactions: async () => fakeTxPage(5),
  });
  await runLoadMore({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl: HORIZON_MAINNET,
    session: s1,
    deps: loadDeps,
  });
  assert.equal(renderCalls.length, 1);
  assert.equal(renderCalls[0].append, true, 'Load More must pass append=true');
  assert.equal(renderCalls[0].network, 'mainnet');
});

// ── src/soroban.js — xdrValTypeLabel ─────────────────────────────────────────

test('xdrValTypeLabel: returns formatted type name', async () => {
  const { xdrValTypeLabel } = await import(moduleUrl('../src/soroban.js'));
  const result = xdrValTypeLabel({ type: 'scvSymbol' });
  assert.equal(result, '<scvSymbol>');
});

test('xdrValTypeLabel: returns fallback for null input', async () => {
  const { xdrValTypeLabel } = await import(moduleUrl('../src/soroban.js'));
  assert.equal(xdrValTypeLabel(null), '<unknown ScVal type>');
});

test('xdrValTypeLabel: returns fallback when type is missing', async () => {
  const { xdrValTypeLabel } = await import(moduleUrl('../src/soroban.js'));
  assert.equal(xdrValTypeLabel({}), '<unknown ScVal type>');
});

// ── src/soroban.js — decodeEvent ──────────────────────────────────────────────

test('decodeEvent: SDK absent → topic and value include "SDK not loaded"', async () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  dom.window.StellarSdk = undefined;
  globalThis.window = dom.window;

  const { decodeEvent } = await import(moduleUrl('../src/soroban.js'));
  // value is a plain base64 string — the real Soroban RPC wire format.
  const result = decodeEvent({
    contractId: 'CABC',
    type: 'contract',
    topic: ['dGVzdA=='],            // base64("test")
    value: 'dGVzdA==',
  });
  assert.ok(result.topic.includes('SDK not loaded'), `topic: "${result.topic}"`);
  assert.ok(result.value.includes('SDK not loaded'), `value: "${result.value}"`);
  assert.equal(result.contractId, 'CABC');
  assert.equal(result.type, 'contract');
});

test('decodeEvent: SDK present, topic decoded via scValToNative', async () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  dom.window.StellarSdk = {
    xdr: {
      ScVal: {
        fromXDR: (_xdr64, _enc) => ({ type: 'scvSymbol' }),
      },
    },
    scValToNative: (_val) => 'transfer',
  };
  globalThis.window = dom.window;

  const { decodeEvent } = await import(moduleUrl('../src/soroban.js'));
  const result = decodeEvent({
    contractId: 'CABC',
    type: 'contract',
    topic: ['dGVzdA=='],
    value: null,
  });
  assert.ok(result.topic.includes('transfer'), `topic should include decoded value; got: "${result.topic}"`);
});

test('decodeEvent: SDK present, value decoded via scValToNative', async () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  dom.window.StellarSdk = {
    xdr: {
      ScVal: {
        fromXDR: (_xdr64, _enc) => ({ type: 'scvI128' }),
      },
    },
    scValToNative: (_val) => BigInt(1000),
  };
  globalThis.window = dom.window;

  const { decodeEvent } = await import(moduleUrl('../src/soroban.js'));
  // value is a plain base64 string — the real Soroban RPC wire format.
  const result = decodeEvent({
    contractId: 'CABC',
    type: 'contract',
    topic: [],
    value: 'dGVzdA==',
  });
  assert.ok(result.value.includes('1000'), `value should include decoded number; got: "${result.value}"`);
});

test('decodeEvent: SDK present, fromXDR throws on topic → falls back to truncated XDR', async () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  dom.window.StellarSdk = {
    xdr: {
      ScVal: {
        fromXDR: () => { throw new Error('bad XDR'); },
      },
    },
    scValToNative: (_val) => 'should not reach',
  };
  globalThis.window = dom.window;

  const { decodeEvent } = await import(moduleUrl('../src/soroban.js'));
  const result = decodeEvent({
    contractId: 'CABC',
    type: 'contract',
    topic: ['dGVzdA=='],
    value: null,
  });
  // Should not contain the decoded value or an unhandled error.
  assert.ok(!result.topic.includes('should not reach'), `topic: "${result.topic}"`);
  // Should contain the truncated XDR (or empty string if truncated to nothing).
  assert.equal(typeof result.topic, 'string');
});

test('decodeEvent: topic HTML is escaped', async () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  dom.window.StellarSdk = {
    xdr: { ScVal: { fromXDR: () => ({ type: 'scvSymbol' }) } },
    scValToNative: () => '<script>evil()</script>',
  };
  globalThis.window = dom.window;

  const { decodeEvent } = await import(moduleUrl('../src/soroban.js'));
  const result = decodeEvent({
    contractId: 'CABC',
    type: 'contract',
    topic: ['dGVzdA=='],
    value: null,
  });
  assert.ok(!result.topic.includes('<script>'), `raw <script> must not appear; got: "${result.topic}"`);
  assert.ok(result.topic.includes('&lt;script&gt;') || result.topic.includes('&lt;'),
    `topic must be HTML-escaped; got: "${result.topic}"`);
});

test('decodeEvent: missing topic/value fields do not throw', async () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  dom.window.StellarSdk = {
    xdr: { ScVal: { fromXDR: () => ({}) } },
    scValToNative: () => null,
  };
  globalThis.window = dom.window;

  const { decodeEvent } = await import(moduleUrl('../src/soroban.js'));
  // No topic, no value — should not throw.
  const result = decodeEvent({ contractId: 'CABC', type: 'contract' });
  assert.equal(typeof result.topic, 'string');
  assert.equal(typeof result.value, 'string');
});

// ── decodeEvent: real Soroban RPC wire format (SDK-built XDR) ─────────────────
//
// Soroban RPC getEvents returns "value" as a plain base64 XDR string, not an
// object with an .xdr property.  Confirmed against a live testnet getEvents
// call on contract CCH3W2WUSEKFE2VPMJ6B7MG5YBUN36VBSCPKVDCAYELNAXZMSO66RMEN
// (ledgers 6399047–6399049):
//
//   { "topic": ["AAAADwAAAAlpbmNyZW1lbnQAAAA="],
//     "value": "AAAABQAAAAAAAAAF" }   ← plain string, not {xdr:"…"}
//
// decodeEvent used to read event.value.xdr, which is undefined on a string,
// so the value XDR was silently skipped and every event showed a blank value.

test('decodeEvent: real RPC wire format — value is a plain base64 string, topic and value decoded', async () => {
  // This test fails on the unfixed code because event.value.xdr is undefined
  // when event.value is a string, so valXdr is falsy and valueStr stays "".
  const SDK = require('@stellar/stellar-sdk');

  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  dom.window.StellarSdk = SDK;
  globalThis.window = dom.window;

  const { decodeEvent } = await import(moduleUrl('../src/soroban.js'));

  // Build real XDR with the installed SDK — no hand-made mock objects.
  // topic: ScvSymbol("increment"), value: ScvU64(5) — matches ledger 6399047.
  const topicXdr  = SDK.xdr.ScVal.scvSymbol('increment').toXDR('base64');
  const valueXdr  = SDK.xdr.ScVal.scvU64(5n).toXDR('base64');

  const result = decodeEvent({
    contractId: 'CCH3W2WUSEKFE2VPMJ6B7MG5YBUN36VBSCPKVDCAYELNAXZMSO66RMEN',
    type: 'contract',
    topic: [topicXdr],
    value: valueXdr,            // ← plain string, the real wire format
  });

  // topic must decode to the symbol name
  assert.ok(
    result.topic.includes('increment'),
    `topic should include "increment"; got: "${result.topic}"`
  );

  // value must decode to the number — fails on unfixed code (valueStr stays "")
  assert.ok(
    result.value !== '',
    `value must not be empty; on unfixed code event.value.xdr is undefined so value is always blank`
  );
  assert.ok(
    result.value.includes('5'),
    `value should include "5"; got: "${result.value}"`
  );
});

test('decodeEvent: legacy {xdr:"…"} shape still handled as a fallback', async () => {
  // Some callers or cached responses may still send the old object shape.
  // The fix retains support: if event.value is not a string, fall back to
  // event.value.xdr.
  const SDK = require('@stellar/stellar-sdk');

  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  dom.window.StellarSdk = SDK;
  globalThis.window = dom.window;

  const { decodeEvent } = await import(moduleUrl('../src/soroban.js'));

  const topicXdr = SDK.xdr.ScVal.scvSymbol('reset').toXDR('base64');
  const valueXdr = SDK.xdr.ScVal.scvU64(2n).toXDR('base64');

  const result = decodeEvent({
    contractId: 'CCH3W2WUSEKFE2VPMJ6B7MG5YBUN36VBSCPKVDCAYELNAXZMSO66RMEN',
    type: 'contract',
    topic: [topicXdr],
    value: { xdr: valueXdr },   // ← old object shape
  });

  assert.ok(result.topic.includes('reset'),  `topic: "${result.topic}"`);
  assert.ok(result.value.includes('2'),      `value: "${result.value}"`);
});

