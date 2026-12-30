/**
 * Marks taken from a text itself, wherever it is cut: of every 16 neighbouring runs of 24 characters the one with the smallest
 * hash (winnowing). Two texts with 39 characters in a row in common have a mark in common, also when one is a chunk, has a
 * heading in front, or is Thai (no spaces to cut at). A mark only says "compare these two"; the words decide.
 */
const WIDTH = 24, WINDOW = 16, BASE = 0x0100_0193; // whole 32-bit numbers: the rest of a division for every letter was most of the time a look at all rows takes
const FALL = Array.from({ length: WIDTH - 1 }).reduce<number>((n) => Math.imul(n, BASE), 1);

/** `text` without spacing (`squeezed`). Shorter than 24 characters: none. */
export function anchorsOf(text: string): Set<number> {
  const out = new Set<number>(), hashes: number[] = [];
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (i >= WIDTH) hash = (hash - Math.imul(text.charCodeAt(i - WIDTH), FALL)) | 0;
    hash = (Math.imul(hash, BASE) + text.charCodeAt(i)) | 0;
    if (i >= WIDTH - 1) hashes.push(hash);
  }
  let at = -1; // of the smallest hash in the present window
  for (let end = Math.min(WINDOW, hashes.length) - 1; end >= 0 && end < hashes.length; end += 1) {
    const start = Math.max(0, end - WINDOW + 1);
    if (at < start) { at = start; for (let i = start + 1; i <= end; i += 1) if (hashes[i]! <= hashes[at]!) at = i; }
    else if (hashes[end]! <= hashes[at]!) at = end;
    out.add(hashes[at]!);
  }
  return out;
}
