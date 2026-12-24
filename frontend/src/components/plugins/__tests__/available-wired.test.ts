/**
 * #3164: the Available tab hands each row the whole list and the catalog, and puts what an install answered in the
 * page's note. The tab fetches when it mounts and bun has no DOM to click Install in, so the wiring is read in source
 * (the row and the result are rendered in available-row-needs and install-result).
 */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (path: string) => readFileSync(join(import.meta.dir, '..', '..', '..', path), 'utf-8');

test('every row gets the list its dependencies are looked up in, and the catalog', () => {
  const tab = source('components/plugins/AvailablePlugins.tsx');
  expect(tab).toContain('const catalog = useCatalog();');
  expect(tab).toMatch(/<AvailableRow [^>]*listed=\{answer\.plugins\}[^>]*catalog=\{catalog\}/);
});

test('an install puts its answer in the note, which is a block on the page', () => {
  expect(source('components/plugins/AvailablePlugins.tsx')).toMatch(/onNote\(<InstallResult result=\{await installAvailable\(plugin\.source\)\}/);
  expect(source('pages/Plugins.tsx')).toMatch(/\{note && <div role="status"/);
});
