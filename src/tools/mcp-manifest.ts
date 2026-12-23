import type { UnifiedMcpToolManifest } from '../plugins/unified-manifest.ts';
import { setReservedMcpToolNames } from '../plugins/reserved-tools.ts';
import { ALWAYS_ON_TOOLS } from '../config/tool-groups.ts';
import { GUIDE_TOOL_NAME, guideToolDefinition, guideToolResponse } from '../mcp/guide.ts';
import type { ToolContext, ToolResponse } from './types.ts';
import { recapToolDef, handleRecap } from './recap.ts';
import { chainSearchToolDef, handleChainSearch } from './chain-search.ts';
import { searchToolDef, handleSearch } from './search.ts';
import { readToolDef, handleRead } from './read.ts';
import { learnToolDef, handleLearn } from './learn.ts';
import { announceLearned } from '../plugins/sdk/documents.ts';
import { listToolDef, handleList } from './list.ts';
import { statsToolDef, handleStats } from './stats.ts';
import { conceptsToolDef, handleConcepts } from './concepts.ts';
import { supersedeToolDef, handleSupersede } from './supersede.ts';
import { handoffToolDef, handleHandoff } from './handoff.ts';
import { inboxToolDef, handleInbox } from './inbox.ts';
import { traceToolDefs, handleTrace, handleTraceList, handleTraceGet, handleTraceLink, handleTraceUnlink, handleTraceChain } from './trace.ts';
import {
  oracleProfileToolDef,
  oracleTraceDistillToolDef,
  oracleResearchNoteToolDef,
  handleOracleProfile,
  handleOracleTraceDistill,
  handleOracleResearchNote,
} from './oracle.ts';
import { reflectToolDef, handleReflect } from './reflect.ts';
import { verifyToolDef, handleVerify } from './verify.ts';
import { mcpCallToolDef, mcpListToolsToolDef, handleMcpCall, handleMcpListTools } from './mcp-in.ts';
import { arraHubToolDef, arraStatusToolDef, arraVaultToolDef, handleArraHub, handleArraStatus, handleArraVault } from './arra.ts';
import { handleMenu, handleMenuSet, menuSetToolDef, menuToolDef } from './menu.ts';
import { handleVectorConfig, handleVectorSet, handleVectorTest, vectorConfigToolDef, vectorSetToolDef, vectorTestToolDef } from './vector.ts';
import {
  handlePluginInstall, handlePlugins, handlePluginSet, handlePluginUninstall, pluginInstallToolDef, pluginSetToolDef, pluginsToolDef, pluginUninstallToolDef,
} from './plugins.ts';
import { handlePluginIndex, pluginIndexToolDef } from './plugin-index.ts';
import { handlePluginSwitch, pluginSwitchToolDef } from './plugin-switch.ts';
import { handleTools, toolsToolDef } from './tool-switch.ts';
import { handleTypeGet, handleTypeList, handleTypeSet, typeGetToolDef, typeListToolDef, typeSetToolDef } from './content-types.ts';
import { handleTierDocs, handleTierMove, handleTierResolve, handleTierSet, handleTierUsage, handleTiers, tierDocsToolDef, tierMoveToolDef, tierResolveToolDef, tierSetToolDef, tierUsageToolDef, tiersToolDef } from './tiers.ts';
type Runtime = { version: string; getToolCtx: () => Promise<ToolContext> };
export type RuntimeMcpHandler = (input: unknown, runtime: Runtime) => Promise<ToolResponse> | ToolResponse;
export interface RuntimeMcpToolManifest extends Omit<UnifiedMcpToolManifest, 'handler'> {
  handler: RuntimeMcpHandler;
  handlerId: string;
  plugin?: string; // the plugin it comes from; unset on core's own
}

type ToolDef = { name: string; description: string; inputSchema: Record<string, unknown> };

