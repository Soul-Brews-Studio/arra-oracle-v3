import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Database } from 'bun:sqlite';
import * as schema from '../db/schema.ts';
import pkg from '../../package.json' with { type: 'json' };
import { DB_PATH, ORACLE_DATA_DIR, REPO_ROOT } from '../config.ts';
import { MCP_SERVER_NAME } from '../const.ts';
import { getDisabledTools, getEnabledToolNames, loadToolGroupConfig, watchToolGroupConfig, type ToolGroupConfig } from '../config/tool-groups.ts';
import type { ToolContext, ToolResponse } from '../tools/types.ts';
import type { VectorStoreAdapter } from '../vector/types.ts';
import { defaultMcpToolOrder, mcpToolByName, mcpTools, toMcpToolDefinition, type RuntimeMcpToolManifest } from '../tools/mcp-manifest.ts';
import type { UnifiedRuntime } from '../plugins/unified-loader.ts';
import type { EmbeddedDeps, OracleMCPServerOptions } from './server-options.ts';
import { probeVectorStore } from './vector-health.ts';
import { primaryModelKey } from '../vector/primary-model.ts';
import { formatEmbedderDegradedWarning, probeConfiguredEmbedder, readEmbedderRuntimeStatus, setEmbedderRuntimeStatus, type EmbedderRuntimeStatus } from '../vector/embedder-config.ts';
import { resolveInboundToolName, retiredAliasNotice } from './aliases.ts';
import { proxyToolCall, resolveOracleApiBase } from './http-proxy.ts';
import { ensureHttpDaemon } from './autostart-http.ts';
import { pluginMcpToolsFrom } from './plugin-tools.ts'; import { logRefusedTool } from '../plugins/call-log.ts'; import { noticingTierTools, watchTierTools } from './tier-notify.ts'; import { tierMcpTools, tierToolOf, tierToolOff } from './tier-tools.ts';
import { runWithTenant } from '../middleware/tenant.ts';
import { mcpCallTenant, runInCallSpace, stripMcpTenantArgs } from './tenant.ts';
import { createMcpPluginRuntime, type McpPluginRuntime } from './plugin-runtime.ts';
import { remoteListed, remoteRefusal, type RemoteMcpPolicy } from './remote-policy.ts'; import { peerArgs, peerOf, peerRefusal, peerSees, sharedTierKeys } from './peer-policy.ts';
import { createFtsOnlyVectorStore } from './fts-only-vector-store.ts'; import { memberSees } from './member-policy.ts'; import { memberCallRefusal, inMemberSpace } from './space-create.ts'; import { withCaller } from './caller.ts'; import { ownerToolSeen } from './owner-tools.ts'; import { mayWrite, withWriteAccess } from './write-access.ts';
import { movedToolAnswer } from './moved-tool.ts'; export type { OracleMCPServerOptions } from './server-options.ts';
import { errorForLog } from '../util/log-text.ts'; import { SHUTDOWN_STORE_WAIT_MS } from '../lifecycle/shutdown.ts'; import { within } from '../vector/lance-inflight.ts';
function errorResponse(text: string): ToolResponse { return { content: [{ type: 'text', text }], isError: true }; }
export class OracleMCPServer {
  private server: Server;
  private sqlite: Database | null = null;
  private db: BunSQLiteDatabase<typeof schema> | null = null;
  private repoRoot = REPO_ROOT;
  private vectorStore: VectorStoreAdapter | null = null;
  private vectorStatus: ToolContext['vectorStatus'] = 'unknown';
  private vectorReason: string | undefined; private embedderProvider: string | undefined; private lastEmbedderWarning: string | undefined;
  private readOnly: boolean;
  private version = pkg.version;
  private disabledTools = new Set<string>();
  private enabledToolNames: string[] = []; private knowledgeOn = true; // knowledge: the group of the tier-made tools (#3432)
  private explicitDisabledTools = new Set<string>();
  private explicitEnabledTools = new Set<string>();
  private stopToolGroupsWatch: (() => void) | null = null; private stopTierWatch: (() => void) | null = null;
  private embeddedReady: Promise<void> | null = null;
  private opened = () => (this.embeddedReady ??= this.initEmbedded().catch((error) => { this.embeddedReady = null; throw error; })); // one that failed is not kept: the next tool call tries again
  private proxyReady: Promise<void> | null = null;
  private readonly oracleApiBase: string | null;
  private readonly unifiedRuntime: McpPluginRuntime;
  private readonly embeddedDeps?: EmbeddedDeps | Promise<EmbeddedDeps>;
  private readonly watchToolGroups: typeof watchToolGroupConfig;
  private readonly remote: RemoteMcpPolicy | null;
  constructor(options: OracleMCPServerOptions = {}) {
    this.readOnly = options.readOnly ?? false;
    this.embeddedDeps = options.embeddedDeps;
    this.watchToolGroups = options.watchToolGroups ?? watchToolGroupConfig;
    this.remote = options.remote ?? null;
    if (this.readOnly) console.error('[Oracle] Running in READ-ONLY mode');
    this.oracleApiBase = resolveOracleApiBase();
    console.error(this.oracleApiBase
      ? `[Oracle] Running in HTTP-proxy mode (ORACLE_HTTP_URL → ${this.oracleApiBase})`
      : '[Oracle] Running in embedded mode (ORACLE_HTTP_URL unset)');
    const groupConfig = options.toolGroups ?? loadToolGroupConfig(this.repoRoot);
    this.applyToolGroupConfig(groupConfig);
    this.logToolGroupConfig(groupConfig);
    this.unifiedRuntime = createMcpPluginRuntime({ runtime: options.unifiedRuntime, runtimeRef: options.unifiedRuntimeRef, watch: options.watchPlugins, proxyMode: !!this.oracleApiBase, serverUrl: this.oracleApiBase, warn: (message) => console.error(message) });
    this.watchToolGroupsIfNeeded(options.toolGroups);
    this.server = new Server(
      { name: MCP_SERVER_NAME, version: this.version },
      { capabilities: { tools: { listChanged: true } } },
    );
    if (!this.oracleApiBase) this.opened().catch(() => {}); // a tool call says why; unheard here, it would end the server
    this.setupHandlers();
    this.setupErrorHandling(options.installSignalHandlers !== false);
  }
  private applyToolGroupConfig(config: ToolGroupConfig): void {
    this.disabledTools = getDisabledTools(config);
    this.enabledToolNames = getEnabledToolNames(config); this.knowledgeOn = config.knowledge !== false;
    this.explicitDisabledTools = new Set(config.disabled_tools ?? []);
    this.explicitEnabledTools = new Set(config.enabled_tools ?? []);
  }

