/**
 * Retrospective-only indexing for local oracle ψ/ directories.
 *
 * Full reindex uses a canonical repoRoot and smart-delete. That is correct for
 * aggregate vault indexing, but it is too blunt for `/rrr`-style local retro
 * writes: a single oracle can write a fresh markdown file under its own
 * `ψ/memory/retrospectives/` while the live DB was originally built from an
 * older aggregate vault. This path mirrors oracle_learn's write-time behavior:
 * parse the local file(s), upsert SQLite + FTS rows, and do not smart-delete
 * unrelated historical docs.
 */

import fs from 'fs';
import path from 'path';
import { createDatabase } from '../db/index.ts';
import type { IndexerConfig } from '../types.ts';
import { DB_PATH } from '../config.ts';
import { detectProject } from '../server/project-detect.ts';
import { collectDocuments } from './collectors.ts';
import { documentsOfProjects } from './discovery.ts';
import { parseRetroFile } from './parser.ts';
import { dropDuplicateIdsLogged } from './duplicate-ids.ts';
import { storeDocuments } from './storage.ts';
import { logSkipped, vaultScope } from './vault-scope.ts';

/** `onlyProjects` (#3388): the retrospectives of the project-first vaults it accepts, and none of the root's own. */
export async function indexRetrospectives(repoRoot: string, onlyProjects?: (project: string) => boolean) {
  const resolvedRoot = path.resolve(repoRoot);
  const seenContentHashes = new Set<string>();
  const config: IndexerConfig = {
    repoRoot: resolvedRoot,
    onlyProjects,
    dbPath: DB_PATH,
    sourcePaths: {
      resonance: 'ψ/memory/resonance',
      learnings: 'ψ/memory/learnings',
      retrospectives: 'ψ/memory/retrospectives',
      distillations: 'ψ/memory/distillations',
      learn: 'ψ/learn',
    },
  };
  const collected = dropDuplicateIdsLogged(collectDocuments({
    config,
    seenContentHashes,
    subdir: 'retrospectives',
    parseFn: parseRetroFile,
    label: 'retrospective',
  }));
  logSkipped(config);
  const documents = onlyProjects ? documentsOfProjects(collected, onlyProjects, resolvedRoot) : collected;

  const { sqlite, db } = createDatabase(DB_PATH);
  try {
    await storeDocuments(sqlite, db, null, detectProject(resolvedRoot), documents, {
      createdBy: 'retro_indexer',
    });
  } finally {
    sqlite.close();
  }

  return { ok: true as const, repoRoot: resolvedRoot, documents: documents.length };
}

export async function indexRetroFile(repoRoot: string, filePath: string) {
  const resolvedRoot = path.resolve(repoRoot);
  const resolvedFile = path.resolve(filePath);
  const retroRoot = path.join(resolvedRoot, 'ψ', 'memory', 'retrospectives');

  if (!resolvedFile.startsWith(retroRoot + path.sep)) {
    throw new Error(`Refusing to index non-retro file outside ${retroRoot}: ${resolvedFile}`);
  }
  if (!fs.existsSync(resolvedFile)) {
    throw new Error(`Retrospective file not found: ${resolvedFile}`);
  }
  if (!vaultScope(resolvedRoot).reads(resolvedFile)) {
    throw new Error(`Refusing to index a file that is not in this vault: ${resolvedFile}`);
  }

  const relPath = path.relative(resolvedRoot, resolvedFile);
  const content = fs.readFileSync(resolvedFile, 'utf-8');
  const documents = parseRetroFile(relPath, content, relPath, resolvedFile);
  const { sqlite, db } = createDatabase(DB_PATH);
  try {
    await storeDocuments(sqlite, db, null, detectProject(resolvedRoot), documents, {
      createdBy: 'retro_indexer',
    });
  } finally {
    sqlite.close();
  }

  return { ok: true as const, repoRoot: resolvedRoot, filePath: resolvedFile, documents: documents.length };
}
