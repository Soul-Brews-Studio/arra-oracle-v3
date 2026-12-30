/** #3164: what an install brings along, read from the index rows and the catalog (the Available row's note). */
import { expect, test } from 'bun:test';
import { installPlan } from '../dependencies';

const have = (...names: string[]) => new Map(names.map((name) => [name, { enabled: true }]));
const item = (name: string, ...depends: string[]) => ({ name, depends });

test('a dependency that is not here and that an index lists is added; one that is here is not, on or off', () => {
  const listed = [item('atlas', 'viz-data', 'sessions', 'geo'), item('geo')];
  const catalog = new Map([['viz-data', { enabled: true }], ['sessions', { enabled: false }]]);
  expect(installPlan(listed[0], listed, catalog)).toEqual({ adds: ['geo'], unlisted: [] });
});

test('what a dependency needs comes too, before it: the order the server installs in', () => {
  const listed = [item('atlas', 'geo', 'charts'), item('geo', 'tiles'), item('tiles', 'proj'), item('proj'), item('charts', 'tiles')];
  expect(installPlan(listed[0], listed, have()).adds).toEqual(['proj', 'tiles', 'geo', 'charts']);
});

test('a dependency that is not here and that no index lists is unlisted, however deep: the server refuses that install', () => {
  const listed = [item('atlas', 'nowhere', 'geo'), item('geo', 'lost')];
  expect(installPlan(listed[0], listed, have()).unlisted).toEqual(['nowhere', 'lost']);
  expect(installPlan(listed[0], listed, have('nowhere', 'lost')).unlisted).toEqual([]);
});

test('a loop in the index ends, and the plugin itself is never one of its own additions', () => {
  const listed = [item('a', 'b'), item('b', 'c'), item('c', 'a')];
  expect(installPlan(listed[0], listed, have())).toEqual({ adds: ['c', 'b'], unlisted: [] });
});

test('nothing is claimed while the catalog is not known', () => {
  const listed = [item('atlas', 'geo', 'nowhere'), item('geo')];
  expect(installPlan(listed[0], listed, null)).toEqual({ adds: [], unlisted: [] });
});
