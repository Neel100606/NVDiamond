// Packet barcode codes.
//
// Format: "NV" + 6-digit sequence number + 1 Luhn check digit
// Example: NV0000017 -> sequence 1 with check digit 7.
//
// The check digit catches most typos when a code is typed by hand.
// The sequence comes from PostgreSQL (packet_code_seq), so codes never repeat.
import bwipjs from 'bwip-js';

const PREFIX = 'NV';
const SEQ_DIGITS = 6;

// Luhn check digit for a string of digits.
export function luhnCheckDigit(digits) {
  let sum = 0;
  let double = true; // the rightmost digit of the payload is doubled
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return String((10 - (sum % 10)) % 10);
}

// Build a packet code from a sequence number (1, 2, 3, ...).
export function buildPacketCode(sequence) {
  const seq = String(sequence).padStart(SEQ_DIGITS, '0');
  if (seq.length !== SEQ_DIGITS) {
    throw new Error(`sequence ${sequence} is too large for ${SEQ_DIGITS} digits`);
  }
  return `${PREFIX}${seq}${luhnCheckDigit(seq)}`;
}

// True when a scanned or typed value is a well-formed packet code.
export function isValidPacketCode(code) {
  if (typeof code !== 'string') return false;
  const re = new RegExp(`^${PREFIX}\\d{${SEQ_DIGITS}}\\d$`);
  if (!re.test(code)) return false;
  const seq = code.slice(PREFIX.length, PREFIX.length + SEQ_DIGITS);
  return luhnCheckDigit(seq) === code.slice(-1);
}

// Code 128 barcode as an SVG string, with the code printed underneath.
export function barcodeSvg(code) {
  return bwipjs.toSVG({
    bcid: 'code128',
    text: code,
    scale: 3,
    height: 12,
    includetext: true,
    textxalign: 'center',
    textsize: 9,
  });
}
