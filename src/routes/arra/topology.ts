/** GET /api/arra/topology — live hub topology for the hub UI's Topology tab (#3110). Owner only. */

import fs from 'fs';
import { sqlite } from '../../db/index.ts';
import { sourceInventory } from '../../db/cached-inventory.ts';
import { buildTopology } from '../../arra/topology.ts';
import { vaultGit } from '../../arra/git.ts';
import { dataDir, readConfig } from '../../arra/state.ts';
import { currentTenantId } from '../../middleware/tenant.ts';
import { route } from '../route.ts';
import { failed } from './guard.ts';

function portOf(request: Request): number | null {
  const fromUrl = Number(new URL(request.url).port);
  if (fromUrl) return fromUrl;
  const env = Number(process.env.ORACLE_PORT);
  return env || null;
}

export default route('GET /api/arra/topology', (app, path) => app.get(path, async ({ request, set }) => {
  try {
    // Counts from the count worker and git spawned async: the hub's Topology tab polls this, and the sync versions
    // held the server thread for every other request meanwhile.
    const vault = readConfig(dataDir())?.vaults[0];
    const [counts, g] = await Promise.all([
      sourceInventory(currentTenantId() ?? 'default'),
      vault && fs.existsSync(vault.path) ? vaultGit(vault.path) : Promise.resolve(null),
    ]);
    const truth = vault ? (g ? { name: vault.name, ...g } : { name: vault.name, sha: null, dirty: null, committedAt: null }) : null;
    return buildTopology(sqlite, { port: portOf(request), live: { counts, truth } });
  } catch (error) { return failed(set, error); }
}, { detail: { tags: ['arra'], summary: 'Hub topology: vault (truth), hub, nodes with state, door refusals, Ossie export status' } }));
