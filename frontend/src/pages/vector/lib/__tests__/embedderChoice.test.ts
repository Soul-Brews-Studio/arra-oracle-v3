import { describe, expect, test } from 'bun:test';
import { BUILT_IN_LABEL, choiceChanged, choiceDone, choiceLabel, choiceOptions, embedderChoiceResult } from '../embedderChoice';

const rows = [
  { name: 'zeta', endpoint: 'http://h:2', enabled: true },
  { name: 'embed:ane', endpoint: 'http://h:1', plugin: 'ane', enabled: true },
  { name: 'old', endpoint: 'http://h:3', enabled: false },
];

describe('embedding service picker options', () => {
  test('the built-in backend is first (value empty), then every service by name; plugin and disabled are said', () => {
    expect(choiceOptions(rows)).toEqual([
      { value: '', label: BUILT_IN_LABEL },
      { value: 'embed:ane', label: 'embed:ane · plugin ane' },
      { value: 'old', label: 'old (disabled)' },
      { value: 'zeta', label: 'zeta' },
    ]);
  });

  test('a service the collection still names but that is gone from the registry stays in the list, marked', () => {
    const options = choiceOptions(rows, 'ghost');
    expect(options.at(-1)).toEqual({ value: 'ghost', label: 'ghost (not registered)' });
    expect(choiceOptions(rows, 'zeta')).toHaveLength(4);
  });

  test('no services registered still offers the built-in backend', () => {
    expect(choiceOptions([])).toEqual([{ value: '', label: BUILT_IN_LABEL }]);
  });
});

describe('embedding service picker state', () => {
  test('changed compares the choice the collection has (undefined = built-in) with the draft', () => {
    expect(choiceChanged(undefined, '')).toBe(false);
    expect(choiceChanged('gpu', 'gpu')).toBe(false);
    expect(choiceChanged(undefined, 'gpu')).toBe(true);
    expect(choiceChanged('gpu', '')).toBe(true);
  });

  test('labels and the done message name the service, or the built-in backend when cleared', () => {
    expect(choiceLabel()).toBe(BUILT_IN_LABEL);
    expect(choiceLabel('gpu')).toBe('gpu');
    expect(choiceDone('bge-m3', 'gpu')).toBe('bge-m3 now embeds through gpu.');
    expect(choiceDone('bge-m3', '')).toBe('bge-m3 uses the built-in backend.');
  });
});

describe('what the server answered', () => {
  test('success is ok', () => {
    expect(embedderChoiceResult({ success: true, reloaded: true, collection: 'x' })).toEqual({ ok: true });
  });

  test('a refusal keeps the server text exactly, whatever else the body carries', () => {
    const text = 'embedder service "gpu" reports 1024 dimensions for model "bge-m3", but collection "wrong" records 768. Nothing was written.';
    expect(embedderChoiceResult({ error: text })).toEqual({ ok: false, message: text });
    expect(embedderChoiceResult({ success: true, error: text })).toEqual({ ok: false, message: text });
  });

  test('a body with a message (validation) is shown; anything else is an honest unknown, never ok', () => {
    expect(embedderChoiceResult({ message: 'Expected string' })).toEqual({ ok: false, message: 'Expected string' });
    expect(embedderChoiceResult({})).toEqual({ ok: false, message: 'The server did not confirm the change.' });
    expect(embedderChoiceResult(null)).toEqual({ ok: false, message: 'The server did not confirm the change.' });
  });
});
