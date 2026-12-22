import { getVectorStoreConfigByModel, type VectorStoreConfig } from './factory.ts';
import { localNativeVectorDisabledReason, localVectorIndexMissingReason } from './cpu-capabilities.ts';

export type VectorMode = 'embedded' | 'disabled';

export interface VectorRuntimeStatus {
  vectorMode: VectorMode;
  vectorDisabledReason?: string;
}

export interface VectorRuntimeStatusOptions {
  localConfig?: VectorStoreConfig;
}

/**
 * Report how the core server is wired to vector search.
 *
 * This is intentionally observability-only: search handlers keep FTS5 available
 * as the always-on floor even when this reports disabled vector mode.
 */
export function getVectorRuntimeStatus(options: VectorRuntimeStatusOptions = {}): VectorRuntimeStatus {
  const cfg = options.localConfig || getVectorStoreConfigByModel(undefined);
  const disabledReason = localNativeVectorDisabledReason(cfg.type);
  if (disabledReason) return { vectorMode: 'disabled', vectorDisabledReason: disabledReason };

  const indexMissingReason = localVectorIndexMissingReason(cfg);
  if (indexMissingReason) return { vectorMode: 'disabled', vectorDisabledReason: indexMissingReason };

  return { vectorMode: 'embedded' };
}
