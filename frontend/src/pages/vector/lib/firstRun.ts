// First-run wizard logic: backend resolution, step copy, the "setup done" flag.
import { DEFAULT_ENGINE, type VectorConfig, type VectorConfigRow } from './config';
import type { VectorStatsResponse } from './types';

export const FIRST_RUN_STEPS = ['Welcome', 'Backend', 'Vault + index', 'Done'] as const;
export type FirstRunStep = 0 | 1 | 2 | 3;
export const FIRST_RUN_COMPLETE_KEY = 'arra-oracle-setup-complete';
const DEFAULT_COLLECTION = { key: 'bge-m3', collection: 'oracle_knowledge_bge_m3' };

export type FirstRunResolution = {
  engine: string;
  source: string;
  returningUser: boolean;
  count: number;
  key: string;
  collection: string;
};

export function primaryRow(rows: VectorConfigRow[]): VectorConfigRow | null {
  return rows.find((r) => r.primary) ?? rows[0] ?? null;
}

export function indexedCount(stats: VectorStatsResponse | null, rows: VectorConfigRow[]): number {
  return stats?.vector?.count ?? rows.reduce((sum, r) => sum + (r.count ?? 0), 0);
}

/** Saved config wins; a fresh install falls back to the local default engine. */
export function resolveFirstRun(config: VectorConfig | null, rows: VectorConfigRow[], stats: VectorStatsResponse | null): FirstRunResolution {
  const primary = primaryRow(rows);
  const count = indexedCount(stats, rows);
  const saved = config?.source === 'file';
  return {
    engine: config?.resolutionEngine ?? primary?.adapter ?? config?.engine ?? DEFAULT_ENGINE,
    source: config?.resolutionSource ?? (saved ? 'saved config' : 'first-run default'),
    returningUser: saved || count > 0,
    count,
    key: primary?.key ?? DEFAULT_COLLECTION.key,
    collection: primary?.collection ?? DEFAULT_COLLECTION.collection,
  };
}

export function firstRunCopy(step: FirstRunStep, r: FirstRunResolution): string {
  const firstRun = !r.returningUser && r.count === 0;
  if (step === 0) {
    return firstRun
      ? `No provider prompt: ${r.engine} is selected automatically; build the first index when ready.`
      : `Existing backend detected (${r.engine}); this wizard is optional.`;
  }
  if (step === 1) return `Resolved ${r.engine} from ${r.source}; returning users keep saved backend choices.`;
  if (step === 2) return `Review ${r.collection} and the estimated cost before indexing.`;
  return 'Indexing has started. The Index tab shows live progress and completion state.';
}

export function firstRunReadiness(rows: VectorConfigRow[]): string {
  if (!rows.length) return 'No collections loaded yet.';
  const healthy = rows.filter((r) => r.health?.ok).length;
  const primary = primaryRow(rows);
  return `${rows.length} collections · ${healthy}/${rows.length} healthy · first index ${primary?.key ?? 'none'}`;
}

function store(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readFirstRunComplete(storage: Pick<Storage, 'getItem'> | null = store()): boolean {
  try {
    const value = storage?.getItem(FIRST_RUN_COMPLETE_KEY);
    return value === '1' || value === 'true';
  } catch {
    return false;
  }
}

export function writeFirstRunComplete(done: boolean, storage: Pick<Storage, 'setItem' | 'removeItem'> | null = store()): void {
  try {
    if (done) storage?.setItem(FIRST_RUN_COMPLETE_KEY, '1');
    else storage?.removeItem(FIRST_RUN_COMPLETE_KEY);
  } catch {
    /* storage may be blocked (private mode); the flag is a convenience only */
  }
}