function ctxTool<I>(def: ToolDef, group: string, readOnly: boolean, handlerId: string,
  fn: (ctx: ToolContext, input: I) => Promise<ToolResponse>): RuntimeMcpToolManifest {
  return { ...def, group, readOnly, enabledByDefault: true, handlerId, handler: async (input, runtime) => fn(await runtime.getToolCtx(), input as I) };
}

function noCtxTool<I>(def: ToolDef, group: string, readOnly: boolean, handlerId: string,
  fn: (input: I) => Promise<ToolResponse> | ToolResponse): RuntimeMcpToolManifest {
  return { ...def, group, readOnly, enabledByDefault: true, handlerId, handler: (input) => fn(input as I) };
}

/** `noCtxTool` copies a def's fields once; a def with getters (the engines a plugin registers) keeps them live here. */
function liveTool(tool: RuntimeMcpToolManifest, def: ToolDef): RuntimeMcpToolManifest {
  return Object.defineProperties(tool, { description: { get: () => def.description, enumerable: true }, inputSchema: { get: () => def.inputSchema, enumerable: true } });
}

const traceHandlers: Array<(input: unknown) => Promise<ToolResponse>> = [handleTrace, handleTraceList, handleTraceGet, handleTraceLink, handleTraceUnlink, handleTraceChain] as Array<(input: unknown) => Promise<ToolResponse>>;
const traceReadOnly = [false, true, true, false, false, true];

