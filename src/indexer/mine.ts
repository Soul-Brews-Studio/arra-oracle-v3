import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { and, eq } from 'drizzle-orm';
import { createDatabase, oracleDocuments, type DatabaseConnection } from '../db/index.ts';
import type { OracleDocument } from '../types.ts';
import { autoDeriveStructure, projectFromRoot } from './auto-derive.ts';
import { chunkDocumentForIndexing } from './chunker.ts';
import { indexableBody, parseFrontmatterTags } from './frontmatter.ts';
import { readHead } from './note-head.ts';
import { textHash } from './note-text.ts';
import { closeWords } from './leave-out.ts';
import { filesOfOtherSpaces } from './other-space-notes.ts';
import { noteMinedFolder } from './row-source.ts';
import { removeDocuments } from './remove-documents.ts';
import { storeDocuments } from './storage.ts';
import { vaultScope } from './vault-scope.ts';
import { noteVectorsToRemove } from './vectors-to-remove.ts';
import { closedToRun, whoseFile } from './whose-file.ts';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { tenantIdForWrite } from '../middleware/tenant.ts';
import { closedAmong, closedFiles, refreshAfterRun } from '@/indexer/closed-notes.ts';

const DEFAULT_EXTENSIONS = new Set(['.md', '.mdx', '.txt']);
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', '.next', '.turbo']);
const MAX_MINE_FILE_BYTES = 2 * 1024 * 1024;
const BINARY_SAMPLE_BYTES = 4096;

export interface MineOptions {
  dir: string; dbPath?: string; dryRun?: boolean;
  /** Only these files below `dir`, not all of them (src/own/read-folders.ts looks for them itself). */
  files?: string[];
  /** The words of a file, or null for none. Left out: as `readMineContent` has them. */
  read?: (file: string) => string | null;
}
export interface MineResult { scanned: number; stored: number; skipped: number; project: string; root: string }
export interface MineWatchOptions extends MineOptions { signal?: AbortSignal; debounceMs?: number }

interface ExistingMineRow { id: string; updatedAt: number }
type OracleDb = DatabaseConnection['db'];

export function stableMineDocId(root: string, filePath: string): string {
  const rel = relativeSource(root, filePath);
  return `mine_${createHash('sha256').update(rel).digest('hex').slice(0, 24)}`;
}

export function contentVersion(content: string): number {
  return parseInt(createHash('sha256').update(content).digest('hex').slice(0, 12), 16);
}

export function collectMineFiles(root: string): string[] {
  const files: string[] = [];
  function walk(dir: string): void {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.name !== '.notes') continue;
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && DEFAULT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) files.push(full);
    }
  }
  walk(root);
  return files.sort();
}

export async function mineFolder(options: MineOptions): Promise<MineResult> {
  const root = path.resolve(options.dir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`mine target must be a directory: ${options.dir}`);
  }
  const scope = vaultScope(root); // a private space's folder or project vault inside the target is not this caller's
  const files = (options.files ?? collectMineFiles(root)).filter((file) => scope.reads(file));
  const project = projectFromRoot(root) ?? path.basename(root).toLowerCase();
  const tenant = tenantIdForWrite(); // mine reads and deletes only inside the caller's space (#3383)
  const read = options.read ?? readMineContent;
  const { sqlite, db, storage } = createDatabase(options.dbPath);
  try {
    if (!options.dryRun) noteMinedFolder(sqlite, root);
    const docs: OracleDocument[] = [];
    let skipped = 0;
    const theirs = notesOfOthers(sqlite, files, tenant);
    for (const file of files) {
      const source = relativeSource(root, file);
      const existing = existingMineRows(db, source, tenant);
      const content = theirs.has(file) ? null : read(file);
      if (!content) {
        skipped++;
        if (!options.dryRun) deleteStaleMineRows({ sqlite, db }, existing, new Set(), theirs.has(file));
        continue;
      }
      const updatedAt = contentVersion(content);
      const nextDocs = chunkDocumentForIndexing(toMineDocument(root, file, content, updatedAt, project));
      const keepIds = new Set(nextDocs.map((doc) => doc.id));
      if (!options.dryRun) deleteStaleMineRows({ sqlite, db }, existing, keepIds);
      const existingVersions = new Map(existing.map((row) => [row.id, row.updatedAt]));
      const changedDocs = nextDocs.filter((doc) => existingVersions.get(doc.id) !== updatedAt);
      if (changedDocs.length === 0) skipped++;
      docs.push(...changedDocs);
    }
    if (options.dryRun) return { scanned: files.length, stored: docs.length, skipped, project, root };
    const fileOf = (name: string) => path.join(root, name.slice(relativeSource(root, root).length));
    const notes = closeWords(sqlite, docs, canonicalSpaceId(tenant), fileOf); // rows with words of a private note are closed before they are there
    const own = docs.filter((doc) => !notes.has(doc.source_file));
    if (own.length > 0) await storeDocuments(sqlite, db, null, project, own, { createdBy: 'mine', tenantId: tenant });
    refreshAfterRun(sqlite, docs.map((doc) => doc.id)); // also when nothing changed: the folder may only now be known
    return { scanned: files.length, stored: own.length, skipped: skipped + notes.size, project, root };
  } finally {
    storage.close();
  }
}

