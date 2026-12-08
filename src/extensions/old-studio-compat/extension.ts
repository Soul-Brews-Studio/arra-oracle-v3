// Endpoints the old Studio still calls. ORACLE_DISABLE_EXTENSION=old-studio-compat unmounts its routes (404).
import { defineExtension } from '../define.ts';

export default defineExtension({ name: 'old-studio-compat', what: 'endpoints the old Studio still calls' });
