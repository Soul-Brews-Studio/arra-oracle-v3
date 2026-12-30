import { t } from 'elysia';
import { sqlite } from '@/db/index.ts';
import { nodeCounts, typeView } from '@/content-types/api.ts';
import { loadRegistry } from '@/content-types/registry.ts';
import { route } from '../route.ts';

export default route('GET /api/content-types/:key', (app, path) => app.get(path, ({ params, set }) => {
  const registry = loadRegistry({ fresh: true });
  const type = registry.byKey.get(params.key);
  if (!type) { set.status = 404; return { error: `no content type "${params.key}"`, known: [...registry.byKey.keys()] }; }
  return { ...typeView(type, nodeCounts(sqlite)), errors: registry.errors.filter((e) => e.key === type.key) };
}, {
  params: t.Object({ key: t.String() }),
  detail: { tags: ['memory'], summary: 'One content type, resolved: own fields and inherited ones marked (declared_in, inherited)' },
}));
