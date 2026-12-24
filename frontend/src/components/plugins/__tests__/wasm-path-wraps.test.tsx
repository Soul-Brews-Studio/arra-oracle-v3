// A WASM plugin card shows its file path; a long path must wrap inside the card, never widen a phone page (m6 /plugins at 390: +19 px).
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(join(import.meta.dir, '..', 'WasmPlugins.tsx'), 'utf8');

test('the path line breaks anywhere and the card can shrink', () => {
  expect(src).toMatch(/font-mono text-white\/35 break-all">\{p\.file\}/);
  expect(src).toMatch(/className=\{`min-w-0 text-left px-5 py-4 rounded-xl border/);
});
