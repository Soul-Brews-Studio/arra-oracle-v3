import { t } from 'elysia';
import { enqueueIndexJob } from '../../indexer/jobs.ts';
import { route } from '../route.ts';
import { NO_DEPS, type DaemonApiDeps } from './deps.ts';
import { parseOptionalModelKey, parseRequiredString } from './model.ts';

export default route('POST /index', (app, path, deps: DaemonApiDeps = NO_DEPS) => app.post(
  path,
  ({ body, set }) => {
    if (deps.isShuttingDown()) {
      set.status = 503;
      return { error: 'shutting down' };
    }
    const docId = parseRequiredString(body.doc_id, 'doc_id');
    if (!docId.ok) {
      set.status = 400;
      return { error: docId.error };
    }
    const modelKey = parseOptionalModelKey(body.model_key, deps.models);
    if (!modelKey.ok) {
      set.status = 400;
      return { error: modelKey.error };
    }
    const jobs = enqueueIndexJob(deps.db, {
      docId: docId.value,
      modelKey: modelKey.value,
      models: deps.models,
    });
    return { jobs };
  },
  {
    body: t.Object({
      doc_id: t.Optional(t.String()),
      model_key: t.Optional(t.String()),
    }),
  },
));
