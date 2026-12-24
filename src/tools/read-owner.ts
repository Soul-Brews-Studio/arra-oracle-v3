import fs from 'node:fs';
import path from 'node:path';
import type { Database } from 'bun:sqlite';
import { privateOwnersOf, tenantPathOwner } from '../middleware/private-ground.ts';
import { privateSpaceOfProject, privateSpaces } from '../middleware/private-spaces.ts';
import { closedToCaller, filesOfOtherSpaces } from '../indexer/other-space-notes.ts';
import { idInFile } from '../indexer/file-evidence.ts';
import { textHashes } from '../vault/private-copies.ts';
import { hostProjectsOfPath } from '../middleware/tenant-project.ts';
import { closedAmong, closedFiles } from '@/indexer/closed-notes.ts';

/**
 * #3383: a read by path (`file=`) must not return a file only another tenant indexed. A file with no row stays
 * readable; so does one the caller owns a row for. Under all-spaces (tenantId undefined) the per-tenant check is
 * skipped, but a file owned only by private spaces is still refused.
 */
export function fileOwnedElsewhere(sqlite: Database, sourceFile: string, tenantId: string | undefined): boolean {
  const owners = (sqlite.prepare('SELECT DISTINCT tenant_id FROM oracle_documents WHERE source_file = ?')
    .all(sourceFile) as Array<{ tenant_id: string | null }>).map((r) => (r.tenant_id ?? 'default').toLowerCase());
  if (!owners.length) return false;
  if (tenantId) return !owners.includes(tenantId.toLowerCase());
  const hidden = privateSpaces();
  return owners.every((o) => hidden.has(o.toLowerCase()));
}

export { tenantPathOwner };

/** Canonical comparison key for a source_file spelling: slashes collapsed, dots resolved, case folded. */
function key(p: string): string {
  return spelling(p).toLowerCase();
}

