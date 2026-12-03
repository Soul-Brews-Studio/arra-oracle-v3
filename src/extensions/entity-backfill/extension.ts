// Repairs entity links for notes indexed before the entity sidecar existed.
import { defineExtension } from '../define.ts';
import { createEntityBackfillWorker, entityBackfillStatus } from '../../workers/entity-backfill.ts';

export default defineExtension({
  name: 'entity-backfill',
  what: 'background repair of missing entity links',
  jobs: ({ sqlite }) => [{ name: 'entity-backfill', ...createEntityBackfillWorker(sqlite) }],
  hooks: { 'health.collect': () => ({ entities: { backfillWorker: entityBackfillStatus() } }) },
});
