/** `depends` written as names, as { name: range }, or both (src/plugins/dependency-spec.ts, #3162). */
import { describe, expect, test } from 'bun:test';
import { parseDepends } from '@/plugins/dependency-spec.ts';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';

describe('parseDepends', () => {
  test('names, a map, or a mix', () => {
    expect(parseDepends(undefined)).toEqual({ names: [], ranges: {} });
    expect(parseDepends(['a', 'b'])).toEqual({ names: ['a', 'b'], ranges: {} });
    expect(parseDepends({ a: '>=26.12.8', b: '*' })).toEqual({ names: ['a', 'b'], ranges: { a: '>=26.12.8', b: '*' } });
    expect(parseDepends(['a', { b: '^26.12.0' }, 'a'])).toEqual({ names: ['a', 'b'], ranges: { b: '^26.12.0' } });
    expect(parseDepends([{ a: '>= 1.0.0' }])).toEqual({ names: ['a'], ranges: { a: '>=1.0.0' } });
  });

  test('a bad name, a bad range, two ranges for one name, or the wrong type throws naming the field', () => {
    expect(() => parseDepends(['Bad Name'])).toThrow(/depends names must be plugin names/);
    expect(() => parseDepends([42])).toThrow(/depends names/);
    expect(() => parseDepends({ a: 'garbage' })).toThrow(/depends\.a: "garbage" is not a version range/);
    expect(() => parseDepends([{ a: '>=1' }, { a: '>=2' }])).toThrow(/two different ranges/);
    expect(() => parseDepends('a')).toThrow(/array of names or \{ name: range \}/);
  });
});

describe('plugin.json depends', () => {
  const base = { name: 'x', version: '1.0.0', entry: './index.ts' };

  test('is normalised to names plus dependRanges, and the old string list is unchanged', () => {
    expect(normalizeUnifiedPluginManifest({ ...base, depends: ['a'] })).toMatchObject({ depends: ['a'] });
    expect(normalizeUnifiedPluginManifest({ ...base, depends: ['a'] })).not.toHaveProperty('dependRanges');
    const mixed = normalizeUnifiedPluginManifest({ ...base, depends: ['a', { b: '>=26.12.8' }] });
    expect(mixed.depends).toEqual(['a', 'b']);
    expect(mixed.dependRanges).toEqual({ b: '>=26.12.8' });
    expect(normalizeUnifiedPluginManifest({ ...base }).depends).toEqual([]);
  });

  test('a range that is not one makes the manifest invalid', () => {
    expect(() => normalizeUnifiedPluginManifest({ ...base, depends: { a: 'soon' } })).toThrow(/depends\.a/);
  });
});
