import { t } from 'elysia';
import { createOracleV2Client } from '../../lib/oracle-v2-client.ts';
import { route } from '../route.ts';
import { oracleV2Url } from './history-artifact.ts';

export default route('GET /api/export/oracle-v2/collections', (app, path) => app.get(path, async ({ query, set }) => {
  const baseUrl = oracleV2Url(query);
  if (!baseUrl) {
    set.status = 400;
    return { error: 'baseUrl query parameter is required' };
  }
  try {
    const collections = await createOracleV2Client({ baseUrl }).listCollections();
    return { baseUrl, collections, total: collections.length };
  } catch (error) {
    set.status = 502;
    return { error: error instanceof Error ? error.message : String(error) };
  }
}, {
  query: t.Object({
    baseUrl: t.Optional(t.String({ minLength: 1 })),
    oracleV2Url: t.Optional(t.String({ minLength: 1 })),
  }),
  detail: {
    tags: ['export'],
    menu: { group: 'hidden' },
    summary: 'List collections from a legacy Oracle v2 backend',
  },
}));
