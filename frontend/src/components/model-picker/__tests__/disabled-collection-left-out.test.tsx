// #3179: a collection that is switched off answers 400 to a search, so the picker never offers it.
import { expect, test } from 'bun:test';
import { drawPicker, drawnOptions, SERVER } from './kit';

test('a disabled collection is not in the list, whatever its row count', () => {
  const withRows = { ...SERVER, doc_counts: { ...SERVER.doc_counts, nomic: 5000 } };
  const markup = drawPicker(withRows);
  expect(drawnOptions(markup).map((o) => o.value)).toEqual(['gemma-ane', 'bge-m3', 'multi']);
  expect(markup).not.toContain('nomic');
});

test('switching it back on offers it again', () => {
  const on = structuredClone(SERVER);
  Object.assign(on.config.collections.nomic, { enabled: true });
  Object.assign(on.health.nomic, { ok: true, status: 'ok' });
  on.doc_counts.nomic = 41;
  // after the primary, the palette's order: by collection name (oracle_knowledge before oracle_knowledge_bge_m3)
  expect(drawnOptions(drawPicker(on)).map((o) => o.label)).toEqual(['gemma-ane · 95,163', 'nomic · 41', 'bge-m3 · 703', 'multi (all models)']);
});

test('nothing enabled: there is nothing to pick and nothing to fuse, so no multi either', () => {
  const off = structuredClone(SERVER);
  for (const key of ['bge-m3', 'gemma-ane'] as const) Object.assign(off.config.collections[key], { enabled: false });
  const markup = drawPicker(off);
  expect(drawnOptions(markup).map((o) => o.value)).toEqual(['']);
  expect(markup).toContain('disabled=""');
  expect(markup).not.toContain('multi');
});
