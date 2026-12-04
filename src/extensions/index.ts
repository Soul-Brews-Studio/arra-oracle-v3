// The built-in extensions, in one list, and the registry the server uses. Installed plugins keep their own
// loader for now (src/plugins/unified-loader.ts); joining the two is a later phase of
// docs/design/core-middleware-extensions.md.
import entityBackfill from './entity-backfill/extension.ts';
import feed from './feed/extension.ts';
import forum from './forum/extension.ts';
import schedule from './schedule/extension.ts';
import memoryConsolidation from './memory-consolidation/extension.ts';
import thaiNlp from './thai-nlp/extension.ts';
import type { Database } from 'bun:sqlite';
import canvas from './canvas/extension.ts';
import traces from './traces/extension.ts';
import research from './research/extension.ts';
import verify from './verify/extension.ts';
import supersede from './supersede/extension.ts';
import exportExtension from './export/extension.ts';
import watcher from './watcher/extension.ts';
import fleetLog from './fleet-log/extension.ts';
import concepts from './concepts/extension.ts';
import knowledge from './knowledge/extension.ts';
import sessions from './sessions/extension.ts';
import dashboard from './dashboard/extension.ts';
import ask from './ask/extension.ts';
import oldStudioCompat from './old-studio-compat/extension.ts';
import vectorExtension from './vector/extension.ts';
import memoryExtension from './memory/extension.ts';
import vaultExtension from './vault/extension.ts';
import indexerExtension from './indexer/extension.ts';
import federation from './federation/extension.ts';
import { createExtensionRegistry, type ExtensionRegistry } from './registry.ts';

export const BUILTIN_EXTENSIONS = [memoryConsolidation, entityBackfill, thaiNlp, feed, forum, schedule,
  canvas, traces, research, verify, supersede, exportExtension, watcher, fleetLog,
  concepts, knowledge, sessions, dashboard, ask, oldStudioCompat,
  vectorExtension, memoryExtension, vaultExtension, indexerExtension, federation];

let shared: ExtensionRegistry | null = null;
/** The server's registry, made on first use so ORACLE_DISABLE_EXTENSION is read after the env is loaded. */
export function extensions(): ExtensionRegistry {
  return shared ??= createExtensionRegistry(BUILTIN_EXTENSIONS);
}

/** For tests: a registry with another env (ORACLE_DISABLE_EXTENSION), or back to the default with null. */
export function setExtensionsForTests(registry: ExtensionRegistry | null): void { shared = registry; }

/** Every extension's extra entity names for a document (hook document.entities). */
export function extraDocumentEntities(sqlite: Database, documentId: string, content: string): string[] {
  return extensions().invoke('document.entities', sqlite, documentId, content).flat();
}

/** Every extension's extra entity keys for a query (hook query.entityKeys). */
export function extraQueryKeys(query: string): string[] {
  return extensions().invoke('query.entityKeys', query).flat();
}
