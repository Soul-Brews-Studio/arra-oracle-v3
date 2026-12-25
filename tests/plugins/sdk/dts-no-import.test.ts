import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('the d.ts a plugin repo copies has no import statement and no import() type, and fits 250 lines', () => {
  const text = readFileSync(join(import.meta.dir, '..', '..', '..', 'docs', 'sdk', 'plugin-sdk.d.ts'), 'utf8');
  const code = text.split('\n').filter((l) => !l.trimStart().startsWith('//') && !l.trimStart().startsWith('*') && !l.trimStart().startsWith('/*'));
  expect(code.filter((l) => /^\s*(import|export\s+\*?\s*from)\b|\bimport\s*\(|\bfrom\s+['"]/.test(l))).toEqual([]);
  expect(text.split('\n').length).toBeLessThanOrEqual(250);
  expect(text).toContain('HostTraces');
});
