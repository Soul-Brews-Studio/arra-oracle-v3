/**
 * Fake collections for `model=multi` (#3176): a real vector-server.json in a temp data dir (so config, enabled flags and
 * the primary are the real ones) with `ensureVectorStoreConnected` swapped for stores that return canned rows.
 *
 * gemma-ane (primary) scores low (distances 0.5-0.7), bge-m3 scores high (0.05-0.15): raw scores say "bge-m3 first",
 * ranks say otherwise. `blank` has rows=0, `down` throws on connect, `off` is disabled and must never be asked.
 */
import { mock } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as realFactory from '@/vector/factory.ts';

type Rows = Array<[id: string, distance: number]>;
export const GEMMA: Rows = [['a', 0.5], ['b', 0.6], ['c', 0.7]];
export const BGE: Rows = [['d', 0.05], ['a', 0.1], ['e', 0.15]];

export function setupMultiFixture(): { asked: string[]; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'multi-fixture-'));
  const lance = path.join(dir, 'lancedb');
  const collection = (name: string, extra: object = {}) => ({
    collection: name, model: name, provider: 'ollama', adapter: 'lancedb', dataPath: lance,
    embedder: { backend: 'ollama', model: name }, enabled: true, ...extra,
  });
  const names = { 'gemma-ane': 'col_gemma', 'bge-m3': 'col_bge', blank: 'col_blank', down: 'col_down', off: 'col_off' };
  for (const name of Object.values(names)) fs.mkdirSync(path.join(lance, `${name}.lance`), { recursive: true });
  fs.writeFileSync(path.join(dir, 'vector-server.json'), JSON.stringify({
    version: '1.0', enabled: true, host: '127.0.0.1', port: 8081, dataPath: lance, embeddingEndpoint: '',
    collections: {
      'bge-m3': collection(names['bge-m3']),
      'gemma-ane': collection(names['gemma-ane'], { primary: true }),
      blank: collection(names.blank),
      down: collection(names.down),
      off: collection(names.off, { enabled: false }),
    },
  }));
  process.env.ORACLE_DATA_DIR = dir;
  process.env.ORACLE_DB_PATH = path.join(dir, 'oracle.db');
  process.env.ORACLE_VECTOR_ENABLED = '1';
  process.env.ORACLE_DISABLE_LOCAL_VECTOR = 'false';

  const asked: string[] = [];
  const rows: Record<string, Rows> = { 'gemma-ane': GEMMA, 'bge-m3': BGE, blank: [] };
  mock.module('@/vector/factory.ts', () => ({
    ...realFactory,
    ensureVectorStoreConnected: async (key?: string) => {
      asked.push(String(key));
      if (key === 'down') throw new Error('connection refused');
      const hit = rows[key ?? 'gemma-ane'] ?? [];
      return {
        query: async () => ({
          ids: hit.map(([id]) => id), distances: hit.map(([, d]) => d),
          documents: hit.map(([id]) => `text of ${id}`), metadatas: hit.map(([id]) => ({ type: 'learning', source_file: `${id}.md` })),
        }),
        getStats: async () => ({ count: hit.length }),
      };
    },
  }));
  return { asked, dir };
}