export async function watchMineFolder(
  options: MineWatchOptions,
  onResult: (result: MineResult) => void = () => {},
): Promise<void> {
  const root = path.resolve(options.dir);
  const signal = options.signal;
  const debounceMs = options.debounceMs ?? 300;
  const watchers: fs.FSWatcher[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = Promise.resolve();

  const run = () => {
    running = running.then(async () => onResult(await mineFolder(options)));
    return running;
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { void run(); }, debounceMs);
  };
  const close = () => {
    if (timer) clearTimeout(timer);
    for (const watcher of watchers) watcher.close();
  };

  for (const dir of collectMineDirs(root)) watchers.push(fs.watch(dir, schedule));
  await run();
  if (signal?.aborted) return close();
  await new Promise<void>((resolve) => {
    signal?.addEventListener('abort', () => { close(); resolve(); }, { once: true });
  });
  await running;
}

function collectMineDirs(root: string): string[] {
  const dirs = [root];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
    dirs.push(...collectMineDirs(path.join(root, entry.name)));
  }
  return dirs;
}

function readMineContent(file: string): string | null {
  const stat = fs.statSync(file);
  if (stat.size === 0 || stat.size > MAX_MINE_FILE_BYTES) return null;
  const buffer = fs.readFileSync(file);
  if (isLikelyBinary(buffer)) return null;
  const content = buffer.toString('utf8').trim();
  return content || null;
}

function isLikelyBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, BINARY_SAMPLE_BYTES));
  if (sample.length === 0) return false;
  let control = 0;
  for (const byte of sample) {
    if (byte === 0) return true;
    if (byte < 7 || (byte > 13 && byte < 32)) control++;
  }
  return control / sample.length > 0.3;
}

/** Where a file really lies; for one that went away since the list was made, where it lay: it has no words any more. */
function realOf(file: string): string {
  try { return fs.realpathSync(file); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; return file; }
}

/**
 * Of these files, the notes of other spaces and what is closed. A mined file is stored as `mine/<dir>/…`, a name without its ψ, so it is asked
 * here, under the names a note's own row has: `ψ/…`, and `<host>/<owner>/<repo>/ψ/…` of a vault repo.
 */
function notesOfOthers(sqlite: DatabaseConnection['sqlite'], files: string[], tenant: string): Set<string> {
  const out = new Set<string>(), byRoot = new Map<string, Map<string, string>>();
  for (const file of files) for (const at of new Set([file, realOf(file)])) {
    if (closedToRun(whoseFile(at.split(path.sep).join('/'), readHead(file)), canonicalSpaceId(tenant))) out.add(file); // it says so itself, wherever it lies
    if (privateSpaces().size === 0) continue;
    const parts = at.split(path.sep), psi = parts.lastIndexOf('ψ');
    if (psi < 1) continue;
    for (const from of [psi, psi - 3].filter((index) => index > 0)) {
      const root = parts.slice(0, from).join(path.sep) || path.sep;
      if (!byRoot.has(root)) byRoot.set(root, new Map());
      byRoot.get(root)!.set(parts.slice(from).join('/'), file);
    }
  }
  for (const [root, names] of byRoot) {
    const asked = [...names].map(([name, file]) => ({ id: name, source_file: name, note_hash: textHash(indexableBody(readMineContent(file) ?? '')) }));
    const closed = closedFiles(sqlite, names.keys(), canonicalSpaceId(tenant), root, true);
    for (const name of [...filesOfOtherSpaces(sqlite, asked, tenant, { root }), ...closed]) out.add(names.get(name)!);
  }
  return out;
}

function existingMineRows(db: OracleDb, source: string, tenant: string): ExistingMineRow[] {
  return db.select({ id: oracleDocuments.id, updatedAt: oracleDocuments.updatedAt })
    .from(oracleDocuments)
    .where(and(eq(oracleDocuments.tenantId, tenant), eq(oracleDocuments.sourceFile, source), eq(oracleDocuments.createdBy, 'mine')))
    .all();
}

/**
 * `rows` are the caller's own space's mine rows (existingMineRows). `theirs`: the file is another space's. A vector outlives its row: what nobody may
 * find is written down.
 */
function deleteStaleMineRows(conn: Pick<DatabaseConnection, 'sqlite' | 'db'>, rows: ExistingMineRow[], keep: Set<string>, theirs = false): void {
  const gone = rows.filter((row) => !keep.has(row.id)).map((row) => row.id);
  noteVectorsToRemove(conn.sqlite, theirs ? gone : [...closedAmong(conn.sqlite, gone)]);
  removeDocuments(conn, gone);
}

function toMineDocument(root: string, file: string, content: string, version: number, project: string): OracleDocument {
  const source = relativeSource(root, file);
  const title = path.basename(file, path.extname(file));
  const structurePath = path.relative(root, file).split(path.sep).join('/');
  // Frontmatter is metadata: its tags become concepts, its text stays out of the index (#3026).
  const body = indexableBody(content), existingConcepts = parseFrontmatterTags(content);
  const derived = autoDeriveStructure({ rootDir: root, sourceFile: source, structurePath, title, content: body, project, existingConcepts });
  return {
    id: stableMineDocId(root, file), type: 'learning', source_file: source, content: body,
    concepts: derived.concepts, created_at: fs.statSync(file).birthtimeMs || version,
    updated_at: version, project: derived.project ?? project,
  };
}

function relativeSource(root: string, filePath: string): string {
  return `mine/${path.basename(root)}/${path.relative(root, filePath).split(path.sep).join('/')}`;
}
