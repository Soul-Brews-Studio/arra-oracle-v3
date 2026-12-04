// Checks indexed documents against their files. ORACLE_DISABLE_EXTENSION=verify unmounts its routes (404).
import { defineExtension } from '../define.ts';

export default defineExtension({ name: 'verify', what: 'checks indexed documents against their files' });
