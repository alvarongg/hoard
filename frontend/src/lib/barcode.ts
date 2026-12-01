/** Client-side mirror of backend/core/barcode.py (canonical EAN-13). */

const MIN_LENGTH = 6;
const MAX_LENGTH = 32;
const UPC_A_LENGTH = 12;
const ISBN10_LENGTH = 10;
const ISBN_PREFIX = "978";

function ean13CheckDigit(first12: string): string {
  let total = 0;
  for (let i = 0; i < first12.length; i += 1) {
    total += Number(first12[i]) * (i % 2 === 1 ? 3 : 1);
  }
  return String((10 - (total % 10)) % 10);
}

function isIsbn10(code: string): boolean {
  if (!/^\d{9}[\dXx]$/.test(code)) return false;
  let total = 0;
  for (let i = 0; i < ISBN10_LENGTH; i += 1) {
    const ch = code[i];
    total += (ch === "X" || ch === "x" ? 10 : Number(ch)) * (ISBN10_LENGTH - i);
  }
  return total % 11 === 0;
}

/** Canonical barcode or `null` when the text is not a usable code. */
export function normalizeBarcode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[^0-9Xx]/g, "");
  if (cleaned.length < MIN_LENGTH || cleaned.length > MAX_LENGTH) return null;
  if (cleaned.length === ISBN10_LENGTH && isIsbn10(cleaned)) {
    const body = ISBN_PREFIX + cleaned.slice(0, 9);
    return body + ean13CheckDigit(body);
  }
  if (!/^\d+$/.test(cleaned)) return null;
  return cleaned.length === UPC_A_LENGTH ? `0${cleaned}` : cleaned;
}
