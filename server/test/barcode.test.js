import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPacketCode, isValidPacketCode, luhnCheckDigit } from '../src/barcode.js';

test('luhn check digit matches a known example', () => {
  // Classic Luhn example: payload 7992739871 -> check digit 3
  assert.equal(luhnCheckDigit('7992739871'), '3');
});

test('buildPacketCode makes NV + 6 digits + check digit', () => {
  // payload 000001 -> Luhn check digit 8
  assert.equal(buildPacketCode(1), 'NV0000018');
  assert.match(buildPacketCode(42), /^NV\d{7}$/);
});

test('every generated code validates', () => {
  for (let n = 1; n <= 2000; n++) {
    assert.equal(isValidPacketCode(buildPacketCode(n)), true, `code ${n}`);
  }
});

test('a single wrong digit is rejected', () => {
  const good = buildPacketCode(123);
  const bad = good.slice(0, 5) + (good[5] === '9' ? '0' : String(Number(good[5]) + 1)) + good.slice(6);
  assert.equal(isValidPacketCode(bad), false);
});

test('malformed values are rejected', () => {
  assert.equal(isValidPacketCode(''), false);
  assert.equal(isValidPacketCode('NV12'), false);
  assert.equal(isValidPacketCode(null), false);
});

test('buildPacketCode rejects sequences that do not fit', () => {
  assert.throws(() => buildPacketCode(1000000));
});
