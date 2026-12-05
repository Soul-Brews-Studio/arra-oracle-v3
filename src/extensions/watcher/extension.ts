// File watcher status and control. ORACLE_DISABLE_EXTENSION=watcher unmounts its routes (404).
import { defineExtension } from '../define.ts';

export default defineExtension({ name: 'watcher', what: 'file watcher status and control' });
