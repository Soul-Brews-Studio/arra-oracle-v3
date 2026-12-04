/** GET /api/arra/history/:sha: the vault as it was at one commit (#3110). Owner only, read-only. */
import { vaultAt } from '../../arra/history.ts';
import { route } from '../route.ts';
import { failed } from './guard.ts';

export default route('GET /api/arra/history/:sha', (app, path) => app.get(path, ({ params, set }) => {
  try { return { ok: true, ...vaultAt(params.sha) }; }
  catch (error) { return failed(set, error, 404); }
}, { detail: { tags: ['arra'], summary: 'The vault as it was at one commit: its notes, and what changed since' } }));
