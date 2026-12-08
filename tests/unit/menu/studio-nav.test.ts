import { describe, expect, test } from 'bun:test';
import { DEFAULT_NAV, NAV_LIMITS, describeNav, validateNav } from '@/menu/studio-nav.ts';

const tab = (path = '/x', label = 'X') => ({ label, path });
const one = (tabs: unknown[] = [tab()], key = 'one', label = 'One') => [{ key, label, tabs }];
const error = (input: unknown) => {
  const checked = validateNav(input);
  return 'error' in checked ? checked.error : null;
};

describe('validateNav', () => {
  test('the default menu passes and comes back unchanged', () => {
    expect(validateNav(DEFAULT_NAV)).toEqual({ sections: DEFAULT_NAV });
  });

  test('labels are trimmed, and an empty also is dropped', () => {
    expect(validateNav([{ key: 'a', label: '  A  ', tabs: [{ label: ' T ', path: '/t', also: [] }] }]))
      .toEqual({ sections: [{ key: 'a', label: 'A', tabs: [{ label: 'T', path: '/t' }] }] });
  });

  test('sections: non-empty, at most the limit, keys lowercase and unique', () => {
    expect(error([])).toContain('non-empty');
    expect(error('nav')).toContain('non-empty');
    expect(error(Array.from({ length: NAV_LIMITS.sections + 1 }, (_, i) => one([tab()], `s${i}`)[0]))).toContain(`at most ${NAV_LIMITS.sections}`);
    expect(error(one([tab()], 'Search'))).toContain('sections[0].key');
    expect(error([...one(), ...one()])).toContain('"one" is used twice');
    expect(error(one([tab()], 'one', '   '))).toContain('sections[0].label');
    expect(error(one([tab()], 'one', 'x'.repeat(NAV_LIMITS.label + 1)))).toContain('sections[0].label');
  });

  test('tabs: 1 to the limit, each with a label', () => {
    expect(error(one([]))).toContain('sections[0].tabs');
    expect(error(one(Array.from({ length: NAV_LIMITS.tabs + 1 }, () => tab())))).toContain('sections[0].tabs');
    expect(error(one([{ path: '/x' }]))).toContain('sections[0].tabs[0].label');
  });

  test('paths are Studio pages: one leading slash, no host, no spaces', () => {
    for (const path of ['traces', '//evil.example', 'https://example.com', 'javascript:alert(1)', '/a b', '']) {
      expect(error(one([tab(path)]))).toContain('sections[0].tabs[0].path');
    }
    for (const path of ['/', '/traces', '/map?view=planets', '/tools/config']) expect(error(one([tab(path)]))).toBeNull();
  });

  test('also: a short list of Studio paths', () => {
    expect(error(one([{ ...tab(), also: '/doc' }]))).toContain('.also');
    expect(error(one([{ ...tab(), also: ['//x'] }]))).toContain('.also');
    expect(error(one([{ ...tab(), also: Array.from({ length: NAV_LIMITS.also + 1 }, (_, i) => `/p${i}`) }]))).toContain('.also');
  });
});

test('describeNav: one numbered line per section', () => {
  expect(describeNav([{ key: 'a', label: 'A', tabs: [tab('/'), tab('/b', 'B')] }])).toBe('1. A [a]: X / · B /b');
});
