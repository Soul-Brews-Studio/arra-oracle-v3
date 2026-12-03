// Sleep consolidation: merges near-duplicate memories in the background.
import { defineExtension } from '../define.ts';
import { createSleepConsolidationWorker, sleepConsolidationStatus } from '../../workers/sleep-consolidation.ts';

export default defineExtension({
  name: 'memory-consolidation',
  what: 'background merge of near-duplicate memories (sleep consolidation)',
  jobs: ({ sqlite }) => [{ name: 'sleep-consolidation', ...createSleepConsolidationWorker(sqlite) }],
  hooks: { 'health.collect': () => ({ memory: { consolidationWorker: sleepConsolidationStatus() } }) },
});
