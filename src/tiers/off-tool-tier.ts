/** Is `key` a switched-off tier that brings a tool (#3432)? Switching it on publishes that tool to every space's agents. */
import { loadTiers } from './store.ts';

/** A database that cannot be read counts as yes: the caller asking is not the owner. */
export function isOffToolTier(key: unknown): boolean {
  try {
    const { getSetting } = require('../db/index.ts') as typeof import('../db/index.ts');
    return loadTiers(getSetting).some((tier) => tier.key === key && !tier.enabled && !!tier.tool);
  } catch {
    return true;
  }
}
