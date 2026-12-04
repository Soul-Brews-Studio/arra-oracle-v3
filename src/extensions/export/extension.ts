// Export and import of documents, with job history. ORACLE_DISABLE_EXTENSION=export unmounts its routes (404).
import { defineExtension } from '../define.ts';

export default defineExtension({ name: 'export', what: 'export and import of documents, with job history' });
