// Thai names in notes: the NER sweep (ORACLE_THAI_NER=1 runs it) and the model status. docs/thai-nlp.md.
import { defineExtension } from '../define.ts';
import { createThaiNerWorker, thaiNerStatus } from '../../workers/thai-ner.ts';
import { thaiNlpStatus } from '../../nlp/openthai/index.ts';
import { cachedThaiEntities } from '../../nlp/thai-entities.ts';
import { thaiQueryKeys } from '../../search/thai-query-keys.ts';

export default defineExtension({
  name: 'thai-nlp',
  what: 'Thai named entities: background NER sweep and model status',
  jobs: ({ sqlite }) => [{ name: 'thai-ner', ...createThaiNerWorker(sqlite) }],
  hooks: {
    'health.collect': () => ({ entities: { thaiNer: thaiNerStatus(), thaiNlp: thaiNlpStatus() } }),
    'document.entities': cachedThaiEntities, // names the NER sweep found, linked and pointed to like any other
    'query.entityKeys': thaiQueryKeys,       // how a Thai query meets those names
  },
});
