// /api/health's FTS line: documents vs FTS rows. Two COUNT(*) over 524k rows took 9.5 s on the server thread on a
// cold start (2026-12-07), and the Studio polls /api/health, so they run on the count worker and are kept a minute.
// The first call after a start answers `counting: true` instead of waiting.
import { backgroundCached, countOnWorker } from './background-count.ts';
import { countFtsRows, type FtsCounts } from './fts-counts-core.ts';
import { sqlite } from './index.ts';

export type { FtsCounts };

const TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: FtsCounts; refreshing?: boolean }>();

export function cachedFtsCounts(now = Date.now()): FtsCounts {
  return backgroundCached({
    cache, key: sqlite.filename, ttlMs: TTL_MS, now, sqlite,
    pending: { documents: 0, indexed: 0, counting: true },
    countHere: () => countFtsRows(sqlite),
    countThere: () => countOnWorker<FtsCounts>('ftsCounts', sqlite),
  });
}
