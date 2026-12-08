// Vault sync with its git repo. ORACLE_DISABLE_EXTENSION=vault unmounts its routes (404).
import { defineExtension } from '../define.ts';

export default defineExtension({ name: 'vault', what: 'vault sync with its git repo' });
