/**
 * The three Memory pages open behind their own plugin's gate, not the required `knowledge` (#3353). pages.tsx imports
 * Pulse, which reads `window` at load, so the table is read as text here.
 */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = readFileSync(join(import.meta.dir, '..', 'pages.tsx'), 'utf8');
const pluginOf = (path: string) => source.match(new RegExp(`plugin: '([a-z-]+)', path: '${path}',`))?.[1];

test('memory, traces and feed each name their own plugin', () => {
  expect(pluginOf('memory')).toBe('tiers');
  expect(pluginOf('traces')).toBe('traces');
  expect(pluginOf('traces/:id')).toBe('traces');
  expect(pluginOf('feed')).toBe('knowledge-feed');
});

test('App.tsx no longer routes them ungated', () => {
  const app = readFileSync(join(import.meta.dir, '..', '..', 'App.tsx'), 'utf8');
  for (const path of ['memory', 'traces', 'traces/:id', 'feed']) expect(app).not.toContain(`path="${path}"`);
});
