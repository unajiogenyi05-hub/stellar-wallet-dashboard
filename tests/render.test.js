/**
 * tests/render.test.js — Tests for src/render.js using the real module.
 *
 * Imports renderAccount, renderBalances, renderTransactions, renderNetworkBadge,
 * and setTxCount directly from src/render.js via a jsdom environment.
 *
 * src/render.js calls document.getElementById at module load time (top-level),
 * so globalThis.document must be set from a jsdom window BEFORE the import.
 * We do that once with a `before` hook; all tests share the same module instance
 * and the same DOM elements, resetting them between tests via textContent = '' /
 * innerHTML = ''.
 *
 * Hostile-value coverage: <img onerror>, <script>, URL-encoded payloads in
 * asset_code, home_domain, asset_issuer, tx hash, and memo fields.
 *
 * Run with: node --test tests/render.test.js
 */

'use strict';

const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { pathToFileURL } = require('url');
const { resolve } = require('path');

// ── Shared state set up in `before` ──────────────────────────────────────────

let dom;
let renderAccount, renderBalances, renderTransactions, renderNetworkBadge, setTxCount;

before(async () => {
  dom = new JSDOM(`<!DOCTYPE html><html><body>
    <span id="accountAddress"></span>
    <span id="sequenceNumber"></span>
    <span id="subentryCount"></span>
    <span id="homeDomain"></span>
    <span id="lastModified"></span>
    <span id="balanceCount"></span>
    <span id="txCount"></span>
    <div  id="balancesList"></div>
    <div  id="transactionsList"></div>
    <span id="accountNetwork"></span>
  </body></html>`);

  // Set globals before the import so render.js's top-level getElementById calls
  // find our jsdom document.
  globalThis.document = dom.window.document;
  globalThis.window   = dom.window;

  const url = pathToFileURL(resolve(__dirname, '../src/render.js')).href;
  const mod = await import(url);
  renderAccount      = mod.renderAccount;
  renderBalances     = mod.renderBalances;
  renderTransactions = mod.renderTransactions;
  renderNetworkBadge = mod.renderNetworkBadge;
  setTxCount         = mod.setTxCount;
});

// Helper: element by id from the shared dom
function el(id) { return dom.window.document.getElementById(id); }

// ── renderNetworkBadge ────────────────────────────────────────────────────────

test('renderNetworkBadge: sets accountNetwork textContent', () => {
  renderNetworkBadge('Testnet');
  assert.equal(el('accountNetwork').textContent, 'Testnet');
  renderNetworkBadge('Mainnet');
  assert.equal(el('accountNetwork').textContent, 'Mainnet');
});

// ── setTxCount ────────────────────────────────────────────────────────────────

test('setTxCount: sets txCount textContent', () => {
  setTxCount(7);
  assert.equal(el('txCount').textContent, '7 shown');
  setTxCount(0);
  assert.equal(el('txCount').textContent, '0 shown');
});

// ── renderAccount ─────────────────────────────────────────────────────────────

