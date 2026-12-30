/** One place loads script from an address that is not in Studio's own source: frontend/src/plugins/plugin-script.ts. */
import { expect, test } from 'bun:test';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..', 'frontend');
const DOOR = 'src/plugins/plugin-script.ts';
/** An import() of anything but one plain string (@vite-ignore or not), and a script element made by hand. */
const loads = (code: string): string[] => [
  ...[...code.matchAll(/(?<![\w.$])import\s*\(((?:\s|\/\*[\s\S]*?\*\/)*)([^)]{0,80})/g)].filter(([, before, what]) => before.includes('@vite-ignore') || !/^(['"])(?![a-z]+:|\/)[^'"]+\1\s*,?\s*$/i.test(what)).map(([all]) => all),
  ...(code.match(/createElement(?:NS)?(?:<[^>]*>)?\([^)]*['"`]script['"`]|<script[\s>]|importScripts\s*\(|new (?:[\w.]+\.)?(?:Shared)?Worker\s*\(|serviceWorker\.register|[^\w.]eval\s*\(|new Function\s*\(|preinit(?:Module)?\s*\(|(?:from|import)\s*['"](?:https?:)?\/\//g) ?? []),
];

test('the finder sees the ways to load an address, and leaves an import of a source file alone', () => {
  for (const code of ['import(/* @vite-ignore */ url)', 'import(url)', 'import(`${base}/x.mjs`)', "import('/api/' + name)", "import(/* @vite-ignore */ 'https://x.example/a.mjs')", "document.createElement('script')", "import('https://x.example/a.mjs')", "import x from 'https://x.example/a.mjs'", '<script src={url} async />', "createElementNS(ns, 'script')", 'new SharedWorker(url)', 'new globalThis.Worker(url)', 'navigator.serviceWorker.register(url)', ' eval(code)', 'preinitModule(url)']) expect([code, loads(code).length]).toEqual([code, 1]);
  for (const code of ["import('./pages/Search')", "const m = await import('three')", "import(\n  './x'\n)"]) expect([code, loads(code)]).toEqual([code, []]);
});

test('no other file of Studio loads script from an address', async () => {
  const found: string[] = [];
  let read = 0;
  for (const dir of ['src', 'shared-ui/src']) {
    for await (const file of new Bun.Glob('**/*.{ts,tsx}').scan(join(ROOT, dir))) {
      if (file.includes('__tests__')) continue;
      read += 1;
      const code = (await Bun.file(join(ROOT, dir, file)).text()).replace(/^\s*(\/\/|\*|\/\*\*).*$/gm, '');
      if (loads(code).length) found.push(`${dir}/${file}`);
    }
  }
  expect(read).toBeGreaterThan(200);
  expect(found).toEqual([DOOR]);
});
