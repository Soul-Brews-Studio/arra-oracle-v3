/** The resolver degrades a plugin whose dependency is out of range, off, or missing; core built-ins count as present (#3162). */
import { describe, expect, test } from 'bun:test';
import { builtinLookup } from '@/plugins/dependency-external.ts';
import { sortPluginsByDependencies } from '@/plugins/dependency-resolver.ts';
import { loaded } from './_dependency-fixture.ts';

const resolve = (plugins: ReturnType<typeof loaded>[], external = builtinLookup()) => {
  const warnings: string[] = [];
  const sorted = sortPluginsByDependencies(plugins, { warn: (m) => warnings.push(m), external });
  return { sorted, warnings, refused: Object.fromEntries(sorted.map((p) => [p.manifest.name, p.refused])) };
};

describe('ranges against a loaded dependency', () => {
  test('in range: loads, and the dependency is ordered first', () => {
    const { sorted, refused } = resolve([loaded('app', ['lib'], { ranges: { lib: '>=26.12.8' } }), loaded('lib', [], { version: '26.12.8-alpha.1437' })]);
    expect(sorted.map((p) => p.manifest.name)).toEqual(['lib', 'app']);
    expect(refused).toEqual({ lib: undefined, app: undefined });
  });

  test('out of range: degraded with what it needs and what it found; the dependency itself still runs', () => {
    const { refused } = resolve([loaded('app', ['lib'], { ranges: { lib: '>=26.12.9' } }), loaded('lib', [], { version: '26.12.8-alpha.1437' })]);
    expect(refused.app).toBe('needs lib >=26.12.9, but lib is 26.12.8-alpha.1437');
    expect(refused.lib).toBeUndefined();
  });

  test('the version ordering is by the day, then the alpha number', () => {
    const range = (r: string, version: string) => resolve([loaded('app', ['lib'], { ranges: { lib: r } }), loaded('lib', [], { version })]).refused.app;
    expect(range('>=26.12.8-alpha.1437', '26.12.8-alpha.1436')).toContain('needs lib >=26.12.8-alpha.1437');
    expect(range('>=26.12.8-alpha.1437', '26.12.8-alpha.1437')).toBeUndefined();
    expect(range('>=26.12.8-alpha.1437', '26.12.9-alpha.100')).toBeUndefined();
  });
});

describe('core built-ins', () => {
  test('a plugin depending on viz-data (the views plugin) loads clean', () => {
    const { refused, warnings } = resolve([loaded('views', ['viz-data'])]);
    expect(refused).toEqual({ views: undefined });
    expect(warnings).toEqual([]);
  });

  test('a built-in is at the core version, so a range is checked against package.json', async () => {
    const core = (await import('@/plugins/core-version.ts')).CORE_VERSION;
    expect(resolve([loaded('a', ['knowledge'], { ranges: { knowledge: '>=26.1.1' } })]).refused.a).toBeUndefined();
    expect(resolve([loaded('b', ['knowledge'], { ranges: { knowledge: '>=99.1.1' } })]).refused.b).toBe(`needs knowledge >=99.1.1, but knowledge is ${core}`);
  });

  test('a built-in the catalog says is off: degraded with its reason', () => {
    const external = (name: string) => (name === 'pulse' ? { version: '26.12.8', enabled: false, why: 'turned off' } : undefined);
    expect(resolve([loaded('app', ['pulse'])], external).refused.app).toBe('dependency "pulse" is off (turned off)');
  });
});

describe('off and missing', () => {
  test('an installed plugin that is switched off', () => {
    const external = (name: string) => (name === 'lib' ? { version: '1.0.0', enabled: false, why: 'off in its plugin.json' } : undefined);
    expect(resolve([loaded('app', ['lib'])], external).refused.app).toBe('dependency "lib" is off (off in its plugin.json)');
  });

  test('a name nothing knows: missing, with every problem listed', () => {
    const { refused } = resolve([loaded('app', ['ghost', 'knowledge', 'spook'])]);
    expect(refused.app).toContain('missing dependency "ghost"');
    expect(refused.app).toContain('missing dependency "spook"');
  });

  test('a dependency range on something missing or off is not also reported as out of range', () => {
    const { refused } = resolve([loaded('app', ['ghost'], { ranges: { ghost: '>=1.0.0' } })]);
    expect(refused.app).not.toContain('needs ghost');
  });
});
