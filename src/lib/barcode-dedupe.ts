/**
 * Utilities for normalizing and deduplicating hardware/camera barcode scans
 * so an accidental double scan produces the single code once instead of
 * duplicating it inside product barcode inputs.
 */

export function normalizeBarcodeScan(raw: string): string {
  return raw.replace(/[\r\n]+/g, "").trim();
}

/**
 * Collapses a double-scanned barcode string into a single code:
 * - If `incoming` equals `lastCommitted + lastCommitted` (exact double scan typed
 *   into the same input), return `lastCommitted`.
 * - If `incoming` has length >= 8 and is an exact even repetition `X + X`
 *   (e.g. "62810001234566281000123456"), collapse to `X`.
 */
export function dedupeDoubleBarcode(incoming: string, lastCommitted?: string | null): string {
  const clean = normalizeBarcodeScan(incoming);
  if (!clean) return "";

  const prev = lastCommitted ? normalizeBarcodeScan(lastCommitted) : "";
  if (prev && clean === prev + prev) {
    return prev;
  }

  if (clean.length >= 8 && clean.length % 2 === 0) {
    const half = clean.length / 2;
    const first = clean.slice(0, half);
    const second = clean.slice(half);
    if (first === second) {
      return first;
    }
  }

  return clean;
}
