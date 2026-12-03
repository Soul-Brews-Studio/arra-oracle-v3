// Thai search help comes from the thai-nlp extension (design phase 3), through two hooks:
// query.entityKeys (Thai word n-grams for a query) and document.entities (names from the NER cache).
// ORACLE_DISABLE_EXTENSION=thai-nlp takes both away; the core pointers stay.
import { afterEach, expect, test } from 'bun:test';
import { BUILTIN_EXTENSIONS, extraDocumentEntities, setExtensionsForTests } from '../../src/extensions/index.ts';
import { createExtensionRegistry } from '../../src/extensions/registry.ts';
import { queryPointers } from '../../src/search/pointer-index.ts';

const use = (env: Record<string, string>) => setExtensionsForTests(createExtensionRegistry(BUILTIN_EXTENSIONS, env, { warn: () => {} }));
afterEach(() => setExtensionsForTests(null));
const keys = (q: string) => queryPointers(q).map((p) => p.key);

test('on: a Thai query points at the name inside its run', () => {
  use({});
  expect(keys('ฝนตกหนักที่เชียงใหม่ cloudflare')).toContain('เชียงใหม่');
});

test('thai-nlp off: no Thai keys, the core pointers are unchanged', () => {
  use({});
  const on = keys('ฝนตกหนักที่เชียงใหม่ cloudflare');
  use({ ORACLE_DISABLE_EXTENSION: 'thai-nlp' });
  const off = keys('ฝนตกหนักที่เชียงใหม่ cloudflare');
  expect(off).not.toContain('เชียงใหม่');
  expect(off).toContain('cloudflare');
  expect(on.slice(0, off.length)).toEqual(off);
});

test('thai-nlp off: the NER cache is not read for a document', () => {
  let read = 0;
  const sqlite = { prepare: () => { read++; return { get: () => null, all: () => [] }; }, query: () => { read++; return { get: () => null, all: () => [] }; } } as any;
  use({ ORACLE_DISABLE_EXTENSION: 'thai-nlp' });
  expect(extraDocumentEntities(sqlite, 'd1', 'ไปเชียงใหม่')).toEqual([]);
  expect(read).toBe(0);
  use({});
  extraDocumentEntities(sqlite, 'd1', 'ไปเชียงใหม่');
  expect(read).toBeGreaterThan(0);
});
