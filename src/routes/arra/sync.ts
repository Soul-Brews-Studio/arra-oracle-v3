/** POST /api/arra/sync: pull connected vaults and joined hubs, index them as hub:<name> (#3110). */
import { t } from 'elysia';
import { route } from '../route.ts';
import { failed } from './guard.ts';
import { syncAll } from './vault-actions.ts';

export default route('POST /api/arra/sync', (app, path) => app.post(path, async ({ body, set }) => {
  try { return await syncAll(body?.vault); } catch (error) { return failed(set, error); }
}, { body: t.Optional(t.Object({ vault: t.Optional(t.String()) })), detail: { tags: ['arra'], summary: 'Pull connected vaults and index them as hub:<name>' } }));
