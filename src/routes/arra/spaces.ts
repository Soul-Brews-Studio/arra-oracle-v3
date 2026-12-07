/** GET /api/arra/spaces — the Studio header's space switcher (#3110). Owner only. */
import { sqlite } from '../../db/index.ts';
import { sourceInventory } from '../../db/cached-inventory.ts';
import { listSpaces } from '../../arra/space.ts';
import { currentTenantId } from '../../middleware/tenant.ts';
import { route } from '../route.ts';
import { failed } from './guard.ts';

// The header asks on every page load. Counting the documents per space here walked every live document on the server
// thread (1-3 s on a 524k-document index), and the header's 2 s ping timed out behind it and showed "offline"
// (2026-12-07). The counts come from the count worker.
export default route('GET /api/arra/spaces', (app, path) => app.get(path, async ({ set }) => {
  try { return { ok: true, spaces: listSpaces(sqlite, undefined, await sourceInventory(currentTenantId() ?? 'default')) }; }
  catch (error) { return failed(set, error); }
}, { detail: { tags: ['arra'], summary: 'Spaces to switch between: this machine, the hub it owns, hubs it joined (with doc counts)' } }));
