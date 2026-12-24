// The move of private notes out of the shared folder, on the note-writers box: made-up notes, a plan, a run.
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, exists, read, repoRoot, root, seed, toolContext, toolJson, write } from '@tests/_support/note-writers-kit.ts';
import { longText, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { movePrivateFiles, type MoveOptions } from '@/cli/notes/move-private.ts';
import { planMove } from '@/cli/notes/private-files.ts';
import { handleRead } from '@/tools/read.ts';

export { dbMod, exists, longText, read, repoRoot, root, runWithTenant, seed, write };
export const dbPath = path.join(root, 'data', 'oracle.db');
export const SHARED_TIERS = 'ψ/memory/tier-overrides.json';
export const OWN_TIERS = 'ψ/tenants/relic/memory/tier-overrides.json';
export const vaultRoot = path.join(root, 'vault');
export const plan = (vault: string | null = null) => planMove(dbMod.sqlite, { root: repoRoot, vaultRoot: vault });
export const count = (space = 'relic') => plan().counts.find((c) => c.space === space)!;
export const backup = () => path.join(root, `backup-${Math.random().toString(36).slice(2)}`);
export const move = (onStep?: MoveOptions['onStep'], over: Partial<MoveOptions> = {}) =>
  movePrivateFiles({ sqlite: dbMod.sqlite, dbPath, root: repoRoot, plan: plan(), backup: backup(), onStep, ...over });

export const fileOf = (id: string) => `ψ/memory/learnings/${id.replace('learning_', '')}.md`;
export const sourceOf = (id: string) => (dbMod.sqlite.prepare('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(id) as { f: string } | null)?.f;
export const own = (id: string, space = 'relic') => dbMod.sqlite.prepare('UPDATE oracle_documents SET tenant_id = ? WHERE id = ?').run(space, id);
export const readIn = async (space: string | undefined, id: string) => String(toolJson(await runWithTenant(space, () => handleRead(toolContext(), { id } as never))).out.content ?? '');
export const readFrom = async (space: string, id: string) => toolJson(await runWithTenant(space, () => handleRead(toolContext(), { id } as never))).out as { content?: string; source?: string };

/** A learned note of a space in the shared folder, as older builds left it. */
export function oldNote(id: string, content = `# Note\n\nthe words of ${id}\n`, space = 'relic'): string {
  seed({ id, sourceFile: fileOf(id), createdBy: 'oracle_learn', content, file: true });
  own(id, space);
  return fileOf(id);
}

/** A note learned over REST as older builds left it: its file does not name the id. */
export const withoutId = (file: string): void => write(file, read(file).replace(/^arra_id: .*\n/m, ''));

/** A trace; `file` makes it the writer of that learning file too. */
export function oldTrace(traceId: string, space: string, names: string[], opts: { writes?: string; text?: string; createdAt?: number } = {}): void {
  dbMod.db.insert(dbMod.traceLog).values({ traceId, tenantId: space, query: `question ${traceId}`, foundLearnings: JSON.stringify(names), createdAt: opts.createdAt ?? 1000, updatedAt: 1000 }).run();
  if (opts.writes) write(opts.writes, `---\ntitle: t\ntrace_query: "question ${traceId}"\n---\n\n${opts.text ?? `trace words of ${traceId}`}\n`);
}

/** Every regular file below ψ and the backups with this text in it. */
export function filesWith(word: string): string[] {
  return (fs.readdirSync(path.join(repoRoot, 'ψ'), { recursive: true }) as string[]).filter((name) => {
    const file = path.join(repoRoot, 'ψ', name);
    return fs.statSync(file).isFile() && fs.readFileSync(file, 'utf-8').includes(word);
  });
}
/** Start each test from an empty shared folder and no notes. */
export function clear(): void {
  for (const table of ['oracle_documents', 'oracle_fts', 'trace_log', 'learn_log']) dbMod.sqlite.exec(`DELETE FROM ${table}`);
  dbMod.sqlite.exec("DELETE FROM settings WHERE key LIKE 'private\\_%' ESCAPE '\\'");
  for (const dir of [path.join(repoRoot, 'ψ', 'memory'), path.join(repoRoot, 'ψ', 'tenants'), path.join(repoRoot, 'ψ', 'inbox'), vaultRoot]) fs.rmSync(dir, { recursive: true, force: true });
}
