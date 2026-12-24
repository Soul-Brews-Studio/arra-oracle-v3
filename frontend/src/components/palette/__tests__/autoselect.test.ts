// ⌘K: typing chooses the first matching row so Enter goes there; nothing typed or nothing matching chooses none.
import { expect, test } from 'bun:test';
import { autoPick } from '../autoselect';

test('typed and rows match: the first row', () => {
  expect(autoPick('feed', 3)).toBe(0);
});

test('nothing typed, blank, or no match: none (Enter searches the notes)', () => {
  expect(autoPick('', 8)).toBe(-1);
  expect(autoPick('   ', 8)).toBe(-1);
  expect(autoPick('zzz', 0)).toBe(-1);
});

test('the palette applies it while typing, and Shift+Enter searches', async () => {
  const src = await Bun.file(new URL('../../CommandPalette.tsx', import.meta.url)).text();
  expect(src).toContain('setPageIdx(autoPick(query, pages.length))');
  expect(src).toContain('if (e.shiftKey) { doSearch(query, mode, model); return; }');
});
