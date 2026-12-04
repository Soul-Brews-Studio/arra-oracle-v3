// Agent session lists and summaries. ORACLE_DISABLE_EXTENSION=sessions unmounts its routes (404).
import { defineExtension } from '../define.ts';

export default defineExtension({ name: 'sessions', what: 'agent session lists and summaries' });
