/**
 * tests/api.test.js — Tests for src/api.js.
 *
 * Covers fetchAccount, fetchTransactions, and sorobanRpc: success paths,
 * timeout (AbortError), network errors, 404, 429 (with and without
 * Retry-After), other HTTP errors, and Soroban RPC body errors.
 *
 * Uses globalThis.fetch as a seam: api.js calls the bare `fetch` global,
 * which resolves through globalThis in Node 24.  Each test replaces it
 * before calling the function under test, then restores the original.
 *
 * Run with: node --test tests/api.test.js
 */

'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('url');
const { resolve } = require('path');

let api;
let originalFetch;

before(async () => {
  originalFetch = globalThis.fetch;
  // Provide a no-op fetch so the module loads without error.
  globalThis.fetch = async () => ({
    ok: true, status: 200,
    headers: { get: () => null },
    json: async () => ({}),
  });
  const url = pathToFileURL(resolve(__dirname, '../src/api.js')).href;
  api = await import(url);
});

after(() => {
  globalThis.fetch = originalFetch;
});

/** Replace globalThis.fetch for the duration of one test. */
function mockFetch(impl) {
  globalThis.fetch = impl;
}

// ── fetchAccount ──────────────────────────────────────────────────────────────

test('fetchAccount: success returns parsed JSON', async () => {
  mockFetch(async () => ({
    ok: true, status: 200,
    headers: { get: () => null },
    json: async () => ({ account_id: 'GABC', sequence: '1', balances: [] }),
  }));
  const account = await api.fetchAccount('GABC', api.HORIZON_MAINNET);
  assert.equal(account.account_id, 'GABC');
  assert.equal(account.sequence, '1');
});

test('fetchAccount: 404 throws "Account not found"', async () => {
  mockFetch(async () => ({
    ok: false, status: 404, statusText: 'Not Found',
    headers: { get: () => null },
    json: async () => ({}),
  }));
  await assert.rejects(
    () => api.fetchAccount('GABC', api.HORIZON_MAINNET),
    (err) => {
      assert.ok(err.message.includes('Account not found'), `got: "${err.message}"`);
      return true;
    }
  );
});

test('fetchAccount: 429 with Retry-After header includes wait seconds', async () => {
  mockFetch(async () => ({
    ok: false, status: 429, statusText: 'Too Many Requests',
    headers: { get: (h) => h === 'Retry-After' ? '7' : null },
    json: async () => ({}),
  }));
  await assert.rejects(
    () => api.fetchAccount('GABC', api.HORIZON_MAINNET),
    (err) => {
      assert.ok(err.message.includes('Rate limited'), `got: "${err.message}"`);
      assert.ok(err.message.includes('7'), `expected wait seconds in message, got: "${err.message}"`);
      return true;
    }
  );
});

test('fetchAccount: 429 without Retry-After still throws rate-limit error', async () => {
  mockFetch(async () => ({
    ok: false, status: 429, statusText: 'Too Many Requests',
    headers: { get: () => null },
    json: async () => ({}),
  }));
  await assert.rejects(
    () => api.fetchAccount('GABC', api.HORIZON_MAINNET),
    (err) => {
      assert.ok(err.message.includes('Rate limited'), `got: "${err.message}"`);
      return true;
    }
  );
});

test('fetchAccount: other HTTP error throws with status code', async () => {
  mockFetch(async () => ({
    ok: false, status: 503, statusText: 'Service Unavailable',
    headers: { get: () => null },
    json: async () => ({}),
  }));
  await assert.rejects(
    () => api.fetchAccount('GABC', api.HORIZON_MAINNET),
    (err) => {
      assert.ok(err.message.includes('503'), `got: "${err.message}"`);
      return true;
    }
  );
});

test('fetchAccount: AbortError throws "Request timed out"', async () => {
  mockFetch(async (_url, opts) => new Promise((_res, rej) => {
    opts.signal.addEventListener('abort', () => {
      const e = new Error('The operation was aborted');
      e.name = 'AbortError';
      rej(e);
    });
  }));
  // Use a 1 ms timeout by temporarily patching the module's timeout.
  // We trigger the abort by signalling directly — api.js uses a 15 s timer
  // internally, so we simulate an AbortError from fetch itself.
  //
  // To avoid waiting 15 s, we raise the AbortError synchronously on the
  // first tick after the signal is attached.
  globalThis.fetch = async (_url, opts) => {
    // Abort asap by scheduling a microtask.
    Promise.resolve().then(() => opts.signal.dispatchEvent(new Event('abort')));
    return new Promise((_res, rej) => {
      opts.signal.addEventListener('abort', () => {
        const e = new Error('The operation was aborted');
        e.name = 'AbortError';
        rej(e);
      });
    });
  };
  await assert.rejects(
    () => api.fetchAccount('GABC', api.HORIZON_MAINNET),
    (err) => {
      assert.ok(err.message.includes('timed out'), `got: "${err.message}"`);
      return true;
    }
  );
});

test('fetchAccount: non-AbortError network failure throws "Network error"', async () => {
  mockFetch(async () => { throw new Error('Failed to fetch'); });
  await assert.rejects(
    () => api.fetchAccount('GABC', api.HORIZON_MAINNET),
    (err) => {
      assert.ok(err.message.includes('Network error'), `got: "${err.message}"`);
      return true;
    }
  );
});

// ── fetchTransactions ─────────────────────────────────────────────────────────

