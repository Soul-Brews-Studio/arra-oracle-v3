// #3383: a learning row pointed at a file another tenant owns (outside ψ/memory/learnings/) does not serve it by id.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, dbMod, plant, setup, teardown } from './_read-owner-kit.ts';

beforeEach(setup);
afterEach(teardown);
const txt = (r: any) => r.content[0].text as string;
function retarget(id: string, tenant: string, file: string) {
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({ id, type: 'learning', sourceFile: file, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: tenant }).run();
}

test('read by id of a row retargeted onto cedar\'s file is not found', async () => {
  plant('ψ/memory/cedar.md', 'CEDAR-SECRET', 'cedar');
  retarget('maple-mine', 'maple', 'ψ/memory/cedar.md');
  const r = await runWithTenant('maple', () => handleRead(ctx, { id: 'maple-mine' }));
  expect(txt(r)).not.toContain('CEDAR-SECRET');
  expect(r.isError).toBe(true);
});

test('read by id of an own learning under ψ/memory/learnings/ is served', async () => {
  fs.mkdirSync(path.join(ctx.repoRoot, 'ψ/memory/learnings'), { recursive: true });
  plant('ψ/memory/learnings/own.md', 'MY-NOTE', 'maple', 'maple-own');
  const r = await runWithTenant('maple', () => handleRead(ctx, { id: 'maple-own' }));
  expect(txt(r)).toContain('MY-NOTE');
});
