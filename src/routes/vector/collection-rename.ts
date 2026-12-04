/** PATCH /api/vector/collections/:name: rename a vector collection config key. */
import { route } from '../route.ts';
import { activeConfig, resolveCollection } from './config-api-utils.ts';
import {
  cleanName,
  collectionConflict,
  collectionNameParams,
  collectionRenameSchema,
  persistConfig,
  renamedConfig,
  type RenameBody,
} from './collections-model.ts';

export default route('PATCH /api/vector/collections/:name', (app, path) => app.patch(path, async ({ params, body, set }) => {
  const nextName = cleanName((body as RenameBody).newName ?? (body as RenameBody).name);
  if (typeof nextName !== 'string') {
    set.status = 400;
    return { success: false, error: nextName.error };
  }

  const { source, config } = activeConfig();
  const resolved = resolveCollection(config, params.name);
  if (!resolved) {
    set.status = 404;
    return { success: false, error: `Vector collection not found: ${params.name}` };
  }

  const [key] = resolved;
  if (collectionConflict(config, nextName, key)) {
    set.status = 409;
    return { success: false, error: `Vector collection already exists: ${nextName}` };
  }

  const next = key === nextName ? config : renamedConfig(config, key, nextName);
  const path = await persistConfig(next);
  return {
    success: true,
    reloaded: true,
    source,
    path,
    collection: nextName,
    renamed: { from: key, to: nextName },
    config: next,
  };
}, {
  params: collectionNameParams(),
  body: collectionRenameSchema,
  detail: { tags: ['vector'], summary: 'Rename a vector collection config key' },
}));
