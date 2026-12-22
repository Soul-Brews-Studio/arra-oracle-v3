/**
 * What happens to the vectors of removed notes (#3456). A `notes` command never opens a vector store: vector_index_manifest says
 * which vectors exist. The next `index-model <model>` run deletes those recorded under the plain model key. A run of a named
 * space (`<model>#space:<id>`) prunes nothing, so a vector recorded only there goes with a full rebuild.
 */
import type { Database } from 'bun:sqlite';
import { hasTable } from '@/indexer/remove-documents.ts';
import type { Log, Picker } from './counts.ts';

export interface VectorsLeft { nextRun: number; rebuildOnly: number }

export function vectorsLeft(sqlite: Database, pick: Picker): VectorsLeft {
  if (!hasTable(sqlite, 'vector_index_manifest')) return { nextRun: 0, rebuildOnly: 0 };
  // An entity vector is stored as <note id>:entity:<name>.
  const note = "CASE WHEN instr(m.chunk_id, ':entity:') > 0 THEN substr(m.chunk_id, 1, instr(m.chunk_id, ':entity:') - 1) ELSE m.chunk_id END";
  const rows = sqlite.query(`SELECT model_key AS model, chunk_id AS chunk FROM vector_index_manifest m WHERE ${pick.sql(`(${note})`)}`).all(...pick.params) as Array<{ model: string; chunk: string }>;
  const plain = new Set(rows.filter((row) => !row.model.includes('#')).map((row) => `${row.model}\n${row.chunk}`));
  const named = new Set(rows.filter((row) => row.model.includes('#')).map((row) => `${row.model.slice(0, row.model.indexOf('#'))}\n${row.chunk}`));
  return { nextRun: plain.size, rebuildOnly: [...named].filter((key) => !plain.has(key)).length };
}

export function printVectors(left: VectorsLeft, copiesBack: number, log: Log): void {
  log(`vectors: ${left.nextRun + left.rebuildOnly} of these notes; this command does not touch the vector store`);
  if (left.nextRun > 0) log(`  ${left.nextRun} go with the next run of: bun src/scripts/index-model.ts <model>`);
  if (left.rebuildOnly > 0) log(`  ${left.rebuildOnly} were stored by a named space's own run; only a full rebuild removes them: bun src/scripts/index-model.ts <model> --force`);
  if (copiesBack > 0) log(`  ${copiesBack} copies that go live again need that run too: they have no vector yet`);
  log(left.nextRun + left.rebuildOnly + copiesBack > 0 ? '  a vector run is needed' : '  no vector run is needed');
}
