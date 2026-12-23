/**
 * tests/wasm-hash.test.js — Regression tests for the Wasm hash decode bug.
 *
 * Bug: src/soroban.js decodeXdrEntry used Array.from(exec.wasmHash) to read
 * the 32 hash bytes.  In @stellar/stellar-sdk 17.1.0, exec.wasmHash is a
 * Hash object (class BytesValue); its raw bytes are in exec.wasmHash.value,
 * not on the object itself.  Array.from(exec.wasmHash) produces an empty
 * array, so the returned wasmHash string was always "".
 *
 * Fix: read Array.from(exec.wasmHash.value) instead.
 *
 * Both tests build real XDR with the installed SDK — no hand-made mock
 * objects — so they catch regressions if the SDK's internal representation
 * ever changes again.
 *
 * The Wasm test is written so that it fails on the unfixed code (wasmHash
 * returns "") and passes only after the fix is applied.
 *
 * Run with: node --test tests/wasm-hash.test.js
 */

'use strict';

const { test }   = require('node:test');
const assert     = require('node:assert/strict');
const { JSDOM }  = require('jsdom');
const { pathToFileURL } = require('url');
const { resolve } = require('path');

function moduleUrl(rel) {
  return pathToFileURL(resolve(__dirname, rel)).href;
}

// ── XDR helpers (build real entries with the installed SDK) ──────────────────

const SDK = require('@stellar/stellar-sdk');

/**
 * Build a base64 LedgerEntryData for a wasm contract instance entry.
 * @param {Buffer} wasmHashBytes  32-byte wasm hash
 * @param {Buffer} contractBytes  32-byte raw contract address bytes
 * @returns {string}  base64 XDR
 */
function buildWasmInstanceXdr(wasmHashBytes, contractBytes) {
  const contractId = SDK.StrKey.encodeContract(contractBytes);
  const addr = new SDK.Contract(contractId).address().toScAddress();
  const ep   = SDK.xdr.ExtensionPoint.fromXDR(Buffer.from([0, 0, 0, 0]));
  const exec = new SDK.xdr.ContractExecutableWasm(wasmHashBytes);
  const instance = new SDK.xdr.ScContractInstance({ executable: exec, storage: null });
  const val = SDK.xdr.ScVal.scvContractInstance(instance);
  const contractData = new SDK.xdr.ContractDataEntry({
    ext: ep,
    contract: addr,
    key: SDK.xdr.ScVal.scvLedgerKeyContractInstance(),
    durability: SDK.xdr.ContractDataDurability.persistent,
    val,
  });
  return SDK.xdr.LedgerEntryData.contractData(contractData).toXDR('base64');
}

/**
 * Build a base64 LedgerEntryData for a stellar_asset contract instance entry.
 * @param {Buffer} contractBytes  32-byte raw contract address bytes
 * @returns {string}  base64 XDR
 */
function buildStellarAssetInstanceXdr(contractBytes) {
  const contractId = SDK.StrKey.encodeContract(contractBytes);
  const addr = new SDK.Contract(contractId).address().toScAddress();
  const ep   = SDK.xdr.ExtensionPoint.fromXDR(Buffer.from([0, 0, 0, 0]));
  const exec = new SDK.xdr.ContractExecutableStellarAsset();
  const instance = new SDK.xdr.ScContractInstance({ executable: exec, storage: null });
  const val = SDK.xdr.ScVal.scvContractInstance(instance);
  const contractData = new SDK.xdr.ContractDataEntry({
    ext: ep,
    contract: addr,
    key: SDK.xdr.ScVal.scvLedgerKeyContractInstance(),
    durability: SDK.xdr.ContractDataDurability.persistent,
    val,
  });
  return SDK.xdr.LedgerEntryData.contractData(contractData).toXDR('base64');
}

/** Install a window global that makes the SDK available to src/soroban.js. */
function installSdk() {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  dom.window.StellarSdk = SDK;
  globalThis.window = dom.window;
}

// ── Tests ────────────────────────────────────────────────────────────────────

