/**
 * Oracle Verify Handler
 *
 * Compares ψ/ files on disk vs DB index.
 * Detects: healthy, missing, orphaned, drifted, untracked files.
 *
 * Philosophy: "Nothing is Deleted" — orphans are flagged, not removed.
 */

import path from 'path';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db, oracleDocuments, sqlite } from '../db/index.ts';
import { currentTenantId, readTenantId } from '../middleware/tenant.ts';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { discoverCrewPsiDirs, discoverProjectPsiDirs } from '../indexer/discovery.ts';
import { spaceRoot } from '../vault/space-files.ts';
import { hiddenPaths } from './hidden.ts';
import { fileIsGone, walkMarkdownFiles } from './files.ts';
import { normalizeSourceFile } from './paths.ts';
import { openRow } from '@/indexer/closed-notes.ts';

export interface VerifyResult {
  counts: {
    healthy: number;
    missing: number;
    orphaned: number;
    drifted: number;
    untracked: number;
  };
  missing: string[];
  orphaned: string[];
  drifted: string[];
  untracked: string[];
  mismatches: VerifyMismatch[];
  recommendation: string;
  fixedOrphans?: number;
}

export interface VerifyMismatch {
  kind: 'missing' | 'orphaned' | 'drifted' | 'untracked';
  sourceFile: string;
  ids?: string[];
  indexedAt?: number;
  mtimeMs?: number;
}

