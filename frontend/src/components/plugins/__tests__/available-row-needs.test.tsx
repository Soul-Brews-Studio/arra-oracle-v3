/** #3164: an Available row lists what the plugin depends on and says what installing it brings along. */
import { expect, test } from 'bun:test';
import { available, part, render, text } from '../../../plugins/__tests__/deps-kit';
import { AvailableRow } from '../AvailableRow';

const noop = () => {};
// viz-data is here and on, sessions is here but off; geo and tiles are only in the index.
const catalog = new Map([['viz-data', { enabled: true }], ['sessions', { enabled: false }]]);
const listed = [
  available('atlas', { depends: ['viz-data', 'sessions', 'geo'], dependRanges: { geo: '>=26.12.8' } }),
  available('geo', { depends: ['tiles'] }),
  available('tiles'),
  available('solo'),
  available('stuck', { depends: ['geo', 'nowhere'] }),
];
const row = (name: string, known: typeof catalog | null = catalog) =>
  render(<ul><AvailableRow plugin={listed.find((item) => item.name === name)!} listed={listed} catalog={known} busy={false} admin onInstall={noop} /></ul>);

test('the row lists each dependency with its range and where it stands', () => {
  const needs = part(row('atlas'), 'p', 'data-needs');
  expect(text(needs)).toBe('Needs viz-data present sessions off geo >=26.12.8 not installed');
  // one badge per dependency; the one the install brings is no fault: quiet, not the red of a missing one
  expect([...needs.matchAll(/data-tone="(\w+)"/g)].map((m) => m[1])).toEqual(['ok', 'warn', 'quiet']);
});

test('the row says which plugins the install adds: what is not here yet, and what those need, dependencies first', () => {
  expect(text(part(row('atlas'), 'p', 'data-adds'))).toBe('Installing atlas also installs tiles, geo.');
  expect(text(part(row('geo'), 'p', 'data-adds'))).toBe('Installing geo also installs tiles.');
});

test('a dependency that is not here and that no index lists is missing, and the row says the install will be refused', () => {
  const html = row('stuck');
  expect(text(part(html, 'p', 'data-needs'))).toBe('Needs geo not installed nowhere missing');
  expect([...html.matchAll(/data-tone="(\w+)"/g)].map((m) => m[1])).toEqual(['quiet', 'bad']);
  expect(text(part(html, 'p', 'data-unlisted'))).toBe('Not installed and in no plugin index: nowhere. The server will refuse to install stuck.');
  expect(html).not.toContain('data-adds');   // nothing is promised for an install that will not happen
});

test('a plugin that depends on nothing has neither line', () => {
  const html = row('solo');
  expect(text(html)).toContain('the solo plugin');
  expect(html).not.toContain('data-needs');
  expect(html).not.toContain('data-adds');
  expect(html).not.toContain('data-unlisted');
  expect(text(html)).not.toContain('Needs');
});

test('until the catalog is known the row names the dependencies and claims nothing about them', () => {
  const html = row('atlas', null);
  expect(text(part(html, 'p', 'data-needs'))).toBe('Needs viz-data sessions geo >=26.12.8');
  expect(html).not.toContain('data-tone');
  expect(html).not.toContain('data-adds');
  expect(row('stuck', null)).not.toContain('data-unlisted');
});
