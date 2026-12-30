/**
 * The document a trace's found path opens (#3369). oracle_trace stores what it found as file paths
 * (`ψ/memory/learnings/2026-12-21_x.md`), never as document ids, and an id cannot be rebuilt from a path on the
 * client: a learning split by `##` is `learning_<name>_<n>`, a frontmatter id wins over the name, a retro is
 * `retro_<key>_<n>` per section. So the server looks the path up where the indexer wrote it: `source_file`.
 */
import { and, eq, inArray, type SQL } from 'drizzle-orm';
import { db, oracleDocuments } from '@/db/index.ts';
import { readTenantId } from '@/middleware/tenant.ts';
import type { TraceRecord } from './types.ts';
import { openRow } from '@/indexer/closed-notes.ts';

const MAX_PATHS = 200;
const PROJECT_FIRST = /(?:^|\/)((?:github\.com|gitlab\.com|bitbucket\.org)\/[^/]+\/[^/]+)\/(\u03c8\/.+)$/;

type Found = Pick<TraceRecord, 'foundFiles' | 'foundLearnings' | 'foundRetrospectives'> & { foundResonance?: string[] };

/** Every path a trace found (files, learnings, retros, resonance), once each, in that order. */
export function foundPaths(trace: Found): string[] {
  const out = new Set<string>();
  const add = (p: unknown) => { if (typeof p === 'string' && p.trim()) out.add(p.trim()); };
  for (const f of trace.foundFiles ?? []) add(f?.path);
  for (const list of [trace.foundLearnings, trace.foundRetrospectives, trace.foundResonance]) for (const p of list ?? []) add(p);
  return [...out].slice(0, MAX_PATHS);
}

/** The forms one path can be stored under as `source_file`: as written, project-first, and from `ψ/` on. */
export function sourceFileCandidates(path: string): string[] {
  const p = path.split('\\').join('/').normalize('NFC').replace(/^\.\//, '');
  const out = new Set([p]);
  const anchored = p.match(PROJECT_FIRST);
  if (anchored) { out.add(`${anchored[1]}/${anchored[2]}`); out.add(anchored[2]); }
  const psi = p.indexOf('\u03c8/');
  if (psi > 0) out.add(p.slice(psi));
  return [...out];
}

/**
 * path -> the id of a live document indexed from that file, in the space being read. A file split into sections has
 * one id per section: the lowest id (the first section) stands for the file. A path with no document is left out.
 */
/** First section first: `learning_x_2` before `learning_x_10` (a plain string sort puts `_10` first). */
export const byIdNatural = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id, 'en', { numeric: true });

export function resolveDocIds(paths: readonly string[]): Record<string, string> {
  const candidates = new Map(paths.map((p) => [p, sourceFileCandidates(p)]));
  const all = [...new Set([...candidates.values()].flat())];
  if (all.length === 0) return {};
  const tenant = readTenantId();
  const where = [inArray(oracleDocuments.sourceFile, all)];
  if (tenant) where.push(eq(oracleDocuments.tenantId, tenant));
  const rows = db.select({ id: oracleDocuments.id, sourceFile: oracleDocuments.sourceFile, supersededBy: oracleDocuments.supersededBy })
    .from(oracleDocuments).where(and(...where, openRow(db)) as SQL).all();
  const first = new Map<string, string>();
  for (const row of rows.filter((r) => !r.supersededBy).sort(byIdNatural)) {
    if (!first.has(row.sourceFile)) first.set(row.sourceFile, row.id);
  }
  const out: Record<string, string> = {};
  for (const [path, forms] of candidates) {
    const id = forms.map((f) => first.get(f)).find(Boolean);
    if (id) out[path] = id;
  }
  return out;
}
