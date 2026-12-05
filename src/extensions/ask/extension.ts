// Question answering over the documents. ORACLE_DISABLE_EXTENSION=ask unmounts its routes (404).
import { defineExtension } from '../define.ts';

export default defineExtension({ name: 'ask', what: 'question answering over the documents' });
