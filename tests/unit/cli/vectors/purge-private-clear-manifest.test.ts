// #3388: a store that is really empty while the manifest has rows is refused with a next step; --clear-manifest
// (person-run, with --apply) moves that model's manifest rows to a backup table. A dry run never changes anything.
import { afterEach, expect, test } from 'bun:test';
import { runPurgePrivate, BACKUP_TABLE } from '@/cli/commands/vectors-purge-private.ts';
import { world } from './purge-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });
const n = (db: any, t: string) => (db.query(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n;

function emptyWorld() {
  const w = world();
  const empty = { ids: [], documents: [], embeddings: [], metadatas: [] };
  for (const s of Object.values(w.stores) as any[]) { s.getStats = async () => ({ count: 0 }); s.getAllMetadata = async () => empty; s.getAllEmbeddings = async () => empty; }
  return w;
}

test('the refusal names the re-index and the --clear-manifest next steps', async () => {
  const w = emptyWorld();
  const r = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true });
  expect(r.refused).toContain('re-index');
  expect(r.refused).toContain('--clear-manifest');
  expect(n(w.db, 'vector_index_manifest')).toBe(3);
});

test('--apply --clear-manifest moves the rows to a backup table', async () => {
  const w = emptyWorld();
  const r = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true, clearManifest: true });
  expect(r.refused).toBeUndefined();
  expect(r.cleared).toEqual({ m: 3 });
  expect(n(w.db, 'vector_index_manifest')).toBe(0);
  expect(n(w.db, BACKUP_TABLE)).toBe(3);
});

test('--clear-manifest without --apply changes nothing', async () => {
  const w = emptyWorld();
  const r = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: false, clearManifest: true });
  expect(r.refused).toContain('--clear-manifest');
  expect(n(w.db, 'vector_index_manifest')).toBe(3);
});