export function verifyKnowledgeBase(opts: {
  check?: boolean;
  type?: string;
  repoRoot: string;
}): VerifyResult {
  const { check = true, type, repoRoot } = opts;
  const tenantId = currentTenantId(); // a named tenant: only its DB-backed files are checked, no disk-only lists
  const scope = readTenantId(); // the rows read: no header reads the default tenant's rows only (#3313)

  const memorySubdirs = ['resonance', 'learnings', 'retrospectives'];
  const diskFiles = new Map<string, number>(); // relativePath -> mtimeMs

  const walked: string[] = [];
  const walkInto = (fullDir: string) => {
    walked.push(fullDir);
    for (const f of walkMarkdownFiles(fullDir, repoRoot)) {
      diskFiles.set(f.relativePath, f.mtimeMs);
    }
  };

  const psiDirs = [...discoverProjectPsiDirs(repoRoot), ...discoverCrewPsiDirs(repoRoot)];
  for (const psiDir of psiDirs) {
    for (const sub of memorySubdirs) {
      walkInto(path.join(psiDir, 'memory', sub));
    }
    walkInto(path.join(psiDir, 'learn'));
  }

  for (const sub of memorySubdirs) {
    walkInto(path.join(repoRoot, 'ψ', 'memory', sub));
  }
  walkInto(path.join(repoRoot, 'ψ', 'learn'));
  if (tenantId && tenantId !== 'default') walkInto(spaceRoot(repoRoot, tenantId)); // the space's own folder

  // 2. Query DB for all indexed documents
  const normalizedType = type?.trim();
  const typeFilter = normalizedType && normalizedType !== 'all' ? normalizedType : undefined;
  const fields = {
    id: oracleDocuments.id,
    sourceFile: oracleDocuments.sourceFile,
    indexedAt: oracleDocuments.indexedAt,
    type: oracleDocuments.type,
    supersededBy: oracleDocuments.supersededBy,
    supersededAt: oracleDocuments.supersededAt,
  };
  const hiddenIds = [...privateSpaces()];
  const dbRows = db.select(fields)
    .from(oracleDocuments)
    .where(and(
      typeFilter ? eq(oracleDocuments.type, typeFilter) : undefined,
      openRow(db),
      scope ? eq(oracleDocuments.tenantId, scope) : hiddenIds.length ? sql`lower(${oracleDocuments.tenantId}) NOT IN (${sql.join(hiddenIds.map((id) => sql`${id}`), sql`, `)})` : undefined,
    ))
    .all();

  // #3388: a disk file another space (or, all-spaces, a private space) indexed is not this caller's to list as "missing".
  const foreignQuery = scope
    ? sqlite.prepare('SELECT DISTINCT source_file FROM oracle_documents WHERE COALESCE(tenant_id, \'default\') <> ?').all(scope)
    : hiddenIds.length
      ? sqlite.prepare(`SELECT DISTINCT source_file FROM oracle_documents WHERE lower(tenant_id) IN (${hiddenIds.map(() => '?').join(',')})`).all(...hiddenIds)
      : [];
  const foreign = new Set((foreignQuery as Array<{ source_file: string }>).map((r) => normalizeSourceFile(r.source_file, repoRoot)).filter(Boolean));

  // Build map: sourceFile -> { indexedAt, ids[] }
  // Multiple DB entries can point to the same source file (chunked docs)
  const dbFileMap = new Map<string, { indexedAt: number; ids: string[] }>();
  const liveIds = new Map<string, string[]>(); // the rows nothing replaced or deleted yet
  for (const row of dbRows) {
    const sourceFile = normalizeSourceFile(row.sourceFile, repoRoot);
    if (!sourceFile) continue;
    if (!row.supersededBy && !row.supersededAt) liveIds.set(sourceFile, [...(liveIds.get(sourceFile) ?? []), row.id]);
    const existing = dbFileMap.get(sourceFile);
    if (existing) {
      existing.ids.push(row.id);
      // Use the latest indexedAt
      if (row.indexedAt > existing.indexedAt) {
        existing.indexedAt = row.indexedAt;
      }
    } else {
      dbFileMap.set(sourceFile, { indexedAt: row.indexedAt, ids: [row.id] });
    }
  }

  // 3. Classify
  const healthy: string[] = [];
  const missing: string[] = [];
  const drifted: string[] = [];
  const orphaned: string[] = [];

  // Another space's file is named in no list, also when an old index run left the caller a row on it.
  for (const file of hiddenPaths(sqlite, new Set([...diskFiles.keys(), ...dbFileMap.keys()]), scope, repoRoot)) { diskFiles.delete(file); dbFileMap.delete(file); }

  // Tenant-scoped requests can only prove ownership for DB-backed files.
  // Keep global disk-only "missing"/"untracked" reporting for unscoped runs.
  const pathsToCheck = tenantId ? dbFileMap.keys() : diskFiles.keys();
  for (const relPath of pathsToCheck) {
    const mtimeMs = diskFiles.get(relPath);
    const dbEntry = dbFileMap.get(relPath);
    if (!dbEntry) {
      // File on disk, not in DB
      if (!foreign.has(relPath)) missing.push(relPath);
    } else if (mtimeMs === undefined) {
      continue;
    } else {
      // File exists in both — check drift
      (mtimeMs > dbEntry.indexedAt ? drifted : healthy).push(relPath);
    }
  }

  // Orphans: a live row whose file is gone from a folder this run walked. A document from anywhere else (an import, a mine, a
  // vault that is not mounted, a linked folder) is not judged, and a row that is superseded already is left as it is.
  for (const sourceFile of liveIds.keys()) {
    if (!diskFiles.has(sourceFile) && fileIsGone(path.resolve(repoRoot, sourceFile), walked)) orphaned.push(sourceFile);
  }

  // 4. Count untracked files outside indexed dirs.
  // Mirror the psiDirs scope above: inbox lives at repoRoot, project-first ({project}/ψ/inbox),
  // and crew ({member}/inbox). A root-only walk silently misses the project/crew layouts and
  // lets those files fall through both phases — orphaned by the memory-only walk, invisible here.
  const untrackedRoots = [path.join(repoRoot, 'ψ', 'inbox')];
  for (const psiDir of psiDirs) {
    untrackedRoots.push(path.join(psiDir, 'inbox'));
  }
  const untracked: string[] = [];
  if (!tenantId) {
    for (const fullDir of untrackedRoots) {
      const files = walkMarkdownFiles(fullDir, repoRoot);
      const theirs = hiddenPaths(sqlite, files.map((f) => f.relativePath), scope, repoRoot);
      untracked.push(...files.map((f) => f.relativePath).filter((file) => !theirs.has(file) && !foreign.has(file)));
    }
  }

  // 5. Auto-fix orphans if check=false
  let fixedOrphans = 0;
  if (!check && orphaned.length > 0) {
    const now = Date.now();
    for (const sourceFile of orphaned) {
      for (const id of liveIds.get(sourceFile) ?? []) {
        const live = and(eq(oracleDocuments.id, id), isNull(oracleDocuments.supersededBy), isNull(oracleDocuments.supersededAt));
        db.update(oracleDocuments)
          .set({
            supersededBy: '_verified_orphan',
            supersededAt: now,
            supersededReason: 'File missing from disk (oracle_verify)',
          })
          .where(scope ? and(live, eq(oracleDocuments.tenantId, scope)) : live)
          .run();
        fixedOrphans++;
      }
    }
  }

  // 6. Build recommendation
  const issues = missing.length + orphaned.length + drifted.length;
  let recommendation = '';
  if (issues === 0) {
    recommendation = 'Knowledge base is healthy. All files match DB index.';
  } else {
    const parts: string[] = [];
    if (missing.length > 0) parts.push(`${missing.length} missing from index`);
    if (orphaned.length > 0) parts.push(`${orphaned.length} orphaned in DB`);
    if (drifted.length > 0) parts.push(`${drifted.length} drifted since last index`);
    recommendation = `Run \`bun run index\` to fix ${issues} issues (${parts.join(', ')})`;
  }

  if (fixedOrphans > 0) {
    recommendation += `. Flagged ${fixedOrphans} orphaned entries as '_verified_orphan'.`;
  }

  const dbDetails = (sourceFile: string) => dbFileMap.get(sourceFile) ?? {};
  const mismatches: VerifyMismatch[] = [
    ...missing.map((sourceFile) => ({ kind: 'missing' as const, sourceFile, mtimeMs: diskFiles.get(sourceFile) })),
    ...orphaned.map((sourceFile) => ({ kind: 'orphaned' as const, sourceFile, ...dbDetails(sourceFile), ids: liveIds.get(sourceFile) })),
    ...drifted.map((sourceFile) => ({
      kind: 'drifted' as const,
      sourceFile,
      mtimeMs: diskFiles.get(sourceFile),
      ...dbDetails(sourceFile),
    })),
    ...untracked.map((sourceFile) => ({ kind: 'untracked' as const, sourceFile })),
  ];

  return {
    counts: {
      healthy: healthy.length,
      missing: missing.length,
      orphaned: orphaned.length,
      drifted: drifted.length,
      untracked: untracked.length,
    },
    missing,
    orphaned,
    drifted,
    untracked,
    mismatches,
    recommendation,
    ...(fixedOrphans > 0 ? { fixedOrphans } : {}),
  };
}
