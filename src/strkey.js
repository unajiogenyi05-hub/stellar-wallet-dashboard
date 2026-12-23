/**
 * src/strkey.js — Stellar Strkey and XDR ledger-key helpers.
 *
 * Pure functions; no DOM, no network, no SDK dependency.
 * Used by app.js (contract inspector) and by tests/soroban.test.js.
 */

'use strict';

/**
 * CRC16-XModem checksum used by Stellar strkeys (poly=0x1021, init=0).
 * @param {number[]} bytes
 * @returns {number} 16-bit CRC
 */
export function crc16xmodem(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= (byte << 8);
    for (let i = 0; i < 8; i++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

/**
 * Decode a Stellar Strkey (C... contract address) to 32 raw bytes.
 * Validates version byte (0x10), length, and CRC16-XModem checksum.
 * Returns null if the input is invalid.
 * @param {string} strkey
 * @returns {Uint8Array|null}
 */
export function strKeyToBytes(strkey) {
  if (!strkey || strkey.length !== 56 || strkey[0] !== 'C') return null;
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const str = strkey.toUpperCase();
  let bits = 0, value = 0;
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    const idx = ALPHABET.indexOf(str[i]);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  // 1 version byte (0x10) + 32 data bytes + 2 CRC bytes = 35 bytes total
  if (bytes.length !== 35) return null;
  if (bytes[0] !== 0x10) return null;
  const storedCrc = bytes[33] | (bytes[34] << 8);
  const computedCrc = crc16xmodem(bytes.slice(0, 33));
  if (storedCrc !== computedCrc) return null;
  return new Uint8Array(bytes.slice(1, 33));
}

/**
 * Build the XDR base64 for a LedgerKey.contractData(contractInstance) key.
 *
 * Layout (big-endian, 48 bytes):
 *   [0-3]   LedgerKey discriminant: CONTRACT_DATA = 6
 *   [4-7]   ScAddress discriminant: CONTRACT = 1
 *   [8-39]  32-byte contract hash
 *   [40-43] ScVal discriminant: SCV_LEDGER_KEY_CONTRACT_INSTANCE = 20
 *   [44-47] ContractDataDurability: PERSISTENT = 1
 *
 * This matches the output of `@stellar/stellar-sdk` v17
 * `xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ ... }))`.
 *
 * @param {Uint8Array} contractHash — 32-byte contract hash
 * @returns {string} base64-encoded XDR
 */
export function buildContractInstanceKey(contractHash) {
  const buf = new Uint8Array(48);
  const view = new DataView(buf.buffer);
  view.setUint32(0, 6);   // CONTRACT_DATA
  view.setUint32(4, 1);   // ScAddress::Contract
  buf.set(contractHash, 8);
  view.setUint32(40, 20); // SCV_LEDGER_KEY_CONTRACT_INSTANCE
  view.setUint32(44, 1);  // PERSISTENT
  // btoa works in browsers; Buffer.from works in Node; handle both.
  if (typeof btoa === 'function') {
    return btoa(String.fromCharCode(...buf));
  }
  // Node.js path (tests)
  // eslint-disable-next-line no-undef
  return Buffer.from(buf).toString('base64');
}