/** A spelling with slashes collapsed and dots resolved, case kept. */
function spelling(p: string): string {
  return path.posix.normalize(p.replace(/\/+/g, '/')).replace(/^\.\//, '');
}

const inside = (rel: string) => rel && !rel.startsWith('..') && !path.isAbsolute(rel);

/**
 * The source_file forms a file can be indexed under: relative to the repo root, the ghq root and the vault, as the
 * REAL file (realpath) and as the LEXICAL spelling (a symlinked ψ is indexed under the repo spelling), plus the
 * normalised input itself, and the real file's path under the root's resolved ψ.
 */
export function canonicalForms(real: string, roots: Array<string | null | undefined>, input?: string): string[] {
  const forms: string[] = [];
  const add = (rel: string) => { if (inside(rel)) forms.push(rel.split(path.sep).join('/')); };
  for (const root of roots) {
    if (!root) continue;
    try { add(path.relative(fs.realpathSync.native(root), real)); } catch { /* root missing */ }
    // The indexer's own spelling of the REAL file: ψ-relative under this root's (resolved) ψ. Covers Ψ, intermediate
    // symlinks and alias files, which no spelling of the input can (NOCASE folds ASCII only).
    try { const psi = fs.realpathSync.native(path.join(root, 'ψ')); const rel = path.relative(psi, real); if (inside(rel)) add(path.join('ψ', rel)); } catch { /* no ψ */ }
    if (input) add(path.relative(path.resolve(root), path.resolve(root, input)));
  }
  if (input && !path.isAbsolute(input)) forms.push(spelling(input));
  return [...new Set(forms)];
}

/** Another space's tool or trace wrote the file these are spellings of. */
function noteOfOtherSpace(sqlite: Database, forms: string[], real: string, tenantId: string | undefined): boolean {
  if (privateSpaces().size > 0 && closedFiles(sqlite, forms, tenantId ?? 'default').size > 0) return true;
  if (closedToCaller(sqlite, forms, real, tenantId?.toLowerCase())) return true; // also outside a ψ, and with no private space on the list
  const id = privateSpaces().size > 0 ? idInFile(real) : null; // the id of a private note in its head says it as well, wherever the file lies: an index run leaves it out too
  const theirs = (form: string, note_hash?: string) => filesOfOtherSpaces(sqlite, [{ id: id ?? form, source_file: form, note_hash }], tenantId ?? 'default', { file: real, onlyPrivate: !tenantId, asks: 'rows' }).size > 0;
  if (forms.some((form) => theirs(form))) return true;
  if (privateSpaces().size === 0 || !forms.length || !/\.md$/i.test(real)) return false;
  // The words are asked too: a file under a new name has no row and no trace that says whose it is. They count when no name it has makes it the caller's.
  let hashes: string[];
  try { hashes = textHashes(fs.readFileSync(real, 'utf-8')); } catch { return false; } // gone meanwhile: nothing is read then
  return forms.every((form) => hashes.some((hash) => theirs(form, hash)));
}

/** For a read by id: an old index run left the caller a row on another space's note. The row is a copy; the file is not the caller's. */
export const copyOfOtherSpace = (sqlite: Database, sourceFile: string, real: string, roots: Array<string | null | undefined>, tenantId: string | undefined) =>
  noteOfOtherSpace(sqlite, canonicalForms(real, roots, sourceFile), real, tenantId);

/**
 * #3383: judge ownership of the real file a read resolved to, not of the string the caller typed. Looks up every
 * owner of the canonical forms (case-insensitive: macOS is). A non-canonical spelling fails closed: refused when ANY
 * other tenant or private space owns the file. A canonical spelling follows the same rule as fileOwnedElsewhere.
 */
export function resolvedFileOwnedElsewhere(
  sqlite: Database, input: string, real: string, roots: Array<string | null | undefined>, tenantId: string | undefined,
): boolean {
  const forms = canonicalForms(real, roots, input);
  // A private space's folder, or a checkout of its project, is that space's, before any row or trace says so.
  if (forms.flatMap((form) => privateOwnersOf(form)).some((owner) => owner !== tenantId?.toLowerCase())) return true;
  const linked = hardLinkOwners(sqlite, real, roots);
  if (linked.size) {
    const hiddenSet = privateSpaces();
    if (tenantId ? !linked.has(tenantId.toLowerCase()) : [...linked].every((o) => hiddenSet.has(o.toLowerCase()))) return true;
  }
  if (!forms.length) return false;
  // A note or a trace's learning another space wrote is that space's file, also when an old index run left the caller a row on it.
  if (noteOfOtherSpace(sqlite, forms, real, tenantId)) return true;
  const dirOwner = forms.map(tenantPathOwner).find(Boolean);
  if (tenantId && dirOwner && dirOwner !== tenantId.toLowerCase()) return true;
  if (!tenantId && dirOwner && privateSpaces().has(dirOwner)) return true; // #3388: all-spaces never reads a private tenants dir
  const owners = new Set<string>();
  const q = sqlite.prepare('SELECT DISTINCT tenant_id FROM oracle_documents WHERE source_file = ? COLLATE NOCASE');
  for (const f of forms) for (const r of q.all(f) as Array<{ tenant_id: string | null }>) owners.add((r.tenant_id ?? 'default').toLowerCase()); // one spelling per space (#3388)
  if (!owners.size) return false;
  const hidden = privateSpaces();
  const others = [...owners].filter((o) => (tenantId ? o !== tenantId.toLowerCase() : hidden.has(o.toLowerCase())));
  const mine = spelling(input);
  // Canonical = literally how a row was indexed (case-exact: realpath keeps the caller's case on macOS, so it
  // cannot tell 'x.md' from 'X.md'). Dots and doubled slashes are normalised away first.
  const canonical = !!sqlite.prepare('SELECT 1 FROM oracle_documents WHERE source_file = ? LIMIT 1').get(mine);
  if (!canonical) return others.length > 0;
  if (tenantId) return !owners.has(tenantId.toLowerCase());
  return [...owners].every((o) => hidden.has(o.toLowerCase()));
}

/**
 * #3388: an all-spaces read (no tenant) never serves a private space's file, whatever the row type or spelling: not a
 * file under its ψ/tenants/<id>/ (any depth), nor one in its project. The project is judged on the FILE as well as on
 * the row: every form (the row's path, each canonical form of the real file) that names a host/owner/repo is checked,
 * because an old row keeps the project it was created with. `real` is null when no file was resolved (FTS fallback).
 * privateSpaceOfProject matches ANY segment, so a public `github.com/nat/<private id>` is hidden too: fail closed on
 * purpose, the same rule vault-scan and vault migrate use, and wider than the owner rule of projectMatchesTenant.
 */
export function privateFileForAllSpaces(
  sourceFile: string, real: string | null, roots: Array<string | null | undefined>, projects: Array<string | null | undefined>,
): boolean {
  const hidden = privateSpaces();
  if (!hidden.size) return false;
  const forms = [sourceFile, ...(real ? canonicalForms(real, roots, sourceFile) : [])];
  return projects.some((p) => !!p && !!privateSpaceOfProject(p)) || forms.some((form) => privateOwnersOf(form).length > 0);
}

/** In the caller's own ψ/tenants/<id>/, by every name: a private space's notes are written there, and a row another space has on one takes it from nobody. */
const inOwnFolder = (forms: string[], tenantId: string | undefined) => !!tenantId && forms.length > 0 && forms.every((form) => tenantPathOwner(form) === tenantId.toLowerCase());

/**
 * #3388: for a retargeted learning row read by id, judge the REAL file: refused when any space other than the caller
 * (all-spaces: any private space) owns a row on one of its canonical forms, however the row spells it.
 */
export function retargetedFileOwnedElsewhere(
  sqlite: Database, real: string, roots: Array<string | null | undefined>, tenantId: string | undefined,
): boolean {
  const hidden = privateSpaces(), forms = canonicalForms(real, roots);
  if (inOwnFolder(forms, tenantId)) return false;
  const q = sqlite.prepare('SELECT DISTINCT tenant_id FROM oracle_documents WHERE source_file = ? COLLATE NOCASE');
  for (const f of forms) {
    for (const r of q.all(f) as Array<{ tenant_id: string | null }>) {
      const o = r.tenant_id ?? 'default';
      if (tenantId ? o.toLowerCase() !== tenantId.toLowerCase() : hidden.has(o.toLowerCase())) return true;
    }
  }
  return false;
}

/**
 * #3388: owners of OTHER names for the same inode. realpath cannot see a hard link, so a link planted at a free path
 * to another space's indexed file looked unindexed. When the file has nlink > 1, stat every other row's file under
 * each root and compare (dev, ino): robust against any name, and only paid for on a multi-linked file.
 */
export function hardLinkOwners(sqlite: Database, real: string, roots: Array<string | null | undefined>): Set<string> {
  const owners = new Set<string>();
  let st: fs.Stats;
  try { st = fs.statSync(real); } catch { return owners; }
  if (!st.isFile() || st.nlink < 2) return owners;
  const rows = sqlite.prepare('SELECT DISTINCT source_file, lower(COALESCE(tenant_id, \'default\')) AS owner FROM oracle_documents').all() as Array<{ source_file: string; owner: string }>;
  const realRoots = roots.filter((r): r is string => !!r);
  for (const row of rows) {
    if (owners.has(row.owner) || path.isAbsolute(row.source_file)) continue;
    for (const root of realRoots) {
      try {
        const candidate = path.resolve(root, row.source_file);
        if (candidate !== path.resolve(root) && !candidate.startsWith(path.resolve(root) + path.sep)) continue;
        const other = fs.statSync(candidate);
        if (other.dev === st.dev && other.ino === st.ino && fs.realpathSync.native(candidate) !== real) { owners.add(row.owner); break; }
      } catch { /* file missing: not a link */ }
    }
  }
  return owners;
}

/** Do two spellings (relative or absolute under the repo root) name the same file? */
export function sameSourceFile(a: string, b: string, repoRoot: string): boolean {
  const rel = (p: string) => key(path.isAbsolute(p) ? path.relative(repoRoot, p) : p);
  return rel(a) === rel(b);
}

/**
 * #3383: may `tenantId` point one of its rows at `sourceFile`? Not when ANY other tenant (or private space) already
 * has a row on that file, under any spelling (dots, doubled slashes, case), nor when the path sits under another
 * tenant's ψ/tenants/<id>/. Stricter than a read on purpose: a read lets an owner through when owners are mixed,
 * a claim must not create the mix. `real` is the file on disk, if it exists, so a spelling the caller invented
 * (a symlink, a hard-link-free alias, another case) resolves to the form the indexer used.
 */
export function sourceFileClaimedElsewhere(
  sqlite: Database, sourceFile: string, real: string | null, roots: Array<string | null | undefined>, tenantId: string,
): boolean {
  const forms = real ? canonicalForms(real, roots, sourceFile) : [spelling(sourceFile)];
  forms.push(spelling(sourceFile));
  if (real && [...hardLinkOwners(sqlite, real, roots)].some((o) => o !== tenantId.toLowerCase())) return true; // #3388
  if (real && noteOfOtherSpace(sqlite, forms, real, tenantId.toLowerCase())) return true; // closed to the caller, by the list, by its head or by its words: no row is made that would speak against it
  const dirOwner = forms.map(tenantPathOwner).find(Boolean);
  if (dirOwner && dirOwner !== tenantId.toLowerCase()) return true;
  const on = sqlite.prepare('SELECT id FROM oracle_documents WHERE source_file = ? COLLATE NOCASE');
  if (closedAmong(sqlite, forms.flatMap((form) => (on.all(form) as Array<{ id: string }>).map(({ id }) => id))).size) return true; // what is closed under that name stays so, also when its file is gone
  const q = sqlite.prepare('SELECT 1 FROM oracle_documents WHERE source_file = ? COLLATE NOCASE AND lower(COALESCE(tenant_id, \'default\')) <> ? LIMIT 1');
  return [...new Set(forms)].some((f) => !!q.get(f, tenantId.toLowerCase()));
}

/**
 * #3383, defence in depth for a read by id: a learning's own file lives under ψ/memory/learnings/ and is written by
 * its creator, so no other tenant ever has a row on it. A learning row on a file OUTSIDE that folder which another
 * tenant also owns was pointed there (PUT /api/learn/:id before the writers were fixed), and its id must not serve
 * the other space's file. Indexer rows are not touched: they are not learnings outside that folder, or are unshared.
 */
export function retargetedLearningRow(
  sqlite: Database, row: { source_file: string; type?: string | null; tenant_id?: string | null }, tenantId: string | undefined,
): boolean {
  if (row.type !== 'learning') return false;
  if (/(^|\/)ψ\/memory\/learnings\//i.test(spelling(row.source_file))) return false;
  const file = spelling(row.source_file);
  if (inOwnFolder([file], tenantId)) return false; // where the file really lies is asked again when it is read
  if (tenantId) {
    return !!sqlite.prepare('SELECT 1 FROM oracle_documents WHERE source_file = ? COLLATE NOCASE AND lower(COALESCE(tenant_id, \'default\')) <> ? LIMIT 1')
      .get(file, tenantId.toLowerCase());
  }
  // #3388, all-spaces: the row's own space is no longer known to the caller, so refuse when a PRIVATE space owns a row on the file.
  const hidden = [...privateSpaces()];
  if (!hidden.length) return false;
  return !!sqlite.prepare(`SELECT 1 FROM oracle_documents WHERE source_file = ? COLLATE NOCASE AND lower(COALESCE(tenant_id, 'default')) IN (${hidden.map(() => '?').join(',')}) LIMIT 1`)
    .get(file, ...hidden);
}
