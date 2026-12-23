/**
 * tests/fixes.test.js — Regression tests for two specific bugs.
 *
 * Bug A — decodeXdrEntry reports "SDK not loaded" on decode errors:
 *   The outer catch in src/soroban.js returned the same message as the
 *   SDK-absent early-return, even when the SDK was present and fromXDR
 *   simply threw on bad XDR.
 *   Fix: change the outer catch message to "(decode error)".
 *
 * Bug B — lookupWallet / loadMoreTransactions read the live horizonUrl
 *   variable after an await, so toggling the checkbox during a pending
 *   fetch or between search and Load More corrupted the network label.
 *   Fix: src/wallet.js runWalletSearch accepts horizonUrl as a parameter
 *   (a value snapshot taken by the caller before any await) and derives
 *   `network` from it immediately — before any await — so the value cannot
 *   change between the snapshot and its use.
 *
 * Tests import the real source modules (src/soroban.js, src/wallet.js).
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
  const result = decodeXdrEntry('bm90dmFsaWQ=', 'instance');

  // Before fix: outer catch returns "(SDK not loaded) …" — assertion fails.
  // After fix:  outer catch returns "(decode error) …"   — passes.
  assert.ok(
    !result.decoded.includes('SDK not loaded'),
    `decoded must not say "SDK not loaded" when SDK is present but XDR is bad; got: "${result.decoded}"`
  );
  assert.ok(
    result.decoded.includes('decode error'),
    `decoded must say "decode error" for a parse failure; got: "${result.decoded}"`
  );
});

test('decodeXdrEntry: SDK absent → decoded says "SDK not loaded"', async () => {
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

// ── Bug B helpers ─────────────────────────────────────────────────────────────

const HORIZON_MAINNET   = 'https://horizon.stellar.org';
const HORIZON_TESTNET   = 'https://horizon-testnet.stellar.org';
const TX_PAGE_SIZE = 15;

function fakeAccount() {
  return {
    account_id: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    sequence: '1', subentry_count: 0, home_domain: '',
    last_modified_ledger: 1,
    balances: [{ asset_type: 'native', balance: '100.0000000' }],
  };
}

function fakeTxPage(count, nextCursor) {
  const records = Array.from({ length: count }, (_, i) => ({
    successful: true,
    hash: 'a'.repeat(63) + i,
    operation_count: 1,
    created_at: new Date().toISOString(),
  }));
  return {
    _embedded: { records },
    _links: nextCursor ? { next: { href: `${HORIZON_MAINNET}/next?cursor=${nextCursor}` } } : {},
  };
}

function makeDeps(fetchAccountImpl, fetchTransactionsImpl) {
  const renderCalls = [];
  return {
    deps: {
      fetchAccount: fetchAccountImpl,
      fetchTransactions: fetchTransactionsImpl,
      renderAccount: () => {},
      renderBalances: () => {},
      renderNetworkBadge: () => {},
      renderTransactions: (_txs, _append, network) => { renderCalls.push(network); },
      setTxCount: () => {},
    },
    renderCalls,
  };
}

// ── Bug B, case (a): toggle during a pending search ───────────────────────────

test('Bug B case (a): runWalletSearch gives correct network when horizonUrl changes during fetch', async () => {
  const { runWalletSearch } = await import(moduleUrl('../src/wallet.js'));

  let horizonUrl = HORIZON_MAINNET;

  let resolveAccount;
  const accountPromise = new Promise(r => { resolveAccount = r; });

  const { deps, renderCalls } = makeDeps(
    (_addr, _url) => accountPromise,
    (_addr, _url) => Promise.resolve(fakeTxPage(TX_PAGE_SIZE, 'cursor')),
  );

  // horizonUrl is passed as a value here — the snapshot is taken at this call site
  // in app.js, before any await in app.js.  runWalletSearch then snapshots it
  // again before its own await.
  const searchPromise = runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl,                       // 'https://horizon.stellar.org' at call time
    horizonTestnetUrl: HORIZON_TESTNET,
    deps,
  });

  // Toggle after the call site snapshot — too late to affect `runWalletSearch`.
  horizonUrl = HORIZON_TESTNET;
  resolveAccount(fakeAccount());

  const { session, error } = await searchPromise;

  assert.equal(error, null);
  assert.ok(session, 'session created for full page');

  // The fix: renderTransactions must receive 'mainnet'.
  assert.equal(renderCalls[0], 'mainnet',
    `renderTransactions must receive 'mainnet' (search-time network); got '${renderCalls[0]}'`);
  assert.equal(session.network, 'mainnet',
    `session.network must be 'mainnet'; got '${session.network}'`);
});

// ── Bug B, case (b): toggle between search and Load More ─────────────────────

test('Bug B case (b): runLoadMore gives correct network when horizonUrl changes before Load More', async () => {
  const { runWalletSearch, runLoadMore } = await import(moduleUrl('../src/wallet.js'));

  let horizonUrl = HORIZON_MAINNET;

  // Complete a mainnet search.
  const { deps: searchDeps } = makeDeps(
    (_addr, _url) => Promise.resolve(fakeAccount()),
    (_addr, _url) => Promise.resolve(fakeTxPage(TX_PAGE_SIZE, 'page2')),
  );
  const { session: searchSession } = await runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps: searchDeps,
  });
  assert.ok(searchSession, 'session should exist after full-page search');
  assert.equal(searchSession.network, 'mainnet');

  // User toggles checkbox after the search completes.
  horizonUrl = HORIZON_TESTNET;

  // Load More — passes the new horizonUrl but with the frozen session.
  const { deps: loadMoreDeps, renderCalls } = makeDeps(
    null,
    (_addr, _url, _pageUrl) => Promise.resolve(fakeTxPage(5, null)),
  );
  const { session: nextSession, error } = await runLoadMore({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl,                        // testnet — but session overrides for rendering
    session: searchSession,
    deps: loadMoreDeps,
  });

  assert.equal(error, null);
  assert.equal(nextSession, null, 'last page — no further session');

  // renderTransactions must still receive 'mainnet' from the frozen session.
  assert.equal(renderCalls[0], 'mainnet',
    `Load More renderTransactions must receive 'mainnet'; got '${renderCalls[0]}'`);
});

// ── Bug B, case (a) variant: testnet search stays testnet ─────────────────────

test('runWalletSearch: testnet search stays testnet even when horizonUrl changes to mainnet', async () => {
  const { runWalletSearch } = await import(moduleUrl('../src/wallet.js'));

  let horizonUrl = HORIZON_TESTNET;

  let resolveAccount;
  const accountPromise = new Promise(r => { resolveAccount = r; });

  const { deps, renderCalls } = makeDeps(
    (_addr, _url) => accountPromise,
    (_addr, _url) => Promise.resolve(fakeTxPage(TX_PAGE_SIZE, 'tn-cursor')),
  );

  const searchPromise = runWalletSearch({
    address: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    horizonUrl,
    horizonTestnetUrl: HORIZON_TESTNET,
    deps,
  });

  // Toggle to mainnet during fetch.
  horizonUrl = HORIZON_MAINNET;
  resolveAccount(fakeAccount());

  const { session, error } = await searchPromise;

  assert.equal(error, null);
  assert.ok(session);
  assert.equal(renderCalls[0], 'testnet',
    `renderTransactions must receive 'testnet'; got '${renderCalls[0]}'`);
  assert.equal(session.network, 'testnet',
    `session.network must be 'testnet'; got '${session.network}'`);
});
