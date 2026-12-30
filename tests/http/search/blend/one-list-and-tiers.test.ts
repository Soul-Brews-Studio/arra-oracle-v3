// A Thai question typed without spaces is one phrase to the keyword index and finds no note there, so its answer is the meaning
// list alone: 166 of the 240 Thai questions of the benchmark (#3521). Two notes of that list lie 0.01 or 0.02 apart in similarity.
// A boosted tier (x 1.25) still moves its notes up, but not past the best match for so little: with one list the parts of
// the blend stand as they do with two.
import { expect, test } from 'bun:test';
import { far, http, ids, mcp, note, space, sqlite, store } from './_fixture.ts';

const question = 'ทำไมเครื่องเปิดไม่ติดตอนเช้า';
const notes: Array<[id: string, text: string, tier: string, similarity: number]> = [
  ['right', 'แบตเตอรี่หมดเพราะลืมเสียบสายชาร์จ', 'learning', 0.55],
  ['plain', 'ปลั๊กหลวมที่ผนังห้องครัว', 'learning', 0.54],
  ['boosted', 'fuse box: หลักการดูแลอุปกรณ์ไฟฟ้า', 'resonance', 0.53],
  ['other', 'ตารางล้างแอร์ประจำปี', 'learning', 0.52],
  ['boosted-too', 'fuse: หลักการประหยัดพลังงาน', 'principle', 0.45],
];
space('home');
for (const [id, text, tier] of notes) for (const [mark, tenant] of [['', undefined], ['s-', 'home']] as const) {
  note(`${mark}${id}`, text, tenant);
  sqlite.prepare('UPDATE oracle_documents SET tier = ? WHERE id = ?').run(tier, `${mark}${id}`);
}
const nearest = () => { store.near = notes.flatMap(([id, , , similarity]): Array<[string, number]> => [[id, far(similarity)], [`s-${id}`, far(similarity)]]); };
const plain = (list: string[]) => list.map((id) => id.replace(/^s-/, ''));

test('a Thai question without spaces: the best match stays first, the boosted tiers come next, through every door', async () => {
  nearest();
  for (const tenant of [undefined, 'home']) {
    expect(await http(question, tenant, '&mode=fts'), `no keyword hit ${tenant}`).toEqual([]);
    const [byHttp, byTool] = [await http(question, tenant), await mcp(question, tenant)];
    expect(plain(ids(byHttp)), `http ${tenant}`).toEqual(['right', 'boosted', 'plain', 'boosted-too', 'other']);
    expect(plain(ids(byTool)), `mcp ${tenant}`).toEqual(plain(ids(byHttp)));
  }
});

test('one list is one answer: a question only one search can answer scores the same in mode=hybrid and in that mode', async () => {
  for (const tenant of [undefined, 'home']) {
    nearest();
    const answer = async (mode: string, words: string) => [
      (await http(words, tenant, `&mode=${mode}`)).map((hit) => [hit.id, hit.score]), (await mcp(words, tenant, { mode })).map((hit) => [hit.id, hit.score])];
    expect((await answer('hybrid', question))[0]!.length).toBe(notes.length);
    expect(await answer('hybrid', question)).toEqual(await answer('vector', question));
    store.near = [];
    expect((await answer('hybrid', 'fuse'))[0]!.length).toBe(2);
    expect(await answer('hybrid', 'fuse')).toEqual(await answer('fts', 'fuse'));
  }
});

test('a later page of a named space goes on where it starts in the list', async () => {
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const { handleTenantHybridSearch } = await import('@/routes/search/tenant-hybrid.ts');
  const page = async (limit: number, offset: number) =>
    (await runWithTenant('home', () => handleTenantHybridSearch('fuse', 'all', limit, offset, 'fts')))!.results.map((row) => [row.id, row.score]);
  const whole = await page(2, 0);
  expect(whole.length).toBe(2);
  expect(await page(1, 1)).toEqual(whole.slice(1));
});
