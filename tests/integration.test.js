/**
 * tests/integration.test.js — jsdom tests that load the real index.html and
 * app.js with fetch mocked.
 *
 * app.js is an ES module with top-level document.getElementById calls.  We
 * set globalThis.document from a jsdom window built from the real index.html
 * before importing app.js so those calls bind to our DOM.  Because Node
 * caches ES modules by URL, app.js is imported once for the whole file and
 * all tests share the same DOM elements.  Each test resets the relevant DOM
 * state before running.
 *
 * Tests:
 *   1. Valid address → results section shown, tx rows rendered, Load More visible
 *   2. Invalid address → error message shown, results stay hidden
 *   3. Load More appends rows to the transaction list
 *   4. Toggling the network checkbox after a search keeps Load More links on
 *      the original network
 *
 * These tests fail when the runWalletSearch or runLoadMore call in app.js is
 * removed: test 1 and 2 rely on runWalletSearch being invoked (the results
 * section would stay hidden or no rows rendered), and tests 3 and 4 rely on
 * runLoadMore being invoked (no rows appended, no network-frozen links).
 *
 * Run with: node --test tests/integration.test.js
 */

'use strict';

const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { readFileSync } = require('fs');
const { pathToFileURL } = require('url');
const { resolve } = require('path');

// ── Fixtures ──────────────────────────────────────────────────────────────────

const TX_PAGE_SIZE = 15;
const VALID_ADDRESS = 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK';

function fakeAccount() {
  return {
    account_id: VALID_ADDRESS,
    sequence: '12345',
    subentry_count: 0,
    home_domain: '',
    last_modified_ledger: 500000,
    balances: [{ asset_type: 'native', balance: '100.0000000' }],
  };
}

/**
 * Build a fake Horizon transactions page.
 * @param {number} count   Number of transaction records.
 * @param {string|null} cursor  If set, _links.next.href contains this cursor.
 * @param {string} [base]  Horizon base URL for the cursor link.
 */
function fakeTxPage(count, cursor, base = 'https://horizon.stellar.org') {
  const records = Array.from({ length: count }, (_, i) => ({
    successful: true,
    hash: 'a'.repeat(63) + i,
    operation_count: 1,
    created_at: new Date().toISOString(),
  }));
  const links = cursor ? { next: { href: `${base}/txs?cursor=${cursor}` } } : {};
  return { _embedded: { records }, _links: links };
}

// ── Shared DOM state (set up once) ────────────────────────────────────────────

let window;
let doc;

before(async () => {
  const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
  const dom  = new JSDOM(html, { url: 'http://localhost/' });
  window = dom.window;
  doc    = window.document;

  // Set globals before importing app.js so its top-level getElementById calls
  // bind to this DOM.  navigator is a getter-only property in Node's globalThis,
  // so we use Object.defineProperty to override it.
  globalThis.document  = doc;
  globalThis.window    = window;
  Object.defineProperty(globalThis, 'navigator', {
    value: window.navigator,
    configurable: true,
    writable: true,
  });

  // Default no-op fetch; each test overrides it.
  globalThis.fetch = async () => ({
    ok: true, status: 200,
    headers: { get: () => null },
    json: async () => ({}),
  });

  const appUrl = pathToFileURL(resolve(__dirname, '../app.js')).href;
  await import(appUrl);
});

/** Reset wallet search state between tests. */
function resetDOM() {
  // Reset Horizon network checkbox to mainnet.
  const toggle = doc.getElementById('horizonTestnet');
  if (toggle.checked) {
    toggle.checked = false;
    toggle.dispatchEvent(new window.Event('change'));
  }
  // Clear the address input and hide results / error.
  doc.getElementById('addressInput').value = '';
  doc.getElementById('errorMsg').classList.add('hidden');
  doc.getElementById('errorMsg').textContent = '';
  doc.getElementById('resultsSection').classList.add('hidden');
  doc.getElementById('transactionsList').innerHTML = '';
  doc.getElementById('loadMoreBtn').classList.add('hidden');
  doc.getElementById('loadMoreBtn').disabled = false;
  doc.getElementById('loadMoreBtn').textContent = 'Load More';
  doc.getElementById('emptyState').classList.remove('hidden');
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test('integration: valid address shows results with transaction rows', async () => {
  resetDOM();

  globalThis.fetch = async (url) => {
    if (url.includes('/transactions')) {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => fakeTxPage(TX_PAGE_SIZE, 'cursor1') };
    }
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => fakeAccount() };
  };

  doc.getElementById('addressInput').value = VALID_ADDRESS;
  doc.getElementById('searchBtn').click();
  await new Promise(r => setTimeout(r, 50));

  assert.equal(doc.getElementById('resultsSection').classList.contains('hidden'), false,
    'results section should be visible');
  assert.equal(doc.getElementById('errorMsg').classList.contains('hidden'), true,
    'error message should be hidden');

  const rows = doc.getElementById('transactionsList').querySelectorAll('.tx-item');
  assert.equal(rows.length, TX_PAGE_SIZE,
    `should render ${TX_PAGE_SIZE} transaction rows; got ${rows.length}`);

  assert.equal(doc.getElementById('loadMoreBtn').classList.contains('hidden'), false,
    'Load More button should be visible after a full page');
});

