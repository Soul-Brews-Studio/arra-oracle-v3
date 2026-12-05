/** GET /api/arra/history: vault time travel for the hub UI, every commit (#3110). Owner only, read-only. */
import { t } from 'elysia';
import { vaultHistory } from '../../arra/history.ts';
import { route } from '../route.ts';
import { failed } from './guard.ts';

export default route('GET /api/arra/history', (app, path) => app.get(path, ({ query, set }) => {
  try { return { ok: true, ...vaultHistory(query.limit ? Number(query.limit) : 100) }; }
  catch (error) { return failed(set, error); }
}, { query: t.Object({ limit: t.Optional(t.String()) }), detail: { tags: ['arra'], summary: 'Vault timeline: every commit (init, share, retire) with its file changes and snapshots' } }));
