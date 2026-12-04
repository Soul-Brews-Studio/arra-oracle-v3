// Indexer control: start, stop, scan, reindex, progress. ORACLE_DISABLE_EXTENSION=indexer unmounts its routes (404).
import { defineExtension } from '../define.ts';

export default defineExtension({ name: 'indexer', what: 'indexer control: start, stop, scan, reindex, progress' });