  private logToolGroupConfig(config: ToolGroupConfig): void {
    const disabledGroups = Object.entries(config).filter(([, v]) => typeof v === 'boolean' && !v).map(([k]) => k);
    if (disabledGroups.length) console.error(`[ToolGroups] Disabled groups: ${disabledGroups.join(', ')}`);
    if (config.disabled_tools?.length) console.error(`[ToolGroups] disabled_tools: ${config.disabled_tools.join(', ')}`);
    if (config.enabled_tools?.length) console.error(`[ToolGroups] enabled_tools (whitelist): ${config.enabled_tools.join(', ')}`);
  }

  private watchToolGroupsIfNeeded(pinnedConfig?: ToolGroupConfig): void {
    if (pinnedConfig || process.env.ORACLE_TOOL_GROUPS_HOT_RELOAD === '0') return;
    this.stopToolGroupsWatch = this.watchToolGroups((next) => {
      this.applyToolGroupConfig(next);
      this.logToolGroupConfig(next);
      console.error('[ToolGroups] Reloaded');
    }, this.repoRoot);
  }

  private async getToolCtx(): Promise<ToolContext> {
    await this.opened();
    if (!this.sqlite || !this.db || !this.vectorStore) throw new Error('Embedded Oracle resources failed to initialize');
    // Re-probes behind a TTL, as /api/v1/stats and /api/v1/health already do. The snapshot
    // reader never re-probes, so this reported boot-time truth forever — see #2817 and
    // tests/mcp/stats-embedder-freshness.test.ts.
    this.applyEmbedderStatus(await readEmbedderRuntimeStatus());
    return { db: this.db, sqlite: this.sqlite, repoRoot: this.repoRoot, vectorStore: this.vectorStore, vectorStatus: this.vectorStatus, vectorReason: this.vectorReason, embedderProvider: this.embedderProvider, version: this.version };
  }

