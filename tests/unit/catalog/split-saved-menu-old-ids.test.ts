/** A Menu editor layout saved before the split (`knowledge:/memory`...) keeps its places, labels and hidden marks (#3353). */
import { expect, test } from 'bun:test';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { buildNav, type Layout } from '@/catalog/nav-build.ts';
import { resolveCatalog } from '@/catalog/resolve.ts';

test('old ids map to the new plugins, in place, with the saved label and hidden mark', () => {
  const layout: Layout = {
    sections: [{ key: 'mine', label: 'Mine', tabs: [{ id: 'knowledge:/traces', label: 'My traces' }, { id: 'knowledge:/memory' }, { id: 'knowledge:/feed' }] }],
    hidden: ['knowledge:/feed'],
  };
  const { rows } = buildNav(resolveCatalog({ builtin: BUILTIN_PLUGINS }), layout);
  const mine = rows.find((s) => s.key === 'mine')!;
  expect(mine.rows.map((r) => r.id)).toEqual(['traces:/traces', 'tiers:/memory', 'knowledge-feed:/feed']);
  expect(mine.rows[0]).toMatchObject({ label: 'My traces', marks: ['edited'] });
  expect(mine.rows[2]).toMatchObject({ hidden: true });
  expect(rows.flatMap((s) => s.rows).filter((r) => r.marks.includes('new')).map((r) => r.id).filter((id) => /memory|traces|feed/.test(id))).toEqual([]);
});
