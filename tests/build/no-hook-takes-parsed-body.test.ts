// A lifecycle hook must not take the parsed request (`body`) from Elysia's context. Elysia reads a hook's source, and one
// that does makes EVERY route of the composed app parse its request: POST /mcp then finds its request already read and
// answers "Parse error" to every client, while /api/health stays 200 (#3432). A route handler may take it; a hook that
// needs the payload moves its check into the route (src/routes/tiers/tool-admin.ts is the example).
// This scan sees only a hook that names `body` in an inline parameter list. Other spellings (ctx.body, a helper, a
// guard) are caught by tests/http/whole-server/mcp-through-composed-app.test.ts, which asks the composed app itself.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(import.meta.dir, '..', '..', 'src');
// A hook call whose argument is a callback (optionally after an options object): path.resolve(a, b) is not one.
const HOOK = /\.(onRequest|onParse|onTransform|onBeforeHandle|onAfterHandle|onAfterResponse|mapResponse|onError|derive|resolve)\(\s*(?:\{[^}]*\}\s*,\s*)?(?:async\s+)?(?:function\s*\w*\s*)?\(/g;
/** The hook's callback up to the start of its block: its parameter list. */
const params = (text: string, from: number): string => text.slice(from, from + 400).split('=>')[0].split(') {')[0];

test('no hook in src/ names the parsed body in its parameters', () => {
  const found: string[] = [];
  for (const file of fs.readdirSync(SRC, { recursive: true }) as string[]) {
    if (!file.endsWith('.ts')) continue;
    const text = fs.readFileSync(path.join(SRC, file), 'utf8');
    for (const hit of text.matchAll(HOOK)) {
      if (/\bbody\b/.test(params(text, hit.index! + hit[0].length))) found.push(`${file}: ${hit[0]}`);
    }
  }
  expect(found).toEqual([]);
});

test('the check sees a hook that does', () => {
  const sample = "new Elysia().onBeforeHandle(({ request, body, set }) => { return body; })";
  const hit = [...sample.matchAll(HOOK)][0];
  expect(/\bbody\b/.test(params(sample, hit.index! + hit[0].length))).toBe(true);
});