export const mcpTools: RuntimeMcpToolManifest[] = [
  { ...guideToolDefinition(), group: 'guide', readOnly: true, enabledByDefault: true, handlerId: 'guide', handler: (_input, runtime) => guideToolResponse(runtime.version) },
  ctxTool(recapToolDef, 'oracle', true, 'handleRecap', handleRecap),
  { ...ctxTool(searchToolDef, 'search', true, 'handleSearch', handleSearch), implements: ['arra.search/1'] },
  ctxTool(chainSearchToolDef, 'search', false, 'handleChainSearch', handleChainSearch),
  ctxTool(readToolDef, 'search', true, 'handleRead', handleRead),
  ctxTool(learnToolDef, 'knowledge', false, 'handleLearn', async (ctx, input: { pattern?: string; source?: string; project?: string }) => { const response = await handleLearn(ctx, input as never); announceLearned(response, input ?? {}); return response; }), // announces core:document-learned (#3133)
  ctxTool(listToolDef, 'search', true, 'handleList', handleList),
  ctxTool(statsToolDef, 'knowledge', true, 'handleStats', handleStats),
  ctxTool(conceptsToolDef, 'search', true, 'handleConcepts', handleConcepts),
  ctxTool(supersedeToolDef, 'knowledge', false, 'handleSupersede', handleSupersede),
  ctxTool(oracleResearchNoteToolDef, 'knowledge', false, 'handleOracleResearchNote', handleOracleResearchNote),
  noCtxTool(arraStatusToolDef, 'knowledge', true, 'handleArraStatus', handleArraStatus),
  noCtxTool(arraVaultToolDef, 'knowledge', false, 'handleArraVault', handleArraVault),
  noCtxTool(arraHubToolDef, 'knowledge', false, 'handleArraHub', handleArraHub),
  noCtxTool(menuToolDef, 'knowledge', true, 'handleMenu', handleMenu),
  noCtxTool(menuSetToolDef, 'knowledge', false, 'handleMenuSet', handleMenuSet),
  noCtxTool(vectorConfigToolDef, 'knowledge', true, 'handleVectorConfig', handleVectorConfig),
  liveTool(noCtxTool(vectorSetToolDef, 'knowledge', false, 'handleVectorSet', handleVectorSet), vectorSetToolDef), // its engine list is read per tools/list
  noCtxTool(vectorTestToolDef, 'knowledge', true, 'handleVectorTest', handleVectorTest),
  noCtxTool(pluginsToolDef, 'knowledge', true, 'handlePlugins', handlePlugins),
  noCtxTool(pluginSetToolDef, 'knowledge', false, 'handlePluginSet', handlePluginSet),
  noCtxTool(pluginSwitchToolDef, 'knowledge', false, 'handlePluginSwitch', handlePluginSwitch),
  noCtxTool(pluginInstallToolDef, 'knowledge', false, 'handlePluginInstall', handlePluginInstall),
  noCtxTool(pluginUninstallToolDef, 'knowledge', false, 'handlePluginUninstall', handlePluginUninstall),
  noCtxTool(pluginIndexToolDef, 'knowledge', false, 'handlePluginIndex', handlePluginIndex),
  noCtxTool(toolsToolDef, 'knowledge', false, 'handleTools', handleTools),
  { ...noCtxTool(tiersToolDef, 'knowledge', true, 'handleTiers', handleTiers), implements: ['arra.tiers/1'] },
  noCtxTool(tierDocsToolDef, 'knowledge', true, 'handleTierDocs', handleTierDocs),
  noCtxTool(tierSetToolDef, 'knowledge', false, 'handleTierSet', handleTierSet),
  noCtxTool(tierMoveToolDef, 'knowledge', false, 'handleTierMove', handleTierMove),
  noCtxTool(tierResolveToolDef, 'knowledge', false, 'handleTierResolve', handleTierResolve),
  noCtxTool(tierUsageToolDef, 'knowledge', true, 'handleTierUsage', handleTierUsage),
  noCtxTool(typeListToolDef, 'knowledge', true, 'handleTypeList', handleTypeList),
  noCtxTool(typeGetToolDef, 'knowledge', true, 'handleTypeGet', handleTypeGet),
  noCtxTool(typeSetToolDef, 'knowledge', false, 'handleTypeSet', handleTypeSet),
  ctxTool(handoffToolDef, 'session', false, 'handleHandoff', handleHandoff),
  ctxTool(inboxToolDef, 'session', true, 'handleInbox', handleInbox),
  noCtxTool(oracleProfileToolDef, 'oracle', true, 'handleOracleProfile', handleOracleProfile),
  ...traceToolDefs.map((def, index) => noCtxTool(def, index === 0 ? 'trace' : 'dig', traceReadOnly[index], traceHandlers[index].name, traceHandlers[index])),
  noCtxTool(oracleTraceDistillToolDef, 'trace', false, 'handleOracleTraceDistill', handleOracleTraceDistill),
  ctxTool(reflectToolDef, 'standalone', true, 'handleReflect', handleReflect),
  ctxTool(verifyToolDef, 'standalone', false, 'handleVerify', handleVerify),
  noCtxTool(mcpListToolsToolDef, 'mcp', true, 'handleMcpListTools', handleMcpListTools),
  noCtxTool(mcpCallToolDef, 'mcp', false, 'handleMcpCall', handleMcpCall),
];

export const mcpToolByName = new Map(mcpTools.map((tool) => [tool.name, tool]));
setReservedMcpToolNames(mcpToolByName.keys()); // the loader keeps a plugin off these names (#3157)

/** tools/list entry. `implements` travels in `_meta` (MCP's extension field) so a paired oracle can discover it. */
export function toMcpToolDefinition(tool: RuntimeMcpToolManifest) {
  return {
    name: tool.name, description: tool.description, inputSchema: tool.inputSchema,
    ...(tool.implements?.length ? { _meta: { 'arra/implements': tool.implements } } : {}),
  };
}

export function defaultMcpToolOrder(configOrder: string[]): string[] {
  const seen = new Set<string>();
  // ALWAYS_ON_TOOLS, not a `group === 'mcp'` scan: manifest groups are display
  // metadata (see UnifiedMcpToolManifest.group) and must not steer enablement.
  // Tools appended here are still subject to disabled_tools in the caller.
  return [GUIDE_TOOL_NAME, ...configOrder, ...ALWAYS_ON_TOOLS]
    .filter((name) => mcpToolByName.has(name) && !seen.has(name) && seen.add(name));
}
