// hasControlCharacter: C0, DEL, U+0085, U+2028 and U+2029 count wherever they are in the value. Spaces and other text do not.
import { expect, test } from 'bun:test';
import { hasControlCharacter } from '@/util/plain-text.ts';

const CONTROLS = ['\u0000', '\t', '\n', '\r', '\u001f', '\u007f', '\u0085', '\u2028', '\u2029'];

test.each(CONTROLS)('control character case %# counts at the start, inside and at the end', (c) => {
  for (const value of [`${c}a/b`, `a/${c}b`, `a/b${c}`, c]) expect(hasControlCharacter(value)).toBe(true);
});

test('plain text has none', () => {
  for (const value of ['', 'owner/repo', ' Arra Oracle ', 'owner/โปรเจกต์', 'ψ/memory/learnings/a.md', 'a\u00a0b']) expect(hasControlCharacter(value)).toBe(false);
});
