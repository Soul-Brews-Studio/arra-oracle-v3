// Pulse asks for the feed only when the catalog lists an enabled `feed`.
import { expect, test } from 'bun:test';
import { feedInstalled } from '../pulseFeedGate';

test('an enabled feed is installed', () => {
  expect(feedInstalled({ plugins: [{ name: 'feed', enabled: true }] })).toBe(true);
  expect(feedInstalled({ success: true, data: { plugins: [{ name: 'feed', enabled: true }] } })).toBe(true);
});
test('absent or disabled is not installed', () => {
  expect(feedInstalled({ plugins: [{ name: 'map', enabled: true }] })).toBe(false);
  expect(feedInstalled({ plugins: [{ name: 'feed', enabled: false }] })).toBe(false);
});
test('malformed input is false, never a throw', () => {
  for (const bad of [null, undefined, 5, 'x', {}, { plugins: 'no' }, { plugins: [null, 3] }]) expect(feedInstalled(bad)).toBe(false);
});
