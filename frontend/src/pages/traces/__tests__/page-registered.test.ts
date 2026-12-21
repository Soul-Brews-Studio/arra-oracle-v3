/** #3369: the split page is still the one /traces and /traces/:id draw, behind the traces plugin gate. */
import { expect, test } from 'bun:test';
import { readFileSync } from 'fs';

test('pages.tsx imports Traces from pages/traces/Traces and serves both routes', () => {
  const src = readFileSync(new URL('../../../plugins/pages.tsx', import.meta.url), 'utf8');
  expect(src).toContain("import { Traces } from '../pages/traces/Traces';");
  expect(src).toContain("{ plugin: 'traces', path: 'traces', element: <Traces /> }");
  expect(src).toContain("{ plugin: 'traces', path: 'traces/:id', element: <Traces /> }");
});