test('integration: invalid address shows error, results stay hidden', async () => {
  resetDOM();

  doc.getElementById('addressInput').value = 'NOTAVALIDADDRESS';
  doc.getElementById('searchBtn').click();
  await new Promise(r => setTimeout(r, 10));

  assert.equal(doc.getElementById('errorMsg').classList.contains('hidden'), false,
    'error message should be visible');
  assert.ok(doc.getElementById('errorMsg').textContent.length > 0,
    'error message should have text');
  assert.equal(doc.getElementById('resultsSection').classList.contains('hidden'), true,
    'results section must stay hidden');
});

test('integration: Load More appends transaction rows', async () => {
  resetDOM();

  globalThis.fetch = async (url) => {
    if (url.includes('cursor=')) {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => fakeTxPage(5, null) };
    }
    if (url.includes('/transactions')) {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => fakeTxPage(TX_PAGE_SIZE, 'cursor2') };
    }
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => fakeAccount() };
  };

  // Run initial search.
  doc.getElementById('addressInput').value = VALID_ADDRESS;
  doc.getElementById('searchBtn').click();
  await new Promise(r => setTimeout(r, 50));

  const beforeRows = doc.getElementById('transactionsList').querySelectorAll('.tx-item').length;
  assert.equal(beforeRows, TX_PAGE_SIZE, `expected ${TX_PAGE_SIZE} rows before Load More`);

  // Click Load More.
  doc.getElementById('loadMoreBtn').click();
  await new Promise(r => setTimeout(r, 50));

  const afterRows = doc.getElementById('transactionsList').querySelectorAll('.tx-item').length;
  assert.equal(afterRows, TX_PAGE_SIZE + 5,
    `should have ${TX_PAGE_SIZE + 5} rows after Load More; got ${afterRows}`);
});

test('integration: Load More links stay on original network after checkbox toggle', async () => {
  resetDOM();

  globalThis.fetch = async (url) => {
    if (url.includes('cursor=')) {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => fakeTxPage(3, null) };
    }
    if (url.includes('/transactions')) {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => fakeTxPage(TX_PAGE_SIZE, 'cursor3') };
    }
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => fakeAccount() };
  };

  // Search on mainnet.
  doc.getElementById('addressInput').value = VALID_ADDRESS;
  doc.getElementById('searchBtn').click();
  await new Promise(r => setTimeout(r, 50));

  // Confirm initial links point to mainnet explorer.
  const initialLinks = Array.from(doc.getElementById('transactionsList').querySelectorAll('a.tx-hash'));
  assert.ok(initialLinks.length > 0, 'should have links after search');
  assert.ok(
    initialLinks.every(a => a.href.includes('/public/')),
    `all initial links should use mainnet explorer; first href: ${initialLinks[0]?.href}`
  );

  // Toggle the Horizon checkbox to testnet AFTER the search.
  const toggle = doc.getElementById('horizonTestnet');
  toggle.checked = true;
  toggle.dispatchEvent(new window.Event('change'));

  // Click Load More.
  doc.getElementById('loadMoreBtn').click();
  await new Promise(r => setTimeout(r, 50));

  // The 3 newly appended rows must also use the mainnet explorer.
  const allLinks = Array.from(doc.getElementById('transactionsList').querySelectorAll('a.tx-hash'));
  assert.equal(allLinks.length, TX_PAGE_SIZE + 3,
    `expected ${TX_PAGE_SIZE + 3} total links; got ${allLinks.length}`);
  assert.ok(
    allLinks.every(a => a.href.includes('/public/')),
    `all links (including Load More) must use mainnet explorer after toggle; ` +
    `found testnet link: ${allLinks.find(a => !a.href.includes('/public/'))?.href}`
  );
});

test('integration: testnet checkbox sends next search to testnet Horizon', async () => {
  resetDOM();

  // Collect the Horizon base URLs that fetch is called with for /transactions.
  const txUrls = [];

  globalThis.fetch = async (url) => {
    if (url.includes('/transactions')) {
      txUrls.push(url);
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => fakeTxPage(5, null) };
    }
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => fakeAccount() };
  };

  // First search: mainnet (checkbox unchecked).
  doc.getElementById('addressInput').value = VALID_ADDRESS;
  doc.getElementById('searchBtn').click();
  await new Promise(r => setTimeout(r, 50));

  assert.ok(txUrls.length > 0, 'fetch should have been called for transactions');
  assert.ok(
    txUrls[0].includes('horizon.stellar.org') && !txUrls[0].includes('testnet'),
    `first search should use mainnet Horizon; got: ${txUrls[0]}`
  );

  // Toggle checkbox to testnet.
  const toggle = doc.getElementById('horizonTestnet');
  toggle.checked = true;
  toggle.dispatchEvent(new window.Event('change'));

  txUrls.length = 0;  // reset the collector

  // Second search: should now go to testnet Horizon.
  doc.getElementById('addressInput').value = VALID_ADDRESS;
  doc.getElementById('searchBtn').click();
  await new Promise(r => setTimeout(r, 50));

  assert.ok(txUrls.length > 0, 'fetch should have been called for second search');
  assert.ok(
    txUrls[0].includes('horizon-testnet.stellar.org'),
    `second search should use testnet Horizon after checkbox toggle; got: ${txUrls[0]}`
  );
});

