// An extension is one feature with one manifest: its background jobs and the hooks it answers
// (docs/design/core-middleware-extensions.md, phase 2). The core asks through hooks; it never imports a feature.
import type { Database } from 'bun:sqlite';

type Env = Record<string, string | undefined>;

/** Every hook the core asks, with what an answer looks like. Add a hook here first, then invoke it. */
export interface HookMap {
  /** One part of GET /api/health. Sections are merged one level deep, so two extensions can share `entities`. */
  'health.collect': () => Record<string, unknown>;
  /** More entity names for one document, beyond what the core extracts (Thai NER: names from its cache). */
  'document.entities': (sqlite: Database, documentId: string, content: string) => string[];
  /** More entity keys for a search query (Thai: word n-grams, since Thai has no spaces). */
  'query.entityKeys': (query: string) => string[];
}
export type HookName = keyof HookMap;

/** A background job the registry starts at boot and stops at shutdown. */
export type Job = { name: string; start(): void; stop(): void };
export type JobContext = { sqlite: Database };

export type Extension = {
  name: string;
  /** One line for /api/health -> extensions and the startup log. */
  what: string;
  depends?: string[];
  /** A reason string means off, and says why (for example the env flag that would turn it on). */
  off?: (env: Env) => string | undefined;
  hooks?: { [K in HookName]?: HookMap[K] };
  jobs?: (ctx: JobContext) => Job[];
  /** Elysia route modules mounted with the core routes; an extension that is off is not mounted (404). */
  routes?: () => unknown[];
};

export function defineExtension(extension: Extension): Extension {
  return extension;
}
