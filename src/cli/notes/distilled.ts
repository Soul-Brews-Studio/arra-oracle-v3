/**
 * Notes an older build distilled from a private space's trace: it stored them in the default space, row and file. The trace
 * says so (`trace_log.distilled_to_id`). Such a note is handed to the trace's space, unless something speaks against it.
 */
import type { Database } from 'bun:sqlite';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { SLACK_MS } from '@/indexer/file-evidence.ts';
import { storedBefore } from '@/indexer/note-words.ts';
import { ROW, type Row } from './evidence.ts';

type Trace = { trace_id: string; tenant_id: string | null; created_at: number; distilled_at: number | null };
export interface Distilled { /** To hand over, by the space of the trace. */ give: Array<{ space: string; row: Row }>; /** Ids left in place: whose they are is not certain. */ unsure: string[] }

export const hasTable = (sqlite: Database, name: string) => sqlite.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== null;

export function planDistilled(sqlite: Database, root?: string): Distilled {
  const out: Distilled = { give: [], unsure: [] };
  if (!hasTable(sqlite, 'trace_log')) return out;
  const hidden = privateSpaces();
  const rows = sqlite.query(`SELECT DISTINCT ${ROW.split(', ').map((c) => `d.${c}`).join(', ')} FROM trace_log t JOIN oracle_documents d ON d.id = t.distilled_to_id ORDER BY d.id`).all() as Row[];
  const traces = sqlite.query('SELECT trace_id, tenant_id, created_at, distilled_at FROM trace_log WHERE distilled_to_id = ?');
  for (const row of rows) {
    const from = traces.all(row.id) as Trace[];
    const spaces = new Set(from.map((trace) => (trace.tenant_id ?? '').toLowerCase()));
    const owner = [...hidden].find((space) => spaces.has(space));
    if (!owner || (row.tenant_id ?? 'default').toLowerCase() === owner) continue;
    // The note was made by the distill, so it is not older than the trace, and the trace was marked when it was stored.
    const made = from.some((trace) => row.created_at >= trace.created_at - SLACK_MS && (trace.distilled_at === null || Math.abs(trace.distilled_at - row.created_at) < SLACK_MS));
    if (spaces.size === 1 && made && (row.tenant_id ?? 'default').toLowerCase() === 'default') out.give.push({ space: owner, row });
    else out.unsure.push(row.id);
  }
  // Distilled, says the learn log, from a trace that is gone or names no space: nobody can say whose it is. Only for notes from before the private spaces had folders of their own:
  // since then a distill stores in the space of its trace, and `source` is a word any caller may write.
  if (hidden.size > 0 && hasTable(sqlite, 'learn_log')) {
    const lost = sqlite.query(`SELECT DISTINCT l.document_id AS id, l.created_at AS at FROM learn_log l JOIN oracle_documents d ON d.id = l.document_id
      LEFT JOIN trace_log t ON t.trace_id = trim(substr(l.source, 17))
      WHERE l.source LIKE 'Trace awakening %' AND COALESCE(d.tenant_id, 'default') = 'default' AND (t.trace_id IS NULL OR COALESCE(t.tenant_id, '') = '') ORDER BY 1`).all() as Array<{ id: string; at: number }>, isOld = storedBefore(sqlite, root);
    out.unsure.push(...new Set(lost.filter(({ at }) => isOld(at)).map(({ id }) => id).filter((id) => !out.unsure.includes(id))));
  }
  return out;
}
