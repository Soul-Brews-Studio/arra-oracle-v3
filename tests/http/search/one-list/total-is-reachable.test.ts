// `total` is the number of rows a client can page to; `matched` is how many parts of notes the keywords match (#3466).
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { dbMod, insert } from '@tests/_support/all-spaces-kit.ts';

const { default: routes } = await import('@/routes/search/routes.gen.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
const app = new Elysia().use(routes);
/** `files` files of `parts` parts each, all with the word. */
function fill(word: string, space: string, files: number, parts: number) {
  for (let f = 0; f < files; f++) for (let p = 0; p < parts; p++) {
    const id = `${word}-${space}-${f}-${p}`;
    insert(id, space, `ψ/memory/${word}-${f}.md`, 1_700_000_000_000 + f);
    dbMod.sqlite.prepare('UPDATE oracle_fts SET content = ? WHERE id = ?').run(`${word} ${'fern '.repeat(f)}`, id);
  }
}
fill('quillwort', 'default', 12, 5);
fill('saxifrage', 'default', 30, 10);
fill('quillwort', 'cedar', 12, 5);

async function walk(q: string, space: string | undefined, params = '') {
  let rows = 0; const totals = new Set<number>(), matched = new Set<number>();
  for (let offset = 0; ; offset += 7) {
    const page = await runWithTenant(space, async () => (await app.handle(new Request(`http://localhost/api/search?q=${q}&limit=7&offset=${offset}${params}`))).json()) as { results: unknown[]; total: number; matched: number };
    totals.add(page.total); matched.add(page.matched); rows += page.results.length;
    if (page.results.length === 0) return { rows, totals: [...totals], matched: [...matched] };
  }
}

test.each([undefined, 'cedar'])('several parts of one file, space %s', async (space) => {
  const { rows, totals, matched } = await walk('quillwort', space, '&mode=fts');
  expect(totals).toEqual([rows]);
  expect(matched).toEqual([60]);
  if (!space) expect(rows).toBe(12); // the default space shows one row per file
});

test('more matching parts than the widest pool', async () => {
  const { rows, totals, matched } = await walk('saxifrage', undefined, '&mode=fts');
  expect(rows).toBe(30); // the pool holds the best 200 files, not the best 200 parts
  expect(totals).toEqual([30]);
  expect(matched).toEqual([300]);
});

test('a vector search has no count of matches', async () => {
  const body = await (await app.handle(new Request('http://localhost/api/search?q=quillwort&mode=vector'))).json();
  expect(body.total).toBeNumber();
  expect(body).not.toHaveProperty('matched');
});
