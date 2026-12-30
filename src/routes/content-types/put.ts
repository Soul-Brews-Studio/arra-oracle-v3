import { t } from 'elysia';
import { sqlite } from '@/db/index.ts';
import { nodeCounts, saveOwnerType, typeView } from '@/content-types/api.ts';
import { KEY_PATTERN } from '@/content-types/types.ts';
import { route } from '../route.ts';

export default route('PUT /api/content-types/:key', (app, path) => app.put(path, ({ params, body, set }) => {
  if (!KEY_PATTERN.test(params.key)) { set.status = 400; return { error: 'invalid content type', errors: ['key: matches ^[a-z0-9-]+$'] }; }
  const saved = saveOwnerType(params.key, body as Record<string, unknown>);
  if (!saved.ok) { set.status = 400; return { error: 'invalid content type', errors: saved.errors }; }
  return { saved: true, file: saved.file, type: typeView(saved.type, nodeCounts(sqlite)) };
}, {
  params: t.Object({ key: t.String() }),
  body: t.Record(t.String(), t.Any()),
  detail: { tags: ['memory'], summary: 'Write (or replace) the owner\'s definition of a type into <data dir>/content-types/<key>.json after validating it; a built-in type only takes added own fields and labels' },
}));
