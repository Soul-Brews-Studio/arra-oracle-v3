/** GET /api/arra/status: this arra (data dir, docs per source, vaults, hubs, embedder, snapshots). Counts come from the
 *  count worker and git runs async, so the Hub page's status call never holds the server thread (150 ms-3.6 s seen). */
import fs from 'fs';
import { sqlite } from '../../db/index.ts';
import { sourceInventory } from '../../db/cached-inventory.ts';
import { buildStatus } from '../../arra/status.ts';
import { vaultGit } from '../../arra/git.ts';
import { dataDir, readConfig } from '../../arra/state.ts';
import { currentTenantId } from '../../middleware/tenant.ts';
import { route } from '../route.ts';

export default route('GET /api/arra/status', (app, path) => app.get(path, async () => {
  const dir = dataDir();
  const vaults = (readConfig(dir)?.vaults ?? []).filter((v) => fs.existsSync(v.path));
  const [bySource, ...gits] = await Promise.all([sourceInventory(currentTenantId() ?? 'default'), ...vaults.map((v) => vaultGit(v.path))]);
  return buildStatus(sqlite, dir, { bySource, git: new Map(vaults.map((v, i) => [v.path, gits[i]])) });
}, {
  detail: { tags: ['arra'], summary: 'This arra: data dir, docs per source, vaults, hubs, embedder, snapshots' },
}));
