// #3436: hub search finds a one-run Thai question by its words too, and its order is the score it shows: plain bm25, no phrase first.
import { expect, test } from 'bun:test';
import { dbMod } from '@tests/_support/arra-hub-tenant-kit.ts';
const { groupedSearch } = await import('@/arra/search.ts');
const { segmentThaiText } = await import('@/search/fts-text.ts');

test('a hub group lists its hits in the order of their scores', async () => {
  const put = (id: string, text: string) => {
    dbMod.db.insert(dbMod.oracleDocuments).values({
      id, tenantId: 'default', type: 'learning', sourceFile: `${id}.md`, origin: 'hub:demo', concepts: '[]', createdAt: 1, updatedAt: 1, indexedAt: 1,
    }).run();
    dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, segmentThaiText(text), '');
  };
  put('exact', `จดไว้ว่าล้างแอร์ห้องนอน ${'แล้วก็ซื้อของเข้าบ้านอีกหลายอย่างตามรายการ '.repeat(10)}`);
  put('scattered', 'นอน ห้อง แอร์ ล้าง');
  for (let i = 0; i < 10; i++) put(`other${i}`, `บันทึกเรื่องสวนครัวลำดับ ${i}`);

  const { groups } = await groupedSearch(dbMod.sqlite, 'shared:ล้างแอร์ห้องนอน');
  const hits = groups.flatMap((group) => group.results);
  expect(hits.map((hit) => hit.id).toSorted()).toEqual(['exact', 'scattered']);
  expect(hits[0].score).toBeGreaterThan(hits[1].score);
});