test('fetchTransactions: success returns paged response', async () => {
  const fake = {
    _embedded: { records: [{ hash: 'abc', successful: true, operation_count: 1 }] },
    _links: { next: { href: 'https://horizon.stellar.org/next?cursor=1' } },
  };
  mockFetch(async () => ({
    ok: true, status: 200,
    headers: { get: () => null },
    json: async () => fake,
  }));
  const result = await api.fetchTransactions('GABC', api.HORIZON_MAINNET);
  assert.equal(result._embedded.records.length, 1);
  assert.equal(result._embedded.records[0].hash, 'abc');
});

test('fetchTransactions: uses pageUrl when provided', async () => {
  let calledUrl = '';
  mockFetch(async (url) => {
    calledUrl = url;
    return {
      ok: true, status: 200,
      headers: { get: () => null },
      json: async () => ({ _embedded: { records: [] }, _links: {} }),
    };
  });
  const pageUrl = 'https://horizon.stellar.org/accounts/GABC/transactions?cursor=xyz&limit=15';
  await api.fetchTransactions('GABC', api.HORIZON_MAINNET, pageUrl);
  assert.equal(calledUrl, pageUrl, `should use pageUrl directly; called: ${calledUrl}`);
});

test('fetchTransactions: 429 throws rate-limit error', async () => {
  mockFetch(async () => ({
    ok: false, status: 429, statusText: 'Too Many Requests',
    headers: { get: (h) => h === 'Retry-After' ? '3' : null },
    json: async () => ({}),
  }));
  await assert.rejects(
    () => api.fetchTransactions('GABC', api.HORIZON_MAINNET),
    (err) => {
      assert.ok(err.message.includes('Rate limited'), `got: "${err.message}"`);
      return true;
    }
  );
});

test('fetchTransactions: other HTTP error throws with status', async () => {
  mockFetch(async () => ({
    ok: false, status: 500, statusText: 'Internal Server Error',
    headers: { get: () => null },
    json: async () => ({}),
  }));
  await assert.rejects(
    () => api.fetchTransactions('GABC', api.HORIZON_MAINNET),
    (err) => {
      assert.ok(err.message.includes('500'), `got: "${err.message}"`);
      return true;
    }
  );
});

// ── sorobanRpc ────────────────────────────────────────────────────────────────

test('sorobanRpc: success returns result field', async () => {
  mockFetch(async () => ({
    ok: true, status: 200,
    headers: { get: () => null },
    json: async () => ({ jsonrpc: '2.0', id: 1, result: { sequence: 9999 } }),
  }));
  const result = await api.sorobanRpc(api.SOROBAN_RPC_TESTNET, 'getLatestLedger', {});
  assert.equal(result.sequence, 9999);
});

test('sorobanRpc: 429 throws rate-limit error', async () => {
  mockFetch(async () => ({
    ok: false, status: 429, statusText: 'Too Many Requests',
    headers: { get: (h) => h === 'Retry-After' ? '10' : null },
    json: async () => ({}),
  }));
  await assert.rejects(
    () => api.sorobanRpc(api.SOROBAN_RPC_TESTNET, 'getLatestLedger', {}),
    (err) => {
      assert.ok(err.message.includes('Rate limited'), `got: "${err.message}"`);
      assert.ok(err.message.includes('10'), `expected wait time; got: "${err.message}"`);
      return true;
    }
  );
});

test('sorobanRpc: HTTP error throws with status', async () => {
  mockFetch(async () => ({
    ok: false, status: 502, statusText: 'Bad Gateway',
    headers: { get: () => null },
    json: async () => ({}),
  }));
  await assert.rejects(
    () => api.sorobanRpc(api.SOROBAN_RPC_TESTNET, 'getLatestLedger', {}),
    (err) => {
      assert.ok(err.message.includes('502'), `got: "${err.message}"`);
      return true;
    }
  );
});

test('sorobanRpc: RPC body error (generic) throws "Soroban RPC error:"', async () => {
  mockFetch(async () => ({
    ok: true, status: 200,
    headers: { get: () => null },
    json: async () => ({ error: { message: 'some internal error' } }),
  }));
  await assert.rejects(
    () => api.sorobanRpc(api.SOROBAN_RPC_TESTNET, 'getLedgerEntries', {}),
    (err) => {
      assert.ok(err.message.includes('Soroban RPC error'), `got: "${err.message}"`);
      assert.ok(err.message.includes('some internal error'), `got: "${err.message}"`);
      return true;
    }
  );
});

test('sorobanRpc: RPC body error "not found" throws contract-not-found message', async () => {
  mockFetch(async () => ({
    ok: true, status: 200,
    headers: { get: () => null },
    json: async () => ({ error: { message: 'contract not found on ledger' } }),
  }));
  await assert.rejects(
    () => api.sorobanRpc(api.SOROBAN_RPC_TESTNET, 'getLedgerEntries', {}),
    (err) => {
      assert.ok(err.message.includes('Contract not found'), `got: "${err.message}"`);
      return true;
    }
  );
});

test('sorobanRpc: sends correct JSON-RPC body', async () => {
  let sentBody;
  mockFetch(async (_url, opts) => {
    sentBody = JSON.parse(opts.body);
    return {
      ok: true, status: 200,
      headers: { get: () => null },
      json: async () => ({ result: {} }),
    };
  });
  await api.sorobanRpc(api.SOROBAN_RPC_TESTNET, 'getEvents', { startLedger: 42 });
  assert.equal(sentBody.jsonrpc, '2.0');
  assert.equal(sentBody.method, 'getEvents');
  assert.equal(sentBody.params.startLedger, 42);
});
