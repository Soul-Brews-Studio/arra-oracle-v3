// No test picks a port by itself. A random or fixed port is sooner or later held by something else, and the test then
// waits for a server that could not start: two did on 2026-12-22. In the test's own process listen on port 0 and read the
// port back; for a server process use startServer (tests/_support/started-server.ts), which does the same.
import { expect, test } from 'bun:test';
import { Glob } from 'bun';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..');
const SELF = 'tests/build/no-picked-ports.test.ts';

/** Files that still name a port, each with its reason. The list only gets shorter. */
const KNOWN: Record<string, string> = {
  'tests/e2e/ui-keyboard-a11y.e2e.ts': 'starts Vite with VITE_PORT, which frontend/vite.config.ts does not read',
  'tests/e2e/ui-status-contrast.e2e.ts': 'starts Vite with VITE_PORT, which frontend/vite.config.ts does not read',
};

const NAME = String.raw`\b(?:port|PORT|\w+(?:Port|PORT|_port))\b(?:\s*:\s*\w+)?`; // not `report` or `support`
const PICKS: Array<[string, RegExp]> = [
  ['a random number in the port range', /\b\d[\d_]{3,}\s*\+\s*(?:Math\.\w+\(\s*)?Math\.random\(/],
  ['a random port', new RegExp(String.raw`${NAME}\s*[=:][^=\n;]*(?:Math\.random|randomInt|getRandomValues)`)],
  ['a fixed port', new RegExp(String.raw`\b(?:const|let|var)\s+${NAME}\s*=\s*(?:String\()?['"\x60]?[1-9][\d_]{3,}\b`)],
  ['a counted port', new RegExp(String.raw`${NAME}\s*(?:\+\+|\+=)|\+\+\s*${NAME}`)],
  ['a server on a fixed port', /\.listen\(\s*(?:\{[^}]*?\bport:\s*)?[1-9]\d{3,}|\bserve\(\s*\{[^{}]*?\bport:\s*[1-9]\d{3,}/],
];
const picks = (text: string): string[] => PICKS.filter(([, pattern]) => pattern.test(text)).map(([what]) => what);

async function pickers(): Promise<Record<string, string[]>> {
  const found: Record<string, string[]> = {};
  for (const pattern of ['tests/**/*.{ts,tsx}', '{cli,tools,workers,frontend}/**/*.{test,spec}.{ts,tsx}']) {
    for await (const file of new Glob(pattern).scan(ROOT)) {
      if (file === SELF || file.includes('node_modules/')) continue;
      const what = picks(await Bun.file(join(ROOT, file)).text());
      if (what.length) found[file] = what;
    }
  }
  return found;
}

test('no test or test support file picks a port', async () => {
  const found = await pickers();
  for (const file of Object.keys(KNOWN)) delete found[file];
  expect(found, 'take port 0, or startServer from tests/_support/started-server.ts').toEqual({});
});

test('a known file that no longer picks a port leaves the list', async () => {
  const found = await pickers();
  expect(Object.keys(KNOWN).filter((file) => !found[file])).toEqual([]);
});

test.each([
  'const port = 49100 + Math.floor(Math.random() * 500);',
  'const PORT = 47_900 + Math.floor(Math.random() * 1_000);',
  'function next(): number { return 49152 + Math.floor(Math.random() * 1000); }',
  'const port = String(40000 + Math.floor(Math.random() * 9000));',
  'const apiPort = randomInt(49000, 50000);',
  'const PORT = 47787;',
  "const uiPort: string = '4310';",
  'let nextPort = 5000; const port = nextPort++;',
  'server.listen(4010, () => {});',
  "Bun.serve({ hostname: '127.0.0.1',\n  port: 4010, fetch });",
])('the check sees: %s', (text) => { expect(picks(text)).not.toEqual([]); });

test.each([
  "Bun.serve({ hostname: '127.0.0.1', port: 0, fetch });",
  "server.listen(0, '127.0.0.1');",
  'const port = address.port;',
  'const report = 4000; const support = Math.random();',
  "const root = join(tmpdir(), `x-${Math.random().toString(16)}`);",
  "writePidFile({ pid: 1, port: 55100, name: 'oracle-http' });",
  "expect(url).toBe('http://localhost:47778');",
])('the check leaves alone: %s', (text) => { expect(picks(text)).toEqual([]); });
