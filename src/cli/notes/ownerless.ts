/**
 * Files a tool of an older build wrote into a shared folder with nothing that says for which space: handoffs, and learnings of a
 * trace that is gone. They are closed to everybody and counted. Reads only.
 *
 * `since` (src/indexer/private-since.ts, null: no time that counts): from then on a private space writes into its own folder, so a later
 * file is not one. The name says when it was written, a hand-off's to the minute, a finding's to the day. The file's own time never opens one whose
 * name is from before, or says no time: an editor, a checkout or a sync tool gives it a new one. It can only close one with a later name. A person
 * who has looked and finds a file to be open gives it a name with a date two days ahead: later by every clock, so its old time is not asked.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { isIndexCopy, type IdRow } from '@/indexer/index-copy.ts';
import type { Since } from '@/indexer/private-since.ts';
import { trueToFile } from '@/indexer/true-to-file.ts';
import { wroteIt, type TraceRef } from './traces.ts';

export interface Ownerless { /** The root the file lies under, and its name from there as a `source_file` spells it. */ base: string; file: string; kind: 'handoff' | 'trace' }
const MINUTE = 60_000, HOUR = 60 * MINUTE, HANDOFFS = 'ψ/inbox/handoff', LEARNINGS = 'ψ/memory/learnings';

/**
 * Is the file from before that time, or may it be? A tool names a file by the clock of its server, so the name is read by the clock of this machine,
 * and in UTC, which a server in a container has. Before in one of the two is before. A name that is later in both may still come from a clock
 * further ahead (14 hours at most): there the file's time is asked, but not in a folder that was copied or cloned, where every file has a new one.
 */
function from(base: string, file: string, since: Since | null): boolean {
  if (since === null) return true;
  const [, day, hour, minute] = /^(\d{4}-\d{2}-\d{2})(?:_(\d{2})-(\d{2})(?=[_.]))?/.exec(path.posix.basename(file)) ?? [];
  const read = (zone: '' | 'Z') => Date.parse(`${day}T${hour ?? '00'}:${minute ?? '00'}:00${zone}`), utc = read('Z'), start = Math.min(read(''), utc);
  if (!(hour ? start + MINUTE > since.at : start >= since.at)) return true; // a name without a time, or with one there is not, is no later one
  if (utc - 14 * HOUR > since.at) return false;
  if (!since.dated) return true;
  try { return fs.statSync(path.join(base, file)).mtimeMs < since.at; } catch { return true; }
}

export function ownerlessFiles(sqlite: Database, o: { root: string; vaultRoot?: string | null; traces: Map<string, TraceRef[]> }, since: Since | null): Ownerless[] {
  const names = (dir: string) => { try { return fs.readdirSync(path.join(o.root, dir)).filter((name) => name.endsWith('.md')).map((name) => `${dir}/${name}`); } catch { return []; } };
  const rows = sqlite.query('SELECT id, source_file, tenant_id, created_by FROM oracle_documents WHERE source_file = ?');
  const found: Ownerless[] = [
    ...names(HANDOFFS).map((file) => ({ base: o.root, file, kind: 'handoff' as const })),
    ...(o.vaultRoot && o.vaultRoot !== o.root ? vaultHandoffs(o.vaultRoot) : []),
    ...names(LEARNINGS).filter((file) => /_trace-[^/]*$/.test(file) && !wroteIt(o.traces.get(file), path.join(o.root, file))).map((file) => ({ base: o.root, file, kind: 'trace' as const })),
  ];
  const isTrue = trueToFile(sqlite, (file) => [o.root, o.vaultRoot].flatMap((dir) => (dir ? [path.join(dir, file)] : [])));
  // A tool that wrote a row for the file said whose it is; an index run only read it, and a row can be pointed at a file.
  return found.filter(({ base, file }) => from(base, file, since) && (rows.all(file) as IdRow[]).every((row) => isIndexCopy(row) || !isTrue(row))).sort((a, b) => (a.file < b.file ? -1 : 1));
}

/** `<vault>/<host>/<org>/<repo>/ψ/inbox/handoff`: where the old MCP tool wrote when a vault repo was set. */
function vaultHandoffs(base: string): Ownerless[] {
  return ['', '_universal/', '*/*/*/'].flatMap((project) => [...new Bun.Glob(`${project}${HANDOFFS}/*.md`).scanSync({ cwd: base, onlyFiles: true })]).map((file) => ({ base, file, kind: 'handoff' as const }));
}
