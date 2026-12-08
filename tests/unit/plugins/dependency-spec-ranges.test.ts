/** Version ranges over CalVer `yy.m.d-alpha.HMM` (src/plugins/dependency-spec.ts, #3162). */
import { describe, expect, test } from 'bun:test';
import { rangeProblem, satisfies } from '@/plugins/dependency-spec.ts';

const A1436 = '26.12.8-alpha.1436';
const A1437 = '26.12.8-alpha.1437';
const NEXT_DAY = '26.12.9-alpha.100';

describe('ordering of CalVer versions', () => {
  test('alpha.1436 < alpha.1437 < the next day alpha.100', () => {
    expect(Bun.semver.order(A1436, A1437)).toBe(-1);
    expect(Bun.semver.order(A1437, NEXT_DAY)).toBe(-1);
    // a bound with a prerelease tag compares the whole version
    expect(satisfies(A1436, `>=${A1437}`)).toBe(false);
    expect(satisfies(A1437, `>=${A1437}`)).toBe(true);
    expect(satisfies(NEXT_DAY, `>=${A1437}`)).toBe(true);
    expect(satisfies(A1436, `<${A1437}`)).toBe(true);
    expect(satisfies(A1437, `<${A1437}`)).toBe(false);
    expect(satisfies(A1437, A1437)).toBe(true);
    expect(satisfies(A1436, A1437)).toBe(false);
  });

  test('a bound without a tag reads the day: >=26.12.8 holds for every alpha of that day and after', () => {
    expect(satisfies(A1436, '>=26.12.8')).toBe(true);
    expect(satisfies(NEXT_DAY, '>=26.12.8')).toBe(true);
    expect(satisfies('26.12.7-alpha.2359', '>=26.12.8')).toBe(false);
    expect(satisfies(NEXT_DAY, '<26.12.9')).toBe(false);
    expect(satisfies(A1437, '<26.12.9')).toBe(true);
    expect(satisfies(A1437, '>26.12.8')).toBe(false);
    expect(satisfies(NEXT_DAY, '>26.12.8')).toBe(true);
    expect(satisfies(A1437, '=26.12.8')).toBe(true);
    expect(satisfies(NEXT_DAY, '=26.12.8')).toBe(false);
  });
});

describe('range forms', () => {
  test('caret, tilde, x-ranges, wildcards, and, or', () => {
    expect(satisfies(NEXT_DAY, '^26.12.0')).toBe(true);
    expect(satisfies('27.1.1-alpha.5', '^26.12.0')).toBe(false);
    expect(satisfies('26.13.1', '~26.12.0')).toBe(false);
    expect(satisfies(NEXT_DAY, '~26.12.0')).toBe(true);
    expect(satisfies(NEXT_DAY, '26.12.x')).toBe(true);
    expect(satisfies('26.11.30', '26.12.x')).toBe(false);
    expect(satisfies('27.1.1-alpha.5', '*')).toBe(true);
    expect(satisfies(NEXT_DAY, '>=26.12.8 <26.12.9')).toBe(false);
    expect(satisfies(A1437, '>=26.12.8 <26.12.9')).toBe(true);
    expect(satisfies('25.1.1', '<26 || >=27')).toBe(true);
    expect(satisfies(A1437, '<26 || >=27')).toBe(false);
    expect(satisfies(A1437, '>= 26.12.8')).toBe(true); // an operator may be spaced from its version
    expect(satisfies(A1437, '>26.12')).toBe(false);
    expect(satisfies('26.13.0', '>26.12')).toBe(true);
  });

  test('a range that cannot be read satisfies nothing and is named as a problem', () => {
    for (const bad of ['garbage', '', '>=', '>=26.12.x.1', '26.x.3', '1.2 - 2.0', '>=26.12.8 ||']) {
      expect(rangeProblem(bad)).toContain('is not a version range');
      expect(satisfies(A1437, bad)).toBe(false);
    }
    expect(rangeProblem(42)).toBe('a range must be text');
    expect(rangeProblem('>=26.12.8')).toBeUndefined();
    expect(satisfies('not-a-version', '*')).toBe(false);
  });
});
