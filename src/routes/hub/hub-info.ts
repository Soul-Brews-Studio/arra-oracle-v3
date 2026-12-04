/** GET /api/federation/hub: hub name and active node count, for `arra discover` (private address, no token). */
import { listNodes } from '../../arra/hub.ts';
import { headSha } from '../../arra/git.ts';
import { failed } from '../arra/guard.ts';
import { route } from '../route.ts';
import { hubVault } from './model.ts';

export default route('GET /api/federation/hub', (app, path) => app.get(path, ({ set }) => {
  try {
    const nodes = listNodes();
    const { name, vault } = hubVault();
    return { ok: true, hub: name, sha: headSha(vault.path), nodes: nodes.filter((n) => n.state === 'active').length };
  } catch (error) { return failed(set, error, 404); }
}, { detail: { tags: ['federation'], summary: 'Hub name and active node count (no token)' } }));
