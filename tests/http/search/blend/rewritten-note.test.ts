// A note that is rewritten can get the row number it had in the keyword index (it was the newest row: deleted, then written).
// What a row held before says nothing about it now: the same question, asked again, sees the new text (#3521).
import { expect, test } from 'bun:test';
import { far, http, ids, mcp, note, space, sqlite, store } from './_fixture.ts';

const rowOf = (id: string) => (sqlite.prepare('SELECT id AS part FROM oracle_fts_content WHERE c0 = ?').get(id) as { part: number }).part;
function rewrite(id: string, text: string): void {
  sqlite.prepare('DELETE FROM oracle_fts WHERE rowid = ?').run(rowOf(id));
  sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, text, '');
}

test('the newest note, rewritten to hold the rare word of a question that was asked before, comes first', async () => {
  space('kiln');
  for (const [tenant, mark] of [[undefined, ''], ['kiln', 's-']] as const) {
    for (let i = 0; i < 8; i++) note(`${mark}shift-${i}`, `kiln log ${i}: firing the kiln at dusk`, tenant);
    note(`${mark}newest`, 'kiln log, still empty', tenant);
    store.near = [...Array.from({ length: 8 }, (_, i): [string, number] => [`${mark}shift-${i}`, far(0.6 - i * 0.002)]), [`${mark}newest`, far(0.58)]];
    expect((await http('kiln celadon', tenant))[0]!.id).toBe(`${mark}shift-0`);
    expect((await mcp('kiln celadon', tenant))[0]!.id).toBe(`${mark}shift-0`);

    const row = rowOf(`${mark}newest`);
    rewrite(`${mark}newest`, 'kiln celadon glaze, recipe of the autumn');
    expect(rowOf(`${mark}newest`)).toBe(row); // the case: the same row number, another text

    const [byHttp, byTool] = [await http('kiln celadon', tenant), await mcp('kiln celadon', tenant)];
    expect(byHttp[0]!.id, `http ${tenant}`).toBe(`${mark}newest`);
    expect(ids(byTool), `mcp ${tenant}`).toEqual(ids(byHttp));
  }
});