// ── Soroban contract inspection ───────────────────────────────────────────────

test('integration: contract inspector calls getLedgerEntries RPC method', async () => {
  // Track the JSON-RPC method names that app.js calls.
  const rpcCalls = [];

  globalThis.fetch = async (url, opts) => {
    // Soroban RPC calls are POST with JSON body.
    if (opts && opts.method === 'POST' && opts.body) {
      const body = JSON.parse(opts.body);
      if (body.method) {
        rpcCalls.push(body.method);
        // Return a minimal valid getLedgerEntries response.
        if (body.method === 'getLedgerEntries') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({ result: { entries: [], latestLedger: 1000 } }),
          };
        }
        if (body.method === 'getLatestLedger') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({ result: { sequence: 1000 } }),
          };
        }
        if (body.method === 'getEvents') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({ result: { events: [], latestLedger: 1000 } }),
          };
        }
      }
    }
    return { ok: false, status: 500, json: async () => ({}) };
  };

  // Trigger contract inspection with a valid C... ID.
  doc.getElementById('contractInput').value = 'CAIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRDB3V';
  doc.getElementById('contractSearchBtn').click();
  await new Promise(r => setTimeout(r, 300));

  // Verify that app.js called getLedgerEntries.
  assert.ok(
    rpcCalls.includes('getLedgerEntries'),
    `app.js should call getLedgerEntries for contract inspection; got: ${rpcCalls.join(', ')}`
  );
});

test('integration: contract inspector calls getEvents for recent events', async () => {
  const rpcCalls = [];

  globalThis.fetch = async (url, opts) => {
    if (opts && opts.method === 'POST' && opts.body) {
      const body = JSON.parse(opts.body);
      if (body.method) {
        rpcCalls.push(body.method);
        if (body.method === 'getLedgerEntries') {
          // Return a stellar_asset instance entry so the app continues to events.
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              result: {
                entries: [{
                  xdr: 'AAAABgAAAAAAAAABEREREREREREREREREREREREREREREREREREREREREREAAAAUAAAAAQAAABMAAAABAAAAAA==',
                  lastModifiedLedgerSeq: 1000,
                }],
                latestLedger: 1000,
              },
            }),
          };
        }
        if (body.method === 'getLatestLedger') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({ result: { sequence: 1000 } }),
          };
        }
        if (body.method === 'getEvents') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({ result: { events: [], latestLedger: 1000 } }),
          };
        }
      }
    }
    return { ok: false, status: 500, json: async () => ({}) };
  };

  doc.getElementById('contractInput').value = 'CAIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRDB3V';
  doc.getElementById('contractSearchBtn').click();
  await new Promise(r => setTimeout(r, 300));

  // After getLedgerEntries, app.js should call getEvents.
  assert.ok(
    rpcCalls.includes('getEvents'),
    `app.js should call getEvents for contract events; got: ${rpcCalls.join(', ')}`
  );
});

test('integration: contract inspector renders <details> with "Raw XDR" summary', async () => {
  globalThis.fetch = async (url, opts) => {
    if (opts && opts.method === 'POST' && opts.body) {
      const body = JSON.parse(opts.body);
      if (body.method === 'getLedgerEntries') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            result: {
              entries: [{
                xdr: 'AAAABgAAAAAAAAABEREREREREREREREREREREREREREREREREREREREREREAAAAUAAAAAQAAABMAAAABAAAAAA==',
                lastModifiedLedgerSeq: 1000,
              }],
              latestLedger: 1000,
            },
          }),
        };
      }
      if (body.method === 'getLatestLedger') {
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ result: { sequence: 1000 } }) };
      }
      if (body.method === 'getEvents') {
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ result: { events: [], latestLedger: 1000 } }) };
      }
    }
    return { ok: false, status: 500, json: async () => ({}) };
  };

  doc.getElementById('contractInput').value = 'CAIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRDB3V';
  doc.getElementById('contractSearchBtn').click();
  await new Promise(r => setTimeout(r, 150));

  // Check that the entry-item in contractEntriesList contains a <details> with <summary>Raw XDR</summary>.
  const entriesList = doc.getElementById('contractEntriesList');
  const detailsEls = entriesList.querySelectorAll('details');
  assert.ok(detailsEls.length > 0, 'contract entries list should contain <details> elements');

  const summaries = Array.from(detailsEls).map(d => d.querySelector('summary')?.textContent || '');
  assert.ok(
    summaries.some(s => s.includes('Raw XDR')),
    `at least one <details> should have summary "Raw XDR"; got: ${summaries.join(', ')}`
  );
});
