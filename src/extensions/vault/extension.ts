// Vault sync with its git repo. ORACLE_DISABLE_EXTENSION=vault unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it (see src/extensions/watcher/extension.ts).

export default defineExtension({ name: 'vault', what: 'vault sync with its git repo',
  routes: () => [
    (require('../../routes/vault/index.ts') as typeof import('../../routes/vault/index.ts')).vaultRoutes,
  ] });
