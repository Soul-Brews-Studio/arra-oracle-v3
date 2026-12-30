/**
 * `arra init --from <old data dir>`: copy this folder's rows out of an older shared DB
 * (usually `~/.arra-oracle-v2`) into the new `.arra/oracle.db`.
 *
 * "This folder's rows" = documents whose `project` names this repo (github.com/<org>/<repo>,
 * read from the git remote) or whose source file lives under this folder. The old DB is opened
 * read-only and never changed. Only notes of its default space are copied: the new DB has that one space, so a note of any
 * other space would be everybody's there. The index run of `arra init` came first and could not know whose a file in the
 * shared folders is; the old DB does, so rows it made of another space's file are taken out again. Rows already present (same id) are left alone.
 */

import { Database } from 'bun:sqlite';
import fs from 'fs';
import path from 'path';
import { git } from './git.ts';
import { FTS_CONTENT_BY_ID } from '../search/fts-lookup.ts';
import { ftsContent } from '../search/fts-write.ts';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { removeDocuments } from '../indexer/remove-documents.ts';
import { DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import { withoutPrivateFiles } from '../vault/private-copies.ts';
import { hiddenFiles } from '../vault/space-files.ts';

const COLUMNS = [
  'id', 'type', 'source_file', 'concepts', 'created_at', 'updated_at', 'indexed_at',
  'superseded_by', 'superseded_at', 'superseded_reason', 'origin', 'project', 'created_by',
] as const;

type Stored = { id: string; source_file: string };
/** Of these rows, the ones whose file another space of the old database wrote. */
function ofOtherSpaces(old: Database, rows: Stored[], dir: string, textOf: (id: string) => string): Set<string> {
  const rel = (file: string) => (file.startsWith(`${dir}/`) ? file.slice(dir.length + 1) : file);
  const hidden = hiddenFiles(old, rows.map((row) => rel(row.source_file)), DEFAULT_TENANT_ID);
  const open = withoutPrivateFiles(old, rows.map(({ id, source_file }) => ({ id, relativePath: rel(source_file), content: textOf(id) })), { roots: [dir] });
  const mine = new Set(open.filter((row) => !hidden.has(row.relativePath)).map((row) => row.id));
  return new Set(rows.map((row) => row.id).filter((id) => !mine.has(id)));
}

/** github.com/org/repo for the folder's origin remote, lower-cased; null without one. */
export function projectSlug(dir: string): string | null {
  const r = git(dir, ['remote', 'get-url', 'origin']);
  if (!r.ok) return null;
  const m = r.out.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/i);
  return m ? `github.com/${m[1]}/${m[2]}`.toLowerCase() : null;
}

function oldDbPath(from: string): string {
  const resolved = path.resolve(from.replace(/^~(?=$|\/)/, process.env.HOME ?? '~'));
  return fs.statSync(resolved).isDirectory() ? path.join(resolved, 'oracle.db') : resolved;
}

export function copyRowsFrom(from: string, dataDir: string, dir: string): number {
  const source = oldDbPath(from);
  if (!fs.existsSync(source)) throw new Error(`--from: no oracle.db at ${source}`);
  const target = path.join(dataDir, 'oracle.db');
  if (path.resolve(source) === path.resolve(target)) return 0;

  const old = new Database(source, { readonly: true });
  const fresh = new Database(target);
  try {
    const project = projectSlug(dir);
    const where: string[] = [];
    const params: string[] = [];
    if (project) { where.push('lower(project) = ?'); params.push(project); }
    where.push('source_file LIKE ?');
    params.push(`${dir}/%`);
    const hasSpaces = (old.query('PRAGMA table_info(oracle_documents)').all() as Array<{ name: string }>).some((column) => column.name === 'tenant_id');
    const mine = hasSpaces ? ` AND lower(COALESCE(tenant_id, '${DEFAULT_TENANT_ID}')) = '${DEFAULT_TENANT_ID}'` : ''; // before spaces every note was its
    const rows = old.query(`SELECT ${COLUMNS.join(', ')} FROM oracle_documents WHERE (${where.join(' OR ')})${mine}`)
      .all(...params) as Array<Record<string, unknown>>;
    const hasOriginals = old.query("SELECT 1 FROM sqlite_master WHERE name = 'oracle_document_content'").get();
    const ftsOf = old.query(hasOriginals ? FTS_CONTENT_BY_ID : 'SELECT content, concepts FROM oracle_fts WHERE id = ?');
    const theirs = hasSpaces ? ofOtherSpaces(old, rows as unknown as Stored[], dir, (id) => (ftsOf.get(id) as { content: string } | null)?.content ?? '') : new Set<string>();
    if (hasSpaces) {
      const indexed = fresh.query('SELECT id, source_file FROM oracle_documents').all() as Stored[];
      const text = fresh.query(FTS_CONTENT_BY_ID);
      removeDocuments({ sqlite: fresh, db: drizzle(fresh) as never }, [...ofOtherSpaces(old, indexed, dir, (id) => (text.get(id) as { content: string } | null)?.content ?? '')]);
    }
    const exists = fresh.query('SELECT 1 FROM oracle_documents WHERE id = ?');
    const insertDoc = fresh.query(
      `INSERT INTO oracle_documents (tenant_id, ${COLUMNS.join(', ')}) VALUES (?, ${COLUMNS.map(() => '?').join(', ')})`,
    );
    const insertFts = fresh.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)');
    let copied = 0;
    fresh.transaction(() => {
      for (const row of rows) {
        if (theirs.has(row.id as string) || exists.get(row.id as string)) continue;
        insertDoc.run(DEFAULT_TENANT_ID, ...COLUMNS.map((c) => (row[c] ?? null) as string | number | null));
        const fts = ftsOf.get(row.id as string) as { content: string; concepts: string } | null;
        if (fts) insertFts.run(row.id as string, ftsContent(fresh, row.id as string, fts.content), fts.concepts);
        copied += 1;
      }
    })();
    return copied;
  } finally {
    old.close();
    fresh.close();
  }
}
