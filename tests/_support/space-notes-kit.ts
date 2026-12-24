// Notes written in a named space ('cedar') and a private one ('relic') on the note-writers box: what the database holds
// for a note, and an index run over the shared folder its file lies in. All text is made up.
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, read, repoRoot, root, row, toolContext, toolJson, write } from '@tests/_support/note-writers-kit.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
process.env.GHQ_ROOT = path.join(root, 'ghq'); // the read routes ask for one
fs.mkdirSync(process.env.GHQ_ROOT, { recursive: true });
process.env.ORACLE_TENANT_TOKENS = 'relic=relic-test-token,vesper=vesper-test-token'; // a test that wants two private spaces adds vesper to ORACLE_PRIVATE_SPACES
export const SPACES = ['cedar', 'relic'] as const;
export const headersOf = (space: string): Record<string, string> =>
  space === 'relic' || space === 'vesper' ? { 'x-oracle-tenant': space, 'x-oracle-tenant-token': `${space}-test-token` } : { 'x-oracle-tenant': space };

export const { runWithTenant, activeTenantId } = await import('@/middleware/tenant.ts');
const { runOracleReindex } = await import('@/indexer/runner.ts');
const now = Date.now();
for (const space of [...SPACES, 'vesper']) {
  dbMod.sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)").run(space, space, now, now);
}

export function seedTrace(traceId: string, tenantId: string): void {
  dbMod.db.insert(dbMod.traceLog).values({ traceId, tenantId, query: `trace ${traceId}`, createdAt: now, updatedAt: now }).run();
}

/** Longer than one index chunk, with a heading: an index run makes several documents of it, none under the note's own id. */
export const longText = (word: string): string => [
  `The ${word} lantern lesson`, '', ...Array.from({ length: 12 }, (_, i) => `Paragraph ${i} about the ${word} lantern: ${'made-up words fill the line. '.repeat(4)}\n`),
  '## What the keeper found', '', `The ${word} lantern burns longest at low tide.`,
].join('\n');

const spaces = (sql: string, ...params: string[]) => (dbMod.sqlite.prepare(sql).all(...params) as { t: string }[]).map((r) => r.t);
/** The space of every row a stored note has, by table. */
export const spacesOf = (id: string) => ({
  row: row(id)?.tenant_id,
  learnLog: spaces('SELECT DISTINCT tenant_id AS t FROM learn_log WHERE document_id = ?', id),
  entityLinks: spaces('SELECT DISTINCT tenant_id AS t FROM oracle_entity_links WHERE document_id = ?', id),
  pointers: spaces('SELECT DISTINCT tenant_id AS t FROM oracle_pointer_index WHERE doc_ids LIKE ?', `%"${id}"%`),
});
export const allIn = (space: string) => ({ row: space, learnLog: [space], entityLinks: [space], pointers: [space] });

/** The notes of `space` whose search text has `word`. */
export const found = (word: string, space: string) => (dbMod.sqlite.prepare(
  'SELECT f.id FROM oracle_fts f JOIN oracle_documents d ON d.id = f.id WHERE oracle_fts MATCH ? AND d.tenant_id = ? ORDER BY f.id').all(word, space) as { id: string }[]).map((r) => r.id);

/** `bun run index` over the shared folder, for the default space unless named. */
export const reindex = (space?: string) => runWithTenant(space, () => runOracleReindex({ repoRoot, backup: false }));

/** oracle_learn in a space; the note's id. */
export async function learnIn(space: string, pattern: string): Promise<string> {
  const { handleLearn } = await import('@/tools/learn.ts');
  return toolJson(await runWithTenant(space, () => handleLearn(toolContext(), { pattern } as never))).out.id as string;
}

/** What an index run of an older build left for a space that is private now: it read the shared folder like everybody's. */
export async function oldRun(space: string): Promise<void> {
  const list = process.env.ORACLE_PRIVATE_SPACES;
  delete process.env.ORACLE_PRIVATE_SPACES;
  try { await reindex(space); } finally { if (list !== undefined) process.env.ORACLE_PRIVATE_SPACES = list; }
}

/** Put a stored note where every space's notes lay before a private space had a folder of its own, the shared one: a note of the day before. */
export function asBefore(id: string, sourceFile = `ψ/memory/learnings/2026-12-01_${id.replace(/\W+/g, '-')}.md`): string {
  const old = row(id)!.source_file;
  if (!old.startsWith('ψ/tenants/')) return id;
  write(sourceFile, read(old));
  fs.unlinkSync(path.join(repoRoot, old));
  dbMod.sqlite.prepare('UPDATE oracle_documents SET source_file = ?, created_at = created_at - 86400000 WHERE id = ?').run(sourceFile, id);
  return id;
}
export const learnBefore = async (space: string, pattern: string) => asBefore(await learnIn(space, pattern));
