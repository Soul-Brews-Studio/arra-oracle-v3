/** A dependent of a degraded plugin is degraded too; cycles refuse every plugin in the loop (#3162). */
import { describe, expect, test } from 'bun:test';
import { builtinLookup } from '@/plugins/dependency-external.ts';
import { sortPluginsByDependencies } from '@/plugins/dependency-resolver.ts';
import { loaded } from './_dependency-fixture.ts';

const refusedOf = (plugins: ReturnType<typeof loaded>[]) => {
  const sorted = sortPluginsByDependencies(plugins, { external: builtinLookup() });
  return Object.fromEntries(sorted.map((p) => [p.manifest.name, p.refused]));
};

describe('degraded propagates to dependents', () => {
  test('missing -> its dependents, as deep as the chain goes', () => {
    const refused = refusedOf([loaded('c', ['b']), loaded('b', ['a']), loaded('a', ['ghost']), loaded('free')]);
    expect(refused.a).toContain('missing dependency "ghost"');
    expect(refused.b).toBe(`dependency "a" is degraded: ${refused.a}`);
    expect(refused.c).toBe(`dependency "b" is degraded: ${refused.b}`);
    expect(refused.free).toBeUndefined();
  });

  test('a plugin already refused (an sdk it does not satisfy) degrades what depends on it, keeping its own reason', () => {
    const refused = refusedOf([loaded('user', ['lib']), loaded('lib', [], { refused: 'plugin "lib" needs sdk ^9' })]);
    expect(refused.lib).toBe('plugin "lib" needs sdk ^9');
    expect(refused.user).toBe('dependency "lib" is degraded: plugin "lib" needs sdk ^9');
  });

  test('a diamond: one bad leaf degrades both sides and the top, the healthy sibling stays', () => {
    const refused = refusedOf([loaded('top', ['left', 'right']), loaded('left', ['leaf']), loaded('right', ['ok']), loaded('leaf', ['ghost']), loaded('ok')]);
    expect(refused.top).toContain('dependency "left" is degraded');
    expect(refused.top).not.toContain('"right"');
    expect(refused.right).toBeUndefined();
  });
});

describe('cycles', () => {
  test('both plugins of a two-step loop are refused with the loop named', () => {
    const refused = refusedOf([loaded('a', ['b']), loaded('b', ['a'])]);
    expect(refused.a).toBe('dependency cycle: a -> b -> a');
    expect(refused.b).toBe('dependency cycle: b -> a -> b');
  });

  test('a longer loop refuses all three; a plugin outside it that needs one is degraded; one it needs is not', () => {
    const refused = refusedOf([loaded('a', ['b']), loaded('b', ['c']), loaded('c', ['a']), loaded('d', ['a']), loaded('e')]);
    expect([refused.a, refused.b, refused.c].every((r) => r?.startsWith('dependency cycle:'))).toBe(true);
    expect(refused.d).toContain('dependency "a" is degraded: dependency cycle');
    expect(refused.e).toBeUndefined();
  });

  test('a plugin that depends on itself is a cycle of one', () => {
    expect(refusedOf([loaded('self', ['self'])]).self).toBe('dependency cycle: self -> self');
  });
});