  private async initEmbedded(): Promise<void> {
    if (this.sqlite && this.db && this.vectorStore) return;
    const { createVectorStoreForModel, getEmbeddingModels, createDatabase, probeEmbedder = probeConfiguredEmbedder } = await this.loadEmbeddedDeps();
    const models = getEmbeddingModels();
    const preset = models[primaryModelKey(models)];
    const embedderStatus = await probeEmbedder(preset);
    this.applyEmbedderStatus(embedderStatus);
    try { this.vectorStore = runWithTenant(undefined, () => createVectorStoreForModel(preset)); } catch (error) {
      if (embedderStatus.status !== 'degraded') throw error;
      this.vectorStore = createFtsOnlyVectorStore(embedderStatus.reason ?? 'embedder unavailable');
    }
    const { sqlite, db } = createDatabase(DB_PATH);
    this.sqlite = sqlite; this.db = db;
    await this.verifyVectorHealth();
  }

  private async loadEmbeddedDeps(): Promise<EmbeddedDeps> {
    if (this.embeddedDeps) return await this.embeddedDeps;
    const [{ createVectorStoreForModel, getEmbeddingModels }, { createDatabase }] = await Promise.all([
      import('../vector/factory.ts'),
      import('../db/create.ts'),
    ]);
    return { createVectorStoreForModel, getEmbeddingModels, createDatabase, probeEmbedder: probeConfiguredEmbedder };
  }

  private applyEmbedderStatus(status: EmbedderRuntimeStatus): void {
    setEmbedderRuntimeStatus(status);
    this.embedderProvider = status.provider;
    if (status.status === 'connected') { this.vectorStatus = 'connected'; this.vectorReason = undefined; this.lastEmbedderWarning = undefined; return; }
    if (status.status !== 'degraded') return;
    this.vectorStatus = 'degraded';
    this.vectorReason = status.reason;
    const warning = formatEmbedderDegradedWarning(status.provider, status.reason ?? 'unknown');
    if (this.lastEmbedderWarning !== warning) { console.error(warning); this.lastEmbedderWarning = warning; }
  }
  private async verifyVectorHealth(): Promise<void> { this.vectorStatus = await probeVectorStore(this.vectorStore, this.vectorStatus); }

  private setupErrorHandling(installSignalHandlers: boolean): void {
    this.server.onerror = (error) => console.error('[MCP Error]', errorForLog(error));
    if (!installSignalHandlers) return;
    process.on('SIGINT', async () => { await this.cleanup(); process.exit(0); });
  }

  private async toolRegistry(wanted?: string): Promise<Map<string, RuntimeMcpToolManifest>> { // a call for a core or plugin tool reads no tier list
    const runtime = await this.unifiedRuntime.current(!wanted || !mcpToolByName.has(wanted));
    const pluginTools = pluginMcpToolsFrom(runtime, new Set(mcpToolByName.keys()), { maxTimeoutMs: this.remote?.pluginTimeoutCapMs });
    const registry = new Map([...mcpTools, ...pluginTools].map((tool) => [tool.name, tool]));
    if (!wanted || !registry.has(wanted)) for (const tool of await tierMcpTools(this.oracleApiBase, registry.keys())) registry.set(tool.name, tool);
    return registry;
  }

  private isDisabled(tool: RuntimeMcpToolManifest): boolean {
    if (tierToolOf(tool)) return tierToolOff(tool.name, this.knowledgeOn, this.disabledTools, this.explicitDisabledTools, this.explicitEnabledTools);
    if (this.explicitEnabledTools.has(tool.name)) return false;
    return this.disabledTools.has(tool.name) || this.explicitDisabledTools.has(tool.name);
  }

  private isAllowed(tool: RuntimeMcpToolManifest): boolean {
    return !this.remote || remoteListed(this.remote, tool, mcpToolByName.has(tool.name));
  }

  private async availableTools() {
    const registry = await this.toolRegistry();
    const configured = defaultMcpToolOrder(this.enabledToolNames);
    const dynamic = [...registry.values()]
      .filter((tool) => !configured.includes(tool.name) && (tool.enabledByDefault !== false || this.explicitEnabledTools.has(tool.name)))
      .map((tool) => tool.name);
    return [...configured, ...dynamic]
      .map((name) => registry.get(name))
      .filter((tool): tool is RuntimeMcpToolManifest => !!tool)
      .filter((tool) => tierToolOf(tool)?.listed !== false && this.isAllowed(tool))
      .filter((tool) => !this.isDisabled(tool))
      .filter((tool) => !this.readOnly || tool.readOnly !== false);
  }

