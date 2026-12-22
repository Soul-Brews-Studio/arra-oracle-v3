/**
 * Oracle Verify Handler
 *
 * Compares ψ/ files on disk vs DB index.
 * Detects: healthy, missing, orphaned, drifted, untracked files.
 *
 * Philosophy: "Nothing is Deleted" — orphans are flagged, not removed.
 */

import path from 'path';
import { and, eq, sql } from 'drizzle-orm';
import { db, oracleDocuments, sqlite } from '../db/index.ts';
import { currentTenantId, readTenantId } from '../middleware/tenant.ts';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { discoverCrewPsiDirs, discoverProjectPsiDirs } from '../indexer/discovery.ts';
import { walkMarkdownFiles } from './files.ts';
import { normalizeSourceFile } from './paths.ts';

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

  const walkInto = (fullDir: string) => {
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

  // 2. Query DB for all indexed documents
  const normalizedType = type?.trim();
  const typeFilter = normalizedType && normalizedType !== 'all' ? normalizedType : undefined;
  const fields = {
    id: oracleDocuments.id,
    sourceFile: oracleDocuments.sourceFile,
    indexedAt: oracleDocuments.indexedAt,
    type: oracleDocuments.type,
  };
  const hiddenIds = [...privateSpaces()];
  const dbRows = db.select(fields)
    .from(oracleDocuments)
    .where(and(
      typeFilter ? eq(oracleDocuments.type, typeFilter) : undefined,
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
  for (const row of dbRows) {
    const sourceFile = normalizeSourceFile(row.sourceFile, repoRoot);
    if (!sourceFile) continue;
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
      if (mtimeMs > dbEntry.indexedAt) {
        drifted.push(relPath);
      } else {
        healthy.push(relPath);
      }
    }
  }

  // Check each DB entry for orphans (in DB, not on disk)
  const seenDbFiles = new Set<string>();
  for (const [sourceFile] of dbFileMap) {
    if (seenDbFiles.has(sourceFile)) continue;
    seenDbFiles.add(sourceFile);

    if (!diskFiles.has(sourceFile)) {
      orphaned.push(sourceFile);
    }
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
      for (const f of files) {
        untracked.push(f.relativePath);
      }
    }
  }

  // 5. Auto-fix orphans if check=false
  let fixedOrphans = 0;
  if (!check && orphaned.length > 0) {
    const now = Date.now();
    for (const sourceFile of orphaned) {
      const entry = dbFileMap.get(sourceFile);
      if (entry) {
        for (const id of entry.ids) {
          const where = scope
            ? and(eq(oracleDocuments.id, id), eq(oracleDocuments.tenantId, scope))
            : eq(oracleDocuments.id, id);
          db.update(oracleDocuments)
            .set({
              supersededBy: '_verified_orphan',
              supersededAt: now,
              supersededReason: 'File missing from disk (oracle_verify)',
            })
            .where(where)
            .run();
          fixedOrphans++;
        }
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
    ...orphaned.map((sourceFile) => ({ kind: 'orphaned' as const, sourceFile, ...dbDetails(sourceFile) })),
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
