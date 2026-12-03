// The built-in extensions, in one list, and the registry the server uses. Installed plugins keep their own
// loader for now (src/plugins/unified-loader.ts); joining the two is a later phase of
// docs/design/core-middleware-extensions.md.
import entityBackfill from './entity-backfill/extension.ts';
import memoryConsolidation from './memory-consolidation/extension.ts';
import thaiNlp from './thai-nlp/extension.ts';
import { createExtensionRegistry, type ExtensionRegistry } from './registry.ts';

export const BUILTIN_EXTENSIONS = [memoryConsolidation, entityBackfill, thaiNlp];

let shared: ExtensionRegistry | null = null;
/** The server's registry, made on first use so ORACLE_DISABLE_EXTENSION is read after the env is loaded. */
export function extensions(): ExtensionRegistry {
  return shared ??= createExtensionRegistry(BUILTIN_EXTENSIONS);
}
