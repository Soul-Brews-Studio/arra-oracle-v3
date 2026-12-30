/**
 * `host.documents.put` with `supersedes` (SDK 0.3.0, #3374): a later version of a plugin's document arrives as a NEW document
 * that supersedes the old one; nothing is deleted. The old rows (every chunk) get `superseded_by` = the new one, a
 * `supersede_log` row each (actor `plugin:<name>`) and `core:document-superseded` is announced, as runSupersede does.
 * Ownership is checked BEFORE any write: the target must be this plugin's own document (source_file AND created_by) in the
 * ACTIVE space. Everything is a bound parameter (the audit_log observer keeps SQL text). The 0032 trigger also rejects a cycle
 * and a successor in another tenant.
 */
import { pluginDocId, pluginSourceFile } from './documents-put.ts';
import { announceCoreEvent } from './events.ts';
import type { HostPutDoc } from './types.ts';
import type { Database } from 'bun:sqlite';
import { isPrivateSpace, PRIVATE_IN_LOG } from '@/middleware/private-spaces.ts';

interface OldRow { id: string; type: string | null; source_file: string; project: string | null; created_by: string | null; superseded_by: string | null }
const ROWS = 'SELECT id, type, source_file, project, created_by, superseded_by FROM oracle_documents WHERE source_file = ? AND tenant_id = ? ORDER BY id';
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:#-]{0,159}$/;

/** Shape checks that need no database: field types, no two docs superseding one id, no cycle among the call's own edges. */
export function checkSupersedeFields(docs: HostPutDoc[], at: (i: number) => string): void {
  const taken = new Set<string>();
  const edge = new Map<string, string>();
  docs.forEach((d, i) => {
    if (d.supersedeReason !== undefined && (typeof d.supersedeReason !== 'string' || d.supersedeReason.length > 500)) throw new Error(`${at(i)}: supersedeReason must be text of up to 500 characters`);
    if (d.supersedes === undefined) return;
    if (typeof d.supersedes !== 'string' || !ID_RE.test(d.supersedes)) throw new Error(`${at(i)}: supersedes must match ${ID_RE}`);
    if (d.supersedes === d.id) throw new Error(`${at(i)}: a document cannot supersede itself`);
    if (taken.has(d.supersedes)) throw new Error(`${at(i)}: ${d.supersedes} is superseded by two documents in this call`);
    taken.add(d.supersedes);
    edge.set(d.id, d.supersedes);
  });
  for (const start of edge.keys()) {
    for (let cursor = edge.get(start), hops = 0; cursor !== undefined; cursor = edge.get(cursor), hops++) {
      if (cursor === start || hops > edge.size) throw new Error(`host.documents.put: the supersedes edges of this call form a cycle at ${start}`);
    }
  }
}

/** Throws before any write when a target outside the call is not this plugin's own document in this space, or is superseded by another. */
export function preflightSupersedes(sqlite: Database, plugin: string, docs: HostPutDoc[], tenant: string): void {
  const inCall = new Set(docs.map((d) => d.id));
  const rows = sqlite.query<OldRow, [string, string]>(ROWS);
  for (const d of docs) {
    const s = d.supersedes;
    if (s === undefined) continue;
    const old = rows.all(pluginSourceFile(plugin, s), tenant);
    if (inCall.has(s) && old.length === 0) continue; // a new document of this very call: nothing stored to check
    if (old.length === 0) throw new Error(`supersedes ${s}: no document of plugin ${plugin} with that id in this space`);
    if (old.some((r) => r.created_by !== `plugin:${plugin}`)) throw new Error(`supersedes ${s}: not a document of plugin ${plugin}`);
    const mine = new Set([pluginDocId(plugin, d.id), `${pluginDocId(plugin, d.id)}__chunk_0`]);
    const other = old.find((r) => r.superseded_by !== null && !mine.has(r.superseded_by));
    if (other) throw new Error(`${s} is already superseded by ${other.superseded_by}; supersede that one`);
  }
}

/** Ids of the call's own documents that are already superseded: the put never rewrites them. */
export function alreadySuperseded(sqlite: Database, plugin: string, docs: HostPutDoc[], tenant: string): Set<string> {
  const rows = sqlite.query<OldRow, [string, string]>(ROWS);
  return new Set(docs.filter((d) => rows.all(pluginSourceFile(plugin, d.id), tenant).some((r) => r.superseded_by !== null)).map((d) => d.id));
}

/** After the store: mark each target's rows. A failure of one goes to errors; a re-run finds the rows already pointing at the successor. */
export function applySupersedes(sqlite: Database, plugin: string, docs: HostPutDoc[], tenant: string, errors: string[]): string[] {
  const rows = sqlite.query<OldRow, [string, string]>(ROWS);
  const exists = sqlite.query<{ id: string }, [string, string]>('SELECT id FROM oracle_documents WHERE id = ? AND tenant_id = ?');
  const mark = sqlite.query('UPDATE oracle_documents SET superseded_by = ?, superseded_at = ?, superseded_reason = ? WHERE id = ? AND tenant_id = ? AND created_by = ? AND superseded_by IS NULL');
  const log = sqlite.query('INSERT INTO supersede_log (old_path, old_id, old_type, new_path, new_id, reason, superseded_at, superseded_by, project) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const owner = `plugin:${plugin}`;
  const done: string[] = [];
  const events: Array<{ oldId: string; newId: string; reason: string | null }> = [];
  for (const d of docs) {
    if (d.supersedes === undefined) continue;
    const base = pluginDocId(plugin, d.id);
    const newId = exists.get(base, tenant) ? base : `${base}__chunk_0`;
    const reason = d.supersedeReason ?? null;
    try {
      sqlite.transaction(() => {
        const now = Date.now();
        if (!exists.get(newId, tenant)) throw new Error(`successor ${newId} was not stored`);
        for (const old of rows.all(pluginSourceFile(plugin, d.supersedes!), tenant)) {
          if (old.created_by !== owner || old.superseded_by !== null) continue; // already pointing at this successor, or not ours
          const changed = mark.run(newId, now, reason, old.id, tenant, owner).changes;
          if (changed !== 1) continue;
          log.run(...(isPrivateSpace(tenant) ? [PRIVATE_IN_LOG, null, old.type, null, null, null, now, owner, null] : [old.source_file, old.id, old.type, pluginSourceFile(plugin, d.id), newId, reason, now, owner, old.project]));
          done.push(old.id);
          events.push({ oldId: old.id, newId, reason });
        }
      }).immediate();
    } catch (error) { errors.push(`failed to supersede ${d.supersedes}: ${error instanceof Error ? error.message : String(error)}`); }
  }
  for (const e of events) announceCoreEvent('core:document-superseded', e);
  return done;
}
