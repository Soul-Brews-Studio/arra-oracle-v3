import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Database } from 'bun:sqlite';
import type * as schema from '../db/schema.ts';
import type { ToolGroupConfig, watchToolGroupConfig } from '../config/tool-groups.ts';
import type { VectorStoreAdapter } from '../vector/types.ts';
import type { EmbedderRuntimeStatus } from '../vector/embedder-config.ts';
import type { McpPluginRuntimeOptions } from './plugin-runtime.ts';
import type { RemoteMcpPolicy } from './remote-policy.ts';

export type EmbeddedDeps = {
  createVectorStoreForModel: (preset: any) => VectorStoreAdapter;
  getEmbeddingModels: () => Record<string, any>;
  createDatabase: (dbPath?: string) => {
    sqlite: Database;
    db: BunSQLiteDatabase<typeof schema>;
  };
  probeEmbedder?: (preset: any) => Promise<EmbedderRuntimeStatus>;
};

export type OracleMCPServerOptions = {
  readOnly?: boolean;
  toolGroups?: ToolGroupConfig;
  /** Set for the Streamable HTTP endpoint (src/mcp/remote-policy.ts): what /mcp serves of the tools below. Unset = stdio, everything. */
  remote?: RemoteMcpPolicy;
  embeddedDeps?: EmbeddedDeps | Promise<EmbeddedDeps>;
  watchToolGroups?: typeof watchToolGroupConfig;
  unifiedRuntime?: McpPluginRuntimeOptions['runtime'];
  unifiedRuntimeRef?: McpPluginRuntimeOptions['runtimeRef'];
  watchPlugins?: McpPluginRuntimeOptions['watch'];
  installSignalHandlers?: boolean;
};
