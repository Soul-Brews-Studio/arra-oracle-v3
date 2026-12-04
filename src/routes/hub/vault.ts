/** GET /api/federation/vault: the hub vault's markdown + commit, for arra sync (node token). */
import { headSha } from '../../arra/git.ts';
import { readVaultFiles } from '../../arra/vault-index.ts';
import { route } from '../route.ts';
import { hubVault, nodeOr401 } from './model.ts';

export default route('GET /api/federation/vault', (app, path) => app.get(path, ({ request, set }) => {
  const auth = nodeOr401(request, set);
  if ('error' in auth) return auth.error;
  const { name, vault } = hubVault();
  return { ok: true, name, sha: headSha(vault.path), files: readVaultFiles(vault.path) };
}, { detail: { tags: ['federation'], summary: 'The hub vault markdown + commit, for arra sync' } }));
