/**
 * tests/soroban.test.js — Unit tests for src/strkey.js
 *
 * Tests the two strkey helpers that app.js uses for contract inspection:
 *   - strKeyToBytes: decodes a C... strkey to 32 raw bytes
 *   - buildContractInstanceKey: builds the XDR base64 for a getLedgerEntries key
 *
 * Imports the real modules from src/ — no copied implementations.
 *
 * Run with: node --test tests/soroban.test.js
 */

'use strict';

const { test } = require('node:test');
const assert   = require('node:assert/strict');
const { pathToFileURL } = require('url');
const { resolve } = require('path');

async function loadStrkey() {
  const url = pathToFileURL(resolve(__dirname, '../src/strkey.js')).href;
  return import(url);
}

// ── strKeyToBytes ─────────────────────────────────────────────────────────────

test('strKeyToBytes: valid contract ID decodes to 32 bytes', async () => {
  const SDK = await import('@stellar/stellar-sdk');
  const { strKeyToBytes } = await loadStrkey();
  const contractBytes = Buffer.alloc(32, 0xab);
  const contractId = SDK.StrKey.encodeContract(contractBytes);

  const result = strKeyToBytes(contractId);
  assert.ok(result instanceof Uint8Array, 'result should be Uint8Array');
  assert.equal(result.length, 32, 'result should be 32 bytes');
  for (let i = 0; i < 32; i++) {
    assert.equal(result[i], 0xab, `byte ${i} should be 0xab`);
  }
});

test('strKeyToBytes: returns null for wrong prefix (G...)', async () => {
  const { strKeyToBytes } = await loadStrkey();
  const gAddress = 'GAAHI26FKE6MGJFD2BLJOPN7UDZMTMKAITAFPZA4MSQRBGSIPVRGBYFK';
  assert.equal(strKeyToBytes(gAddress), null);
});

test('strKeyToBytes: returns null for wrong length', async () => {
  const { strKeyToBytes } = await loadStrkey();
  assert.equal(strKeyToBytes('CABC'), null);
  assert.equal(strKeyToBytes('C' + 'A'.repeat(56)), null);
});

test('strKeyToBytes: returns null for bad checksum', async () => {
  const SDK = await import('@stellar/stellar-sdk');
  const { strKeyToBytes } = await loadStrkey();
  const contractBytes = Buffer.alloc(32, 0xcd);
  const contractId = SDK.StrKey.encodeContract(contractBytes);

  // Flip one character to corrupt the CRC
  const corrupted = contractId.slice(0, -2) +
    (contractId[contractId.length - 2] === 'A' ? 'B' : 'A') +
    contractId.slice(-1);
  assert.equal(strKeyToBytes(corrupted), null, 'corrupted checksum should return null');
});

test('strKeyToBytes: returns null for invalid base32 character', async () => {
  const { strKeyToBytes } = await loadStrkey();
  // '0' and '1' are not in the base32 alphabet (ABCDEFGHIJKLMNOPQRSTUVWXYZ234567)
  assert.equal(strKeyToBytes('C' + '0'.repeat(55)), null);
});

// ── buildContractInstanceKey ──────────────────────────────────────────────────

test('buildContractInstanceKey: output matches SDK xdr.LedgerKey base64', async () => {
  const SDK = await import('@stellar/stellar-sdk');
  const { strKeyToBytes, buildContractInstanceKey } = await loadStrkey();
  const contractBytes = Buffer.alloc(32, 0xab);
  const contractId = SDK.StrKey.encodeContract(contractBytes);

  // Build key using SDK
  const contractObj = new SDK.Contract(contractId);
  const addr = contractObj.address().toScAddress();
  const ledgerKey = SDK.xdr.LedgerKey.contractData(
    new SDK.xdr.LedgerKeyContractData({
      contract: addr,
      key: SDK.xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: SDK.xdr.ContractDataDurability.persistent,
    })
  );
  const sdkBase64 = ledgerKey.toXDR('base64');

  // Build key using our function
  const hashBytes = strKeyToBytes(contractId);
  const ourBase64 = buildContractInstanceKey(hashBytes);

  assert.equal(ourBase64, sdkBase64, 'manual XDR key should match SDK-built key');
});

test('buildContractInstanceKey: ScVal discriminant is 20 (scvLedgerKeyContractInstance)', async () => {
  const { buildContractInstanceKey } = await loadStrkey();
  const contractBytes = new Uint8Array(32).fill(0x01);
  const base64 = buildContractInstanceKey(contractBytes);
  const buf = Buffer.from(base64, 'base64');
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  assert.equal(view.getUint32(40), 20, 'ScVal discriminant at offset 40 must be 20');
});

test('buildContractInstanceKey: LedgerKey discriminant is 6 (contractData)', async () => {
  const { buildContractInstanceKey } = await loadStrkey();
  const contractBytes = new Uint8Array(32).fill(0x01);
  const base64 = buildContractInstanceKey(contractBytes);
  const buf = Buffer.from(base64, 'base64');
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  assert.equal(view.getUint32(0), 6, 'LedgerKey discriminant at offset 0 must be 6');
});

test('buildContractInstanceKey: durability is 1 (persistent)', async () => {
  const { buildContractInstanceKey } = await loadStrkey();
  const contractBytes = new Uint8Array(32).fill(0x01);
  const base64 = buildContractInstanceKey(contractBytes);
  const buf = Buffer.from(base64, 'base64');
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  assert.equal(view.getUint32(44), 1, 'durability at offset 44 must be 1 (persistent)');
});

// ── crc16xmodem ───────────────────────────────────────────────────────────────

test('crc16xmodem: known vector — empty input gives 0', async () => {
  const { crc16xmodem } = await loadStrkey();
  assert.equal(crc16xmodem([]), 0);
});

test('crc16xmodem: known vector — [0x00] gives 0x0000', async () => {
  // XModem CRC of a single 0x00 byte is 0
  const { crc16xmodem } = await loadStrkey();
  assert.equal(crc16xmodem([0x00]), 0x0000);
});

test('crc16xmodem: round-trips through strKeyToBytes checksum', async () => {
  const SDK = await import('@stellar/stellar-sdk');
  const { crc16xmodem, strKeyToBytes } = await loadStrkey();
  const bytes = Buffer.alloc(32, 0xfa);
  const contractId = SDK.StrKey.encodeContract(bytes);
  // A correctly-encoded strkey must pass the CRC check
  const result = strKeyToBytes(contractId);
  assert.ok(result !== null, 'valid strkey should decode without CRC error');
  // Verify by recomputing externally
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, value = 0;
  const decoded = [];
  for (const ch of contractId) {
    const idx = ALPHABET.indexOf(ch);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) { decoded.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  const stored = decoded[33] | (decoded[34] << 8);
  const computed = crc16xmodem(decoded.slice(0, 33));
  assert.equal(stored, computed, 'stored CRC should match recomputed CRC');
});
