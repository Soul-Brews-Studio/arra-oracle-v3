/**
 * `vectors purge-private|manifest-orphans ...` (#3383, #3388). `--data-dir <dir>` (or ORACLE_DATA_DIR) picks the data dir; the paths
 * the vector stores use are fixed when config loads, so a --data-dir that differs from the environment re-runs this command in a
 * child process with ORACLE_DATA_DIR set. A dry run (either subcommand) writes nothing into the data dir, not even oracle.db's
 * -shm / -wal sidecars: it reads through `openDryRunDb` with a scratch dir that is removed on exit and when it is stopped (src/cli/scratch-dir.ts).
 */
import fs from 'node:fs';
import path from 'node:path';
import { scratchDir } from '@/cli/scratch-dir.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';

const USAGE = 'usage: vectors purge-private|manifest-orphans [--model <key>] [--apply [--clear-manifest]] [--data-dir <dir>]  (dry run unless --apply; purge-private needs ORACLE_PRIVATE_SPACES; --clear-manifest is purge-private only)';

function valueOf(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i === -1 ? undefined : args[i + 1];
}

export async function vectorsCommand(args: string[]): Promise<number> {
  if (args[0] !== 'purge-private' && args[0] !== 'manifest-orphans') { console.error(USAGE); return 1; }
  const rest = args.slice(1);
  const dir = valueOf(rest, '--data-dir');
  if (rest.includes('--data-dir') && !dir) { console.error(USAGE); return 1; }
  const wanted = dir ? path.resolve(dir) : process.env.ORACLE_DATA_DIR?.trim();
  if (wanted && (!fs.existsSync(wanted) || !fs.statSync(wanted).isDirectory())) { console.error(`data dir not found: ${wanted}`); return 1; }

  if (dir && path.resolve(dir) !== process.env.ORACLE_DATA_DIR?.trim()) {
    const childArgs = ['run', process.argv[1], 'vectors', ...args.filter((a, i) => a !== '--data-dir' && args[i - 1] !== '--data-dir')];
    const env: Record<string, string | undefined> = { ...process.env, ORACLE_DATA_DIR: path.resolve(dir) };
    delete env.ORACLE_DB_PATH; delete env.DATABASE_URL;
    const child = Bun.spawn([process.execPath, ...childArgs], { env, stdio: ['inherit', 'inherit', 'inherit'] });
    return await child.exited;
  }

  const apply = rest.includes('--apply');
  const orphans = args[0] === 'manifest-orphans';
  if (orphans && rest.includes('--clear-manifest')) { console.error(`--clear-manifest is purge-private only\n${USAGE}`); return 1; }
  const { Database } = await import('bun:sqlite');
  const { DB_PATH, REPO_ROOT, VECTORS_DB_PATH, LANCEDB_DIR } = await import('@/config.ts');
  const { getEmbeddingModels, createVectorStoreForModel } = await import('@/vector/factory.ts');
  const { dryRunModels, isolateIdentityWrites, openDryRunDb } = await import('./vectors-dry-run.ts');
  if (!fs.existsSync(DB_PATH)) { console.error(`database not found: ${DB_PATH}`); return 1; }
  // purge-private also sends the stores' identity writes there; manifest-orphans opens no store, so a plain temp dir is enough
  const scratch = apply ? null : orphans ? scratchDir('arra-orphans-dry-') : isolateIdentityWrites();
  let sqlite: InstanceType<typeof Database> | null = null;
  try {
    sqlite = scratch ? openDryRunDb(DB_PATH, scratch.dir, Database) : new Database(DB_PATH, { readwrite: true });
    if (orphans) {
      const { runManifestOrphans } = await import('./vectors-manifest-orphans.ts');
      const report = runManifestOrphans({ sqlite, modelKeys: Object.keys(getEmbeddingModels()), apply, model: valueOf(rest, '--model'), log: (line) => console.log(line) });
      return report.refused ? 1 : 0;
    }
    const { runPurgePrivate, manifestRowCount } = await import('./vectors-purge-private.ts');
    let models = getEmbeddingModels();
    if (scratch) {
      const { kept, skipped } = dryRunModels(models, { sqliteVec: VECTORS_DB_PATH, lancedb: LANCEDB_DIR });
      for (const key of skipped) {
        const rows = manifestRowCount(sqlite, key);
        console.log(`${key}: no store yet, skipped (it holds no vectors)${rows ? `; the manifest still has ${rows} row(s) for it` : ''}`);
      }
      models = kept as typeof models;
    }
    const { cleanVectorFiles, findVectors } = await import('@/cli/notes/vector-clean.ts');
    const { ownVectorFiles, vectorsIn } = await import('@/cli/notes/vector-files.ts');
    const { LANCE_NOTE } = await import('@/cli/notes/vector-step.ts');
    if (privateSpaces().size && !valueOf(rest, '--model')) { // every collection on this disk, also one that is not configured any more
      const files = await ownVectorFiles();
      if (!apply) console.log(`stores on this disk: ${vectorsIn(await findVectors(sqlite, REPO_ROOT, files, [], (file) => openDryRunDb(file, fs.mkdtempSync(path.join(scratch!.dir, 'vectors-')), Database)))} vector(s) with text of a private note`);
      else { const { removed, lance } = await cleanVectorFiles(sqlite, REPO_ROOT, files); console.log(`stores on this disk: ${removed} vector(s) removed, SQLite files rewritten`); if (lance.length) console.log(LANCE_NOTE(lance)); }
    }
    const report = await runPurgePrivate({
      sqlite, models, createStore: createVectorStoreForModel, apply, model: valueOf(rest, '--model'), clearManifest: rest.includes('--clear-manifest'),
      log: (line) => console.log(line),
    });
    return report.refused ? 1 : 0;
  } finally {
    sqlite?.close();
    scratch?.away();
  }
}
