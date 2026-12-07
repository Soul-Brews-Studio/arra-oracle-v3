// Extensions (design phase 2): switched off by name, off when a dependency is off, a throwing hook is
// contained and marked failed, jobs start and stop through the registry, health parts merge one level deep.
import { expect, test } from 'bun:test';
import { defineExtension } from '../../src/extensions/define.ts';
import { createExtensionRegistry, logExtensions, mergeSections } from '../../src/extensions/registry.ts';

const quiet = { warn: () => {} };
const part = (name: string, section: Record<string, unknown>, depends?: string[]) =>
  defineExtension({ name, what: name, depends, hooks: { 'health.collect': () => section } });

test('ORACLE_DISABLE_EXTENSION switches one off, and whatever depends on it, with the reason', () => {
  const r = createExtensionRegistry([part('b', {}, ['a']), part('a', {}), part('c', {})], { ORACLE_DISABLE_EXTENSION: 'a' }, quiet);
  expect(r.states().map((s) => [s.name, s.state, s.why])).toEqual([
    ['a', 'off', 'ORACLE_DISABLE_EXTENSION'], ['b', 'off', 'needs a, which is off'], ['c', 'on', undefined],
  ]);
  expect(r.invoke('health.collect')).toEqual([{}]);
});

test('a throwing hook is skipped and marked failed; the others still answer', () => {
  const bad = defineExtension({ name: 'bad', what: 'x', hooks: { 'health.collect': () => { throw new Error('boom'); } } });
  const r = createExtensionRegistry([bad, part('good', { g: 1 })], {}, quiet);
  expect(r.invoke('health.collect')).toEqual([{ g: 1 }]);
  expect(r.states()[0]).toMatchObject({ name: 'bad', state: 'failed', why: 'boom' });
  expect(r.invoke('health.collect')).toEqual([{ g: 1 }]); // failed stays out
});

test('jobs start at startJobs and stop at stopJobs; an off extension starts nothing', () => {
  const log: string[] = [];
  const withJob = (name: string) => defineExtension({ name, what: name,
    jobs: () => [{ name: `${name}-job`, start: () => log.push(`start ${name}`), stop: () => log.push(`stop ${name}`) }] });
  const r = createExtensionRegistry([withJob('x'), withJob('y')], { ORACLE_DISABLE_EXTENSION: 'y' }, quiet);
  r.startJobs({ sqlite: {} as any });
  r.stopJobs();
  expect(log).toEqual(['start x', 'stop x']);
  expect(r.states()[0].jobs).toEqual(['x-job']);
});

test('health parts merge one level deep, and never overwrite what the core says', () => {
  expect(mergeSections({ status: 'ok', entities: { coverage: 1 } },
    [{ entities: { thaiNer: 2, coverage: 'x' } }, { memory: { w: 3 } }, { status: 'hijacked' }]))
    .toEqual({ status: 'ok', entities: { coverage: 1, thaiNer: 2 }, memory: { w: 3 } });
});

test('startup log names what is on and why the rest is not', () => {
  const lines: string[] = [];
  logExtensions(createExtensionRegistry([part('a', {}), part('b', {})], { ORACLE_DISABLE_EXTENSION: 'b' }, quiet), (l) => lines.push(l));
  expect(lines).toEqual(['Extensions: 1 on (a), 1 not', 'Extension b off: ORACLE_DISABLE_EXTENSION']);
});

test('an extension whose plugin is off is off, with the plugin as the reason; the env switch is read first', () => {
  const pluginOff = (name: string) => (name === 'feed' || name === 'forum' ? `plugin ${name} is off (turned off)` : undefined);
  const r = createExtensionRegistry([part('feed', {}), part('forum', {}), part('uses-feed', {}, ['feed']), part('fine', {})],
    { ORACLE_DISABLE_EXTENSION: 'forum' }, quiet, pluginOff);
  expect(r.states().map((s) => [s.name, s.state, s.why])).toEqual([
    ['feed', 'off', 'plugin feed is off (turned off)'], ['forum', 'off', 'ORACLE_DISABLE_EXTENSION'],
    ['uses-feed', 'off', 'needs feed, which is off'], ['fine', 'on', undefined],
  ]);
});
