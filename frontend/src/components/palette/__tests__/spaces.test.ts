// ⌘K picks a space by typing: a name finds it, "space" / "tenant" lists all, the current one is marked; none while empty.
import { expect, test } from 'bun:test';
import { spaceRows, SPACE_PREFIX } from '../spaces';

const t = (k: string, v?: Record<string, string>) => ({ 'space.label': 'Space', 'space.notes': `${v?.n} notes`, 'space.notes_one': `${v?.n} note` } as Record<string, string>)[k] ?? k;
const options = [
  { id: 'all', label: 'Everything', docs: 2835, role: null },
  { id: 'self', label: 'This machine', docs: 659, role: 'self' as const },
  { id: 'tenant:acme', label: 'Acme Works', docs: 271, role: 'oracle' as const },
  { id: 'tenant:cedar', label: 'cedar', docs: 1, role: 'oracle' as const },
];

test('typing a name finds that space; Enter path switches to it', () => {
  const rows = spaceRows('acme', options, 'all', t);
  expect(rows).toEqual([{ section: 'Space', label: 'Acme Works · 271 notes', path: `${SPACE_PREFIX}tenant:acme` }]);
});

test('"space" or "tenant" lists every space, the current one ticked; singular note count', () => {
  const rows = spaceRows('tenant', options, 'tenant:cedar', t);
  expect(rows.length).toBe(4);
  expect(rows.find((r) => r.path.endsWith('cedar'))?.label).toBe('✓ cedar · 1 note');
  expect(spaceRows('spa', options, 'all', t).length).toBe(4);
});

test('nothing typed, or a single space: no rows', () => {
  expect(spaceRows('', options, 'all', t)).toEqual([]);
  expect(spaceRows('acme', options.slice(0, 1), 'all', t)).toEqual([]);
});

test('the palette switches space on such a row', async () => {
  const src = await Bun.file(new URL('../../CommandPalette.tsx', import.meta.url)).text();
  expect(src).toContain('if (path.startsWith(SPACE_PREFIX))');
  expect(src).toContain('pickSpace(path.slice(SPACE_PREFIX.length)');
});
