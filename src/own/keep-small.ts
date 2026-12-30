/**
 * The store of the vectors keeps what every change left: a small file for each portion, and the versions of before. Merging writes the whole store anew, so
 * it is never done for a question. It is done when much has gathered: at the end of a typed `arra`, of a reading, and in the pauses of an agent's process.
 *
 * Merging leaves the old store beside the new one, a second big copy. A question of another process may be reading it at that moment and would find its files
 * gone, so there is a pause before it goes. Whoever is stopped in between leaves the second copy, and that is a need too, for the next one.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ORACLE_DATA_DIR } from '@/config.ts';
import { loadVectorConfig } from '@/vector/config.ts';
import { getEmbeddingModels } from '@/vector/factory.ts';
import { quietly } from './app.ts';
import { keyOf } from './meaning.ts';
import { inTurn } from './up-to-date.ts';

const MB = 1024 * 1024;
/** `parts`: the small files in use, or the versions, whichever are more: a note that changes all day leaves a version each time and one file. */
interface Lying { parts: number; rows: number; gone: number; bytes: number; onDisk: number }
type Table = Awaited<ReturnType<Awaited<ReturnType<typeof import('@lancedb/lancedb')['connect']>>['openTable']>>;

const sizeOf = (dir: string): number => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .reduce((sum, one) => sum + (one.isFile() ? fs.statSync(path.join(one.parentPath, one.name), { throwIfNoEntry: false })?.size ?? 0 : 0), 0);

async function whatLies(table: Table, dir: string): Promise<Lying> {
  const { numRows, totalBytes, fragmentStats: { numFragments, lengths } } = await table.stats();
  const written = Math.max(numRows, Math.round(lengths.mean * numFragments)); // those that are deleted still stand in their file
  const versions = fs.readdirSync(path.join(dir, '_versions')).length;
  return { parts: Math.max(numFragments, versions), rows: numRows, gone: written - numRows, bytes: totalBytes, onDisk: sizeOf(dir) };
}
/** `parts`: so many of them are too many. A tenth of the notes gone, or a second copy, is a need at any time. */
export const isMuch = ({ parts, rows, gone, bytes, onDisk }: Lying, most: number): boolean =>
  parts > most || gone * 9 > rows || onDisk > bytes * 1.2 + 8 * MB;

const hasRoom = (dir: string, bytes: number): boolean => { const { bavail, bsize } = fs.statfsSync(dir); return bavail * bsize > bytes * 1.5 + 20 * MB; };

/** `most`: see `isMuch`. `pause`: ms for the questions that are reading just now; 0 where nobody else can. It never fails: what was typed is done already. */
export async function keepSmall({ most = 32, pause = 2000 }: { most?: number; pause?: number } = {}): Promise<void> {
  const key = keyOf(loadVectorConfig()), store = path.join(ORACLE_DATA_DIR, 'lancedb'), name = key && getEmbeddingModels()[key]?.collection;
  const dir = path.join(store, `${name}.lance`);
  if (!name || !fs.existsSync(dir)) return;
  await quietly(async () => {
    let close = () => {};
    try {
      const db = await (await import('@lancedb/lancedb')).connect(store);
      close = () => db.close();
      const table = await db.openTable(name), lies = await whatLies(table, dir);
      if (!isMuch(lies, most) || !hasRoom(dir, lies.bytes)) return;
      if (!await inTurn(() => table.optimize(), 0)) return; // somebody else changes it just now
      if (pause) await Bun.sleep(pause);
      await inTurn(async () => { await table.checkoutLatest(); await table.optimize({ cleanupOlderThan: new Date() }); }, 1500);
    } catch (error) {
      console.warn('[own arra] the vectors stay as large as they are until the next look:', error instanceof Error ? error.message : error);
    } finally { close(); }
  });
}
