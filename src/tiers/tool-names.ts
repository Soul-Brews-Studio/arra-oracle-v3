/** The names of the tools the tier list brings right now (#3432), for the tool switch: one may be switched off by name. */
import { tierTools, tierToolName } from './tools.ts';
import { loadTiers } from './store.ts';

/** Asked only for a name that is no core tool: the database is loaded on that path alone, and one that cannot be read names none. */
export function currentTierToolNames(): Set<string> {
  try {
    const { getSetting } = require('../db/index.ts') as typeof import('../db/index.ts');
    return new Set(tierTools(loadTiers(getSetting)).map((tier) => tierToolName(tier.tool.verb)));
  } catch {
    return new Set();
  }
}