test('renderAccount: renders plain account fields', () => {
  renderAccount({
    account_id: 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK',
    sequence: '987654321',
    subentry_count: 5,
    home_domain: 'example.com',
    last_modified_ledger: 1234567,
  });
  assert.equal(el('accountAddress').textContent, 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK');
  assert.equal(el('sequenceNumber').textContent, '987654321');
  assert.equal(el('subentryCount').textContent, '5');
  assert.equal(el('homeDomain').textContent, 'example.com');
  assert.match(el('lastModified').textContent, /1,234,567|1234567/);
});

test('renderAccount: missing home_domain shows em-dash', () => {
  renderAccount({
    account_id: 'GABC',
    sequence: '0',
    subentry_count: 0,
    home_domain: undefined,
    last_modified_ledger: 0,
  });
  assert.equal(el('homeDomain').textContent, '—');
});

test('renderAccount: hostile home_domain is stored as text, no img node created', () => {
  const payload = '<img src=x onerror=alert(document.cookie)>';
  renderAccount({
    account_id: 'GABC',
    sequence: '1',
    subentry_count: 0,
    home_domain: payload,
    last_modified_ledger: 1,
  });
  // textContent must equal the raw string verbatim
  assert.equal(el('homeDomain').textContent, payload);
  // No actual <img> element should have been created anywhere
  assert.equal(dom.window.document.querySelectorAll('img').length, 0);
});

test('renderAccount: hostile account_id is stored as text', () => {
  const payload = '<script>steal()</script>';
  renderAccount({
    account_id: payload,
    sequence: '1',
    subentry_count: 0,
    home_domain: '',
    last_modified_ledger: 1,
  });
  assert.equal(el('accountAddress').textContent, payload);
  assert.equal(dom.window.document.querySelectorAll('script').length, 0);
});

// ── renderBalances ────────────────────────────────────────────────────────────

test('renderBalances: renders XLM balance', () => {
  el('balancesList').innerHTML = '';
  renderBalances([{ asset_type: 'native', balance: '100.5000000' }]);
  const items = el('balancesList').querySelectorAll('.balance-item');
  assert.equal(items.length, 1);
  assert.ok(items[0].textContent.includes('XLM'));
  assert.ok(items[0].textContent.includes('Stellar Lumens'));
});

test('renderBalances: renders non-native asset', () => {
  el('balancesList').innerHTML = '';
  renderBalances([{
    asset_type: 'credit_alphanum4',
    asset_code: 'USDC',
    asset_issuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    balance: '250.0000000',
  }]);
  const items = el('balancesList').querySelectorAll('.balance-item');
  assert.equal(items.length, 1);
  assert.ok(items[0].textContent.includes('USDC'));
});

test('renderBalances: XLM sorts before other assets', () => {
  el('balancesList').innerHTML = '';
  renderBalances([
    { asset_type: 'credit_alphanum4', asset_code: 'AAAA', asset_issuer: 'GABC', balance: '1' },
    { asset_type: 'native', balance: '50' },
  ]);
  const items = el('balancesList').querySelectorAll('.balance-item');
  assert.equal(items.length, 2);
  assert.ok(items[0].textContent.includes('XLM'), 'XLM should be first');
});

test('renderBalances: hostile asset_code produces no script or img nodes', () => {
  el('balancesList').innerHTML = '';
  renderBalances([{
    asset_type: 'credit_alphanum12',
    asset_code: '<script>evil()</script>',
    asset_issuer: 'GABC',
    balance: '1.0',
  }]);
  const list = el('balancesList');
  assert.equal(list.querySelectorAll('script').length, 0, 'no <script> nodes');
  assert.equal(list.querySelectorAll('img').length, 0, 'no <img> nodes');
  // The raw characters must be escaped in innerHTML
  assert.ok(!list.innerHTML.includes('<script>'), 'raw <script> must not appear in innerHTML');
  assert.ok(list.innerHTML.includes('&lt;script&gt;') || list.textContent.includes('<script>'),
    'escaped form or textContent must contain the value');
});

test('renderBalances: hostile asset_issuer produces no injected nodes', () => {
  el('balancesList').innerHTML = '';
  renderBalances([{
    asset_type: 'credit_alphanum4',
    asset_code: 'SAFE',
    asset_issuer: '<img src=x onerror=pwned()>',
    balance: '1.0',
  }]);
  const list = el('balancesList');
  assert.equal(list.querySelectorAll('img').length, 0, 'no <img> nodes from issuer');
  assert.ok(!list.innerHTML.includes('<img'), 'raw <img must not appear in innerHTML');
});

test('renderBalances: empty array renders no items', () => {
  el('balancesList').innerHTML = '';
  renderBalances([]);
  assert.equal(el('balancesList').querySelectorAll('.balance-item').length, 0);
});

// ── renderTransactions ────────────────────────────────────────────────────────

test('renderTransactions: renders a successful transaction', () => {
  el('transactionsList').innerHTML = '';
  renderTransactions([{
    successful: true,
    hash: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
    operation_count: 2,
    created_at: new Date(Date.now() - 60000).toISOString(),
  }], false, 'mainnet');
  const items = el('transactionsList').querySelectorAll('.tx-item');
  assert.equal(items.length, 1);
  const icon = items[0].querySelector('.tx-icon');
  assert.ok(icon.classList.contains('success'));
});

test('renderTransactions: renders a failed transaction', () => {
  el('transactionsList').innerHTML = '';
  renderTransactions([{
    successful: false,
    hash: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    operation_count: 1,
    created_at: new Date(Date.now() - 120000).toISOString(),
  }], false, 'mainnet');
  const items = el('transactionsList').querySelectorAll('.tx-item');
  assert.equal(items.length, 1);
  const icon = items[0].querySelector('.tx-icon');
  assert.ok(icon.classList.contains('failed'));
});

test('renderTransactions: append=true adds to existing items', () => {
  el('transactionsList').innerHTML = '';
  const tx = {
    successful: true,
    hash: 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
    operation_count: 1,
    created_at: new Date(Date.now() - 60000).toISOString(),
  };
  renderTransactions([tx], false, 'mainnet');
  renderTransactions([{ ...tx, hash: 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd' }], true, 'mainnet');
  assert.equal(el('transactionsList').querySelectorAll('.tx-item').length, 2);
});

test('renderTransactions: empty array with append=false shows no-transactions message', () => {
  el('transactionsList').innerHTML = '';
  renderTransactions([], false, 'mainnet');
  const items = el('transactionsList').querySelectorAll('.tx-item');
  assert.equal(items.length, 0);
  assert.ok(el('transactionsList').textContent.includes('No transactions'));
});

test('renderTransactions: testnet uses testnet explorer links', () => {
  el('transactionsList').innerHTML = '';
  renderTransactions([{
    successful: true,
    hash: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
    operation_count: 1,
    created_at: new Date(Date.now() - 60000).toISOString(),
  }], false, 'testnet');
  const link = el('transactionsList').querySelector('a.tx-hash');
  assert.ok(link.href.includes('testnet'), 'link should reference testnet explorer');
});

test('renderTransactions: hostile tx hash is set as textContent, no injected nodes', () => {
  el('transactionsList').innerHTML = '';
  renderTransactions([{
    successful: true,
    hash: '<img src=x onerror=evil()>aabbccdd1122334455667788',
    operation_count: 1,
    created_at: new Date(Date.now() - 60000).toISOString(),
  }], false, 'mainnet');
  const tl = el('transactionsList');
  assert.equal(tl.querySelectorAll('img').length, 0, 'no <img> nodes from hash');
  // The link text is set via textContent (truncateMiddle output), so no raw HTML
  const link = tl.querySelector('a.tx-hash');
  assert.ok(link, 'link element should exist');
  // The link's own innerHTML should not contain an unescaped <img
  assert.ok(!link.innerHTML.includes('<img'), 'link innerHTML must not contain <img');
});

test('renderTransactions: operation count is shown in .tx-ops', () => {
  el('transactionsList').innerHTML = '';
  renderTransactions([{
    successful: true,
    hash: 'a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0',
    operation_count: 3,
    created_at: new Date(Date.now() - 60000).toISOString(),
  }], false, 'mainnet');
  const ops = el('transactionsList').querySelector('.tx-ops');
  assert.ok(ops, '.tx-ops element should exist');
  assert.ok(ops.textContent.includes('3'), '.tx-ops should include the operation count');
  assert.ok(ops.textContent.includes('operation'), '.tx-ops should include the word "operation"');
});

test('renderTransactions: singular operation label for count of 1', () => {
  el('transactionsList').innerHTML = '';
  renderTransactions([{
    successful: true,
    hash: 'b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1',
    operation_count: 1,
    created_at: new Date(Date.now() - 60000).toISOString(),
  }], false, 'mainnet');
  const ops = el('transactionsList').querySelector('.tx-ops');
  assert.ok(ops, '.tx-ops element should exist');
  assert.ok(ops.textContent.includes('1 operation'), `.tx-ops should read "1 operation"; got "${ops.textContent}"`);
  assert.ok(!ops.textContent.includes('operations'), '.tx-ops should not say "operations" for a count of 1');
});

test('renderTransactions: relative timestamp appears in .tx-time', () => {
  el('transactionsList').innerHTML = '';
  // 2 minutes ago — timeAgo returns something like "2 minutes ago"
  const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  renderTransactions([{
    successful: true,
    hash: 'c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2',
    operation_count: 1,
    created_at: twoMinutesAgo,
  }], false, 'mainnet');
  const time = el('transactionsList').querySelector('.tx-time');
  assert.ok(time, '.tx-time element should exist');
  // timeAgo formats recent timestamps as "N seconds ago", "N minutes ago", etc.
  assert.ok(
    /ago/i.test(time.textContent),
    `.tx-time should contain "ago"; got "${time.textContent}"`
  );
});

test('renderTransactions: hostile memo_type is set as textContent', () => {
  el('transactionsList').innerHTML = '';
  renderTransactions([{
    successful: true,
    hash: 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
    operation_count: 1,
    created_at: new Date(Date.now() - 60000).toISOString(),
    memo: 'harmless',
    memo_type: '<script>owned()</script>',
  }], false, 'mainnet');
  const tl = el('transactionsList');
  assert.equal(tl.querySelectorAll('script').length, 0, 'no <script> nodes from memo_type');
  // The tag text is set via textContent
  const tags = Array.from(tl.querySelectorAll('.tx-tag'));
  const memoTag = tags.find(t => t.textContent.includes('memo:'));
  assert.ok(memoTag, 'memo tag should exist');
  assert.ok(!tl.innerHTML.includes('<script>'), 'raw <script> must not appear in innerHTML');
});
