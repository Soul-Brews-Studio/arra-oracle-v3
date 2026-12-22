// The `private-store` commands on made-up data (#3436): the three private spaces of private-live-kit (relic and cedar switched
// on), notes written straight into the database (as if they were there before the switch), and a shared store with one
// sqlite-vec and one LanceDB collection.
import fs from 'node:fs';
import path from 'node:path';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import type { VectorStoreAdapter } from '@/vector/adapter.ts';
import { vectorOf } from '@tests/_support/private-store-kit.ts';
import { KEYS, root, sqlite } from '@tests/_support/private-live-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

export const home = tempDir('private-cli-home-');
export const shared = { vec: path.join(root, 'vectors.db'), lance: path.join(root, 'lancedb') };
fs.writeFileSync(path.join(root, 'vector-server.json'), JSON.stringify({
  version: '1.0', enabled: false, collections: {
    one: { collection: 'made_up_one', model: 'fake-embed', provider: 'ollama', adapter: 'sqlite-vec', dataPath: shared.vec, primary: true },
    two: { collection: 'made_up_two', model: 'fake-embed', provider: 'ollama', adapter: 'lancedb', dataPath: shared.lance },
  },
}));
const { privateStoreCommand } = await import('@/cli/commands/private-store-cli.ts');
type Io = NonNullable<Parameters<typeof privateStoreCommand>[1]>;

/** Runs a command with the space's token (or `token`); returns the exit code and everything it printed. */
export async function cli(argv: string[], { token, hooks }: { token?: string | null; hooks?: Io['hooks'] } = {}) {
  const space = argv[argv.indexOf('--space') + 1]!, lines: string[] = [];
  const give = token === undefined ? KEYS[space] : token;
  if (give === null) delete process.env.ORACLE_TENANT_TOKEN; else process.env.ORACLE_TENANT_TOKEN = give;
  const names = ['log', 'info', 'warn', 'error'] as const, before = names.map((name) => console[name]);
  for (const name of names) console[name] = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
  try {
    const code = await privateStoreCommand(argv, { log: (line) => lines.push(line), fail: (line) => lines.push(line), home, hooks });
    return { code, out: lines.join('\n') };
  } finally {
    names.forEach((name, i) => { console[name] = before[i]!; });
    delete process.env.ORACLE_TENANT_TOKEN;
  }
}
export const apply = (command: string, space: string, ...more: string[]) => [command, '--space', space, '--apply', '--confirm', space, ...more];

/** The text of note `id`: its last word decides its vector. */
export const textOf = (id: string) => `made-up secretwording about ${id}`;
export function seedNotes(space: string, ids: string[]): void {
  sqlite.run('PRAGMA foreign_keys = OFF');
  for (const id of ids) {
    sqlite.query(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at)
      VALUES (?, ?, 'learning', ?, '[]', 1, 1, 1)`).run(id, space, `made-up/secretpath/${id}.md`);
    sqlite.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, textOf(id), '');
  }
}
export const dropNote = (id: string) => {
  sqlite.query('DELETE FROM oracle_documents WHERE id = ?').run(id);
  sqlite.query('DELETE FROM oracle_fts WHERE id = ?').run(id);
};
export const names = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}-secretid-${String(i).padStart(3, '0')}`);

async function adapters(): Promise<VectorStoreAdapter[]> {
  const embedder = { name: 'made-up', dimensions: 768, embed: async (texts: string[]) => texts.map((text) => vectorOf(text)) };
  const all = [new SqliteVecAdapter('made_up_one', shared.vec, embedder), new LanceDBAdapter('made_up_two', shared.lance, embedder)];
  for (const store of all) await store.connect();
  return all;
}
/** Puts these rows into both shared collections, as an earlier version did before the space was locked. */
export async function seedShared(rows: Array<{ id: string; space: string }>): Promise<void> {
  for (const store of await adapters()) {
    await store.addDocuments(rows.map(({ id, space }) => ({ id, document: textOf(id), metadata: { tenant_id: space, type: 'learning' } })));
    await store.close();
  }
}
/** Per shared collection: every row's id, text, metadata and vector. */
export async function sharedRows(): Promise<string[][]> {
  const out: string[][] = [];
  for (const store of await adapters()) {
    await store.getStatsStrict!();
    const all = await store.getAllEmbeddings!(10_000);
    const texts = all.documents ?? await Promise.all(all.ids.map(async (_id, i) => {
      const near = await store.queryByVector!(all.embeddings[i]!, 10_000);
      return near.documents[near.ids.indexOf(all.ids[i]!)];
    }));
    out.push(all.ids.map((id, i) => JSON.stringify([id, texts[i], all.metadatas[i], all.embeddings[i]!.slice(0, 40), all.embeddings[i]!.reduce((a, b) => a + b, 0)])).sort());
    await store.close();
  }
  return out;
}
