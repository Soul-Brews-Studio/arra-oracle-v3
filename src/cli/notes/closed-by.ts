/** Which private space closes how much, by the rule that does it: a wave of closings out of one space shows as a number. Reads only. */
import type { Database } from 'bun:sqlite';
import { findClosed, spaceIn } from '@/indexer/find-closed.ts';
import { indexedByRuns, namedByPrivateTools, onPrivateGround } from '@/indexer/first-indexed.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { tracesNaming } from './traces.ts';

export interface ClosedBy {
  /** '' when nothing says for certain which space it is. */
  space: string;
  /** Files (names) closed to everybody but that space, and those of them another space has a row on. */
  files: number; others: number;
  /** Of `files`: a tool of the space has a row on it, an index run for the space read it, it lies in the space's folder or project; the rest by a trace, the id or the words. */
  tools: number; runs: number; ground: number; rest: number;
}

export function closedBy(sqlite: Database, o: { root: string; vaultRoot?: string | null }): ClosedBy[] {
  const closed = findClosed(sqlite, o.root, o.vaultRoot), ask = { ...o, traces: tracesNaming(sqlite) };
  const [tools, runs, ground] = [namedByPrivateTools(sqlite, ask), indexedByRuns(sqlite, ask).closed, onPrivateGround(sqlite, ask)].map((list) => new Set(list.map(({ file }) => file)));
  const out = new Map<string, ClosedBy>([...privateSpaces()].sort().concat('').map((space) => [space, { space, files: 0, others: 0, tools: 0, runs: 0, ground: 0, rest: 0 }]));
  const spaces = sqlite.query("SELECT DISTINCT lower(COALESCE(tenant_id, 'default')) AS space FROM oracle_documents WHERE source_file = ?");
  for (const [file, by] of Object.entries(closed.files)) {
    const space = spaceIn(by), count = out.get(space)!;
    count.files += 1;
    if ((spaces.all(file) as Array<{ space: string }>).some((row) => row.space !== space)) count.others += 1;
    count[tools!.has(file) ? 'tools' : ground!.has(file) ? 'ground' : runs!.has(file) ? 'runs' : 'rest'] += 1;
  }
  return [...out.values()];
}
