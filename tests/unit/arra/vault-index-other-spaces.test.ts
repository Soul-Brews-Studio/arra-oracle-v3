// `arra sync` makes rows everybody reads: a file of another space in the vault gets none, and one an earlier sync made goes.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { dbMod, read, root, row, seed } from '@tests/_support/note-writers-kit.ts';
import { found, learnBefore, longText, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import fs from 'node:fs';

const { indexVaultFiles, readVaultFiles } = await import('@/arra/vault-index.ts');
const { syncVault } = await import('@/arra/vault.ts');
const vault = path.join(root, 'org');
const put = (rel: string, text: string) => { const file = path.join(vault, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const rows = (like: string) => (dbMod.sqlite.query('SELECT id FROM oracle_documents WHERE id LIKE ?').all(like) as { id: string }[]).map((r) => r.id);

test('no private file is indexed: own folder, a noted file, a trace, a retyped copy, a private project', async () => {
  const id = await learnBefore('relic', longText('hushsync'));
  const old = row(id)!.source_file;
  put(`github.com/acme/app/${old}`, read(old));
  put('notes/copied-by-hand.md', 'x'); // no ψ in the path and other words: an open file
  put('ψ/memory/copied.md', read(old));
  put('ψ/tenants/relic/memory/learnings/2026-12-01_ab12cd34.md', 'the hushsync folder\n');
  put('ψ/tenants/cedar/inbox/handoff/2026-12-01_a.md', 'the hushsync cedar handoff\n');
  put('github.com/relic/log/ψ/memory/learnings/a.md', 'the hushsync project\n');
  put('ψ/memory/learnings/2026-12-01_trace-kelp.md', 'the hushsync trace\n');
  dbMod.db.insert(dbMod.traceLog).values({ traceId: 't', tenantId: 'relic', query: 'q', foundLearnings: '["ψ/memory/learnings/2026-12-01_trace-kelp.md"]', createdAt: 1, updatedAt: 1 }).run();
  put('ψ/memory/shared/open.md', 'an open pier\n');
  const report = syncVault(dbMod.sqlite, { name: 'org', path: vault });
  expect(report).toMatchObject({ added: 2, leftOut: 6 });
  expect(rows('hub:org:%').sort()).toEqual(['hub:org:notes/copied-by-hand.md', 'hub:org:ψ/memory/shared/open.md']);
  expect(found('hushsync', 'default')).toEqual([]);
});

test('rows of an earlier sync go with their text, also when the file has left the vault', () => {
  for (const [rel, text] of [['ψ/tenants/relic/memory/learnings/2026-12-01_ab12cd34.md', 'the hushold folder'], ['ψ/tenants/relic/memory/gone.md', 'the hushold gone'], ['ψ/memory/open-gone.md', 'an open pier gone']] as const) {
    seed({ id: `hub:org:${rel}`, sourceFile: `hub:org/${rel}`, createdBy: 'x', content: text });
    dbMod.sqlite.query("UPDATE oracle_documents SET origin = 'hub:org' WHERE id = ?").run(`hub:org:${rel}`);
  }
  expect(indexVaultFiles(dbMod.sqlite, 'org', readVaultFiles(vault)).removed).toBe(3);
  expect(rows('hub:org:ψ/tenants/%')).toEqual([]);
  expect(found('hushold', 'default')).toEqual([]);
  expect(row('hub:org:ψ/memory/open-gone.md')!.superseded_by).toBe('_vault_removed'); // an open one is kept, as before
});

test('the head of a file is asked as well: an open space\'s note is for its own index', () => {
  const files = [{ rel: 'ψ/memory/learnings/2026-12-01_b.md', content: '---\narra_space: cedar\n---\n\nthe hushhead note\n' }];
  expect(indexVaultFiles(dbMod.sqlite, 'heads', files)).toMatchObject({ added: 0, leftOut: 1 });
  expect(runWithTenant('cedar', () => indexVaultFiles(dbMod.sqlite, 'heads', files, { tenantId: 'cedar' }))).toMatchObject({ added: 1 });
});

test('files a hub sends are asked the same, and a space may have its own', () => {
  const files = [{ rel: 'ψ/tenants/relic/memory/a.md', content: 'the hushhub note' }];
  expect(indexVaultFiles(dbMod.sqlite, 'far', files)).toMatchObject({ added: 0, leftOut: 1 });
  expect(runWithTenant('relic', () => indexVaultFiles(dbMod.sqlite, 'mine', files, { tenantId: 'relic' }))).toMatchObject({ added: 1 });
});
