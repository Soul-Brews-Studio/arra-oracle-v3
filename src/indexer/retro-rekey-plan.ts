/**
 * Which old-shape retro rows a new-shape retro row replaces (Cluster A, PR2).
 *
 * Until #3266 a retro id was retro_<basename>_<i>[__chunk_<n>]; it is now retro_<project-first path>_<i>[__chunk_<n>].
 * A new row therefore sits beside the old row of the same file. This file only PLANS: it reads, it never writes.
 *
 * An old row is a match when all of these hold (anything else stays live):
 * - its id is exactly the old shape of the new id (same basename, section and chunk numbering);
 * - same tenant, written by the indexer (created_by 'indexer' or NULL), and not superseded yet;
 * - the same file: same path from the ψ/ on, and the same project-first prefix (host/org/repo, lowercased).
 *   The prefix is the old row's source_file prefix, else its project column; for the new row, its source_file
 *   prefix, else the one in its id. A basename shared by two vaults left ONE old row, written by the last vault:
 *   only that vault's file passes this check, the other gets no old row to replace.
 * Chunk i goes to chunk i (an unchunked section is chunk 0). With no counterpart the successor is the first chunk
 * of the same section, else the first chunk of the file.
 */
import type { Database } from 'bun:sqlite';

export interface RekeyCandidate { id: string; sourceFile: string; tenantId: string }
export type RekeyKind = 'chunk' | 'section' | 'file';
export interface RekeyPlan { oldId: string; successorId: string; tenantId: string; oldProject: string | null; kind: RekeyKind }

const NEW_ID = /^retro_(.+?)_(\d+)(?:__chunk_(\d+))?$/;
const PREFIX_TAIL = /(?:^|\/)((?:github\.com|gitlab\.com|bitbucket\.org)\/[^/]+\/[^/]+)\/(\u03c8\/.+)$/;
const PSI_TAIL = /(?:^|\/)(\u03c8\/.+)$/;
const PROJECT_PREFIX = /^(?:github\.com|gitlab\.com|bitbucket\.org)\/[^/]+\/[^/]+$/;
const SLICE = 200;

const norm = (p: string) => p.split('\\').join('/').normalize('NFC').replace(/\.md$/, '');

/** The project-first prefix (lowercased, or null) and the path from the ψ/ on. */
function locate(path: string): { prefix: string | null; tail: string } {
  const p = norm(path);
  const withPrefix = p.match(PREFIX_TAIL);
  if (withPrefix) return { prefix: withPrefix[1].toLowerCase(), tail: withPrefix[2] };
  return { prefix: null, tail: p.match(PSI_TAIL)?.[1] ?? p };
}

export interface ParsedRetroId { key: string; section: number; chunk: number; tenantPrefix: string }

/** A new-shape retro id (its key holds a "/"); null for an old-shape id or anything else. */
export function parseNewRetroId(id: string, tenantId: string): ParsedRetroId | null {
  const tenantPrefix = tenantId !== 'default' && id.startsWith(`${tenantId}:`) ? `${tenantId}:` : '';
  const m = id.slice(tenantPrefix.length).match(NEW_ID);
  if (!m || !m[1].includes('/')) return null;
  return { key: m[1], section: Number(m[2]), chunk: m[3] === undefined ? 0 : Number(m[3]), tenantPrefix };
}

interface Entry { id: string; section: number; chunk: number }
interface FileGroup { tenantId: string; tenantPrefix: string; key: string; sourceFile: string; entries: Entry[] }

const order = (a: Entry, b: Entry) => a.section - b.section || a.chunk - b.chunk;

function groupByFile(candidates: RekeyCandidate[]): FileGroup[] {
  const groups = new Map<string, FileGroup>();
  for (const c of candidates) {
    const p = parseNewRetroId(c.id, c.tenantId);
    if (!p) continue;
    const at = `${c.tenantId}\0${p.key}`;
    const group = groups.get(at) ?? { tenantId: c.tenantId, tenantPrefix: p.tenantPrefix, key: p.key, sourceFile: c.sourceFile, entries: [] };
    group.entries.push({ id: c.id, section: p.section, chunk: p.chunk });
    groups.set(at, group);
  }
  return [...groups.values()];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function successorFor(entries: Entry[], section: number, chunk: number): { id: string; kind: RekeyKind } {
  const exact = entries.find((e) => e.section === section && e.chunk === chunk);
  if (exact) return { id: exact.id, kind: 'chunk' };
  const sameSection = entries.filter((e) => e.section === section).sort(order)[0];
  if (sameSection) return { id: sameSection.id, kind: 'section' };
  return { id: [...entries].sort(order)[0].id, kind: 'file' };
}

/** Plans for the new-shape retro rows in `candidates` (all the chunks of a file must be in the list together). */
export async function planRekeys(sqlite: Database, candidates: RekeyCandidate[], yieldTurn?: () => Promise<void>): Promise<RekeyPlan[]> {
  // id is the primary key: a range over the old-shape prefix uses it (LIKE would not, it ignores case).
  const oldRows = sqlite.prepare(
    `SELECT id, source_file, project FROM oracle_documents WHERE id >= ? AND id < ? AND tenant_id = ?
     AND superseded_by IS NULL AND superseded_at IS NULL AND (created_by = 'indexer' OR created_by IS NULL)`,
  );
  const plans: RekeyPlan[] = [];
  const groups = groupByFile(candidates);
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    const base = `${group.tenantPrefix}retro_${group.key.split('/').pop()}_`;
    const shape = new RegExp(`^${escapeRe(base)}(\\d+)(?:__chunk_(\\d+))?$`);
    const file = locate(group.sourceFile);
    const filePrefix = file.prefix ?? group.key.match(PREFIX_TAIL)?.[1].toLowerCase() ?? null;
    const rows = oldRows.all(base, `${base.slice(0, -1)}\``, group.tenantId) as Array<{ id: string; source_file: string; project: string | null }>;
    for (const row of rows) {
      const m = row.id.match(shape);
      if (!m) continue;
      const old = locate(row.source_file);
      const project = row.project?.toLowerCase() ?? null;
      const oldPrefix = old.prefix ?? (project && PROJECT_PREFIX.test(project) ? project : null);
      if (old.tail !== file.tail || oldPrefix !== filePrefix) continue;
      const to = successorFor(group.entries, Number(m[1]), m[2] === undefined ? 0 : Number(m[2]));
      plans.push({ oldId: row.id, successorId: to.id, tenantId: group.tenantId, oldProject: row.project, kind: to.kind });
    }
    if (yieldTurn && (g + 1) % SLICE === 0) await yieldTurn();
  }
  return plans;
}
