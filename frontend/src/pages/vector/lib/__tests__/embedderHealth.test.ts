import { describe, expect, test } from 'bun:test';
import { embedderHealthPill, embedderHealthSummary, type EmbedderHealthRow } from '../embedders';

const row = (over: Partial<EmbedderHealthRow>): EmbedderHealthRow => ({ name: 'gpu', enabled: true, status: 'up', ...over });

describe('embedders in the health answer', () => {
  test('the summary counts up among the enabled services only', () => {
    expect(embedderHealthSummary()).toBe('No embedding services registered');
    expect(embedderHealthSummary([row({}), row({ name: 'b', status: 'down' }), row({ name: 'c', status: 'unknown' }), row({ name: 'd', enabled: false })]))
      .toBe('1/3 enabled services up');
    expect(embedderHealthSummary([row({ enabled: false })])).toBe('1 registered, all disabled');
  });

  test('a pill is green for up, red for down, quiet for unknown and disabled', () => {
    expect(embedderHealthPill(row({}))).toEqual({ tone: 'ok', text: 'gpu: up' });
    expect(embedderHealthPill(row({ status: 'down' }))).toEqual({ tone: 'err', text: 'gpu: down' });
    expect(embedderHealthPill(row({ status: 'unknown' }))).toEqual({ tone: 'muted', text: 'gpu: unknown' });
    expect(embedderHealthPill(row({ enabled: false, status: 'unknown' }))).toEqual({ tone: 'muted', text: 'gpu: disabled' });
  });

  test("a plugin's own embed:<plugin> name is not repeated, another name gets the plugin", () => {
    expect(embedderHealthPill(row({ name: 'embed:ane', plugin: 'ane' })).text).toBe('embed:ane: up');
    expect(embedderHealthPill(row({ name: 'fast', plugin: 'ane' })).text).toBe('fast (plugin ane): up');
  });
});