test('decodeXdrEntry (wasm contract): wasmHash is the correct 64-char hex string', async () => {
  // This test fails on the unfixed code because Array.from(exec.wasmHash)
  // returns [] for a Hash object, producing wasmHash = "" instead of the
  // expected hex string.
  installSdk();

  const { decodeXdrEntry } = await import(moduleUrl('../src/soroban.js'));

  const knownHash = 'aabbccddaabbccddaabbccddaabbccddaabbccddaabbccddaabbccddaabbccdd';
  const wasmHashBytes  = Buffer.from(knownHash, 'hex');
  const contractBytes  = Buffer.alloc(32, 0x11);
  const xdrBase64 = buildWasmInstanceXdr(wasmHashBytes, contractBytes);

  const result = decodeXdrEntry(xdrBase64, 'instance');

  // The fundamental assertion: wasmHash must equal the 64-char hex we put in.
  // On the unfixed code this fails because wasmHash is "" (empty string).
  assert.equal(
    result.wasmHash,
    knownHash,
    `wasmHash should be "${knownHash}"; got "${result.wasmHash}". ` +
    'This is the Array.from(exec.wasmHash) bug — fix it by reading exec.wasmHash.value.'
  );

  // The decoded label must include the first 16 chars of the hash.
  assert.ok(
    result.decoded.includes(knownHash.slice(0, 16)),
    `decoded label should include first 16 hex chars of the hash; got: "${result.decoded}"`
  );

  assert.equal(result.isStellarAsset, false, 'wasm contract must not be flagged as stellar_asset');
});

test('decodeXdrEntry (stellar_asset contract): wasmHash is null and isStellarAsset is true', async () => {
  installSdk();

  const { decodeXdrEntry } = await import(moduleUrl('../src/soroban.js'));

  const contractBytes = Buffer.alloc(32, 0x22);
  const xdrBase64 = buildStellarAssetInstanceXdr(contractBytes);

  const result = decodeXdrEntry(xdrBase64, 'instance');

  assert.equal(result.wasmHash, null, 'stellar_asset contract has no wasm hash');
  assert.equal(result.isStellarAsset, true, 'isStellarAsset must be true for stellar_asset');
  assert.ok(
    result.decoded.includes('stellar_asset'),
    `decoded label should mention stellar_asset; got: "${result.decoded}"`
  );
});

// ── R18: scValToNative on a data entry ───────────────────────────────────────
//
// The claim: `scValToNative` conversion for data entries.
// The code: src/soroban.js decodeXdrEntry, non-instance branch calls
//   sdk.scValToNative(val).
//
// This test builds a real contractData XDR entry with a known value
// (a bigint 42 stored as i128) using the installed SDK, then passes it to
// decodeXdrEntry with entryType='data'.  It asserts that the decoded string
// includes the native representation of 42 (not an error message).
//
// Without scValToNative this would fall through to the xdrValTypeLabel
// branch and return something like "<scvI128>" instead of "42".

function buildDataEntryXdr(contractBytes, key, val) {
  const contractId = SDK.StrKey.encodeContract(contractBytes);
  const addr = new SDK.Contract(contractId).address().toScAddress();
  const ep   = SDK.xdr.ExtensionPoint.fromXDR(Buffer.from([0, 0, 0, 0]));
  const contractData = new SDK.xdr.ContractDataEntry({
    ext: ep,
    contract: addr,
    key,
    durability: SDK.xdr.ContractDataDurability.persistent,
    val,
  });
  return SDK.xdr.LedgerEntryData.contractData(contractData).toXDR('base64');
}

test('decodeXdrEntry (data entry): scValToNative converts i128 value to native bigint string', async () => {
  installSdk();

  const { decodeXdrEntry } = await import(moduleUrl('../src/soroban.js'));

  const contractBytes = Buffer.alloc(32, 0x33);
  const key = SDK.xdr.ScVal.scvSymbol('balance');
  const val = SDK.nativeToScVal(BigInt(42), { type: 'i128' });

  const xdrBase64 = buildDataEntryXdr(contractBytes, key, val);

  const result = decodeXdrEntry(xdrBase64, 'data');

  assert.ok(
    !result.decoded.includes('SDK not loaded'),
    `decoded must not say "SDK not loaded"; got: "${result.decoded}"`
  );
  assert.ok(
    !result.decoded.includes('decode error'),
    `decoded must not say "decode error"; got: "${result.decoded}"`
  );
  // scValToNative converts an i128 ScVal to a bigint; formatNative renders it
  // as the bigint's string representation (e.g. "42n" or "42").
  assert.ok(
    result.decoded.includes('42'),
    `decoded should include the native value "42"; got: "${result.decoded}"`
  );
});