  private setupHandlers(): void {
    this.server.setRequestHandler(ListToolsRequestSchema, async (_request, extra) => ({
      tools: (await this.availableTools()).filter((tool) => peerSees(extra, tool) && memberSees(extra, tool) && ownerToolSeen(extra, tool)).map(toMcpToolDefinition),
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request, extra): Promise<any> => {
      if (typeof request.params.name !== 'string' || !request.params.name.trim()) {
        return errorResponse('Error: Tool name must be a non-empty string');
      }
      const toolName = resolveInboundToolName(request.params.name);
      const tool = (await this.toolRegistry(toolName)).get(toolName);
      if (!tool) {
        // A retired alias fails like any unknown tool, but the CLIENT gets told why (#2824). So does a tool that moved to a plugin (#3135): where that plugin stands here (#3157).
        const moved = movedToolAnswer(toolName, await this.unifiedRuntime.current(false)), retired = retiredAliasNotice(request.params.name);
        if (moved) return errorResponse(moved);
        return errorResponse(retired ? `Error: Unknown tool: ${toolName}. ${retired}` : `Error: Unknown tool: ${toolName}`);
      }
      const given = request.params.arguments, rawArgs = given && typeof given === 'object' ? given as Record<string, unknown> : {};
      const refused = peerRefusal(extra, tool) ?? memberCallRefusal(extra, tool, rawArgs) ?? (this.remote && remoteRefusal(this.remote, tool, mcpToolByName.has(toolName), rawArgs)); // paired oracle, then remote MCP rules
      if (refused) { if (tool.plugin) logRefusedTool(tool.plugin, toolName); return errorResponse(refused); }
      if (this.isDisabled(tool)) return errorResponse(`Error: Tool "${toolName}" is disabled by tool group config. Check ${ORACLE_DATA_DIR}/config.json or arra.config.json.`);
      if (this.readOnly && tool.readOnly === false) {
        return errorResponse(`Error: Tool "${toolName}" is disabled in read-only mode. This Oracle instance is configured for read-only access.`);
      }
      try {
        // A member's (or peer's) pinned space, else the tenant arg (token-checked like the header, #3316), the header, then env.
        const tenantId = mcpCallTenant(extra, rawArgs);
        const peer = peerOf(extra), shared = peer ? await sharedTierKeys(peer) : [];
        const args = peerArgs(extra, tool, stripMcpTenantArgs(rawArgs), shared); // a paired oracle: shared tiers only, audited
        if (this.oracleApiBase) await (this.proxyReady ??= ensureHttpDaemon(this.oracleApiBase));
        const writes = mayWrite(this.readOnly, extra), proxied = await noticingTierTools(this.oracleApiBase, toolName, () => withWriteAccess(writes, () => proxyToolCall(this.oracleApiBase, toolName, args, tenantId))); // a readOnly tool may still write on request (oracle_search trace)
        if (proxied) return proxied;
        return await runInCallSpace(extra, tenantId, () => inMemberSpace(extra, () => withWriteAccess(writes, () => withCaller(extra, () => tool.handler(args, { version: this.version, getToolCtx: () => this.getToolCtx() }))))); // a member signs what it writes
      } catch (error) {
        return errorResponse(`Error: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
  }

  async preConnectVector(): Promise<void> {
    if (this.oracleApiBase) {
      console.error('[Startup] Skipping vector pre-connect in HTTP-proxy mode');
      return;
    }
    await this.getToolCtx();
    try { await this.vectorStore?.connect(); }
    catch (error) {
      if (this.vectorStatus !== 'degraded') throw error;
      console.error(`[VectorDB:${this.vectorStore?.name ?? 'unknown'}] skipped pre-connect after embedder degradation`);
    }
  }

  warmHttpDaemon(): void { this.proxyReady ??= ensureHttpDaemon(this.oracleApiBase).catch(() => {}); }

  // Not the warm-up seam: streamable.ts calls connect() inside the daemon, on every /mcp session.
  async connect(transport: Transport): Promise<void> { await this.server.connect(transport); this.stopTierWatch ??= watchTierTools(this.server); }

  async run(): Promise<void> {
    const transport = new StdioServerTransport();
    await this.connect(transport);
    console.error('Arra Oracle MCP Server running on stdio (FTS5 mode)');
  }

  async cleanup(): Promise<void> { this.stopToolGroupsWatch?.(); this.stopTierWatch?.(); this.unifiedRuntime.close(); this.sqlite?.close(); await within(this.vectorStore?.close() ?? Promise.resolve(), SHUTDOWN_STORE_WAIT_MS); }
}
