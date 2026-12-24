import { assertMasterOnlySpelling } from './master-only-spelling.ts';
import type { ServerPluginTier } from '../server/plugin/types.ts';
import { assertInterfaceIds } from '../federation/interface.ts';
import { validatePluginConfig, type JsonSchema } from './config-schema.ts';
import { validateExportFormatManifests, type UnifiedExportFormatManifest } from './export-format-manifest.ts';
import { validateEmbedderManifest, type UnifiedEmbedderManifest } from './embedder-manifest.ts';
import { validateHostManifest, validateTimeoutMs } from './sdk/manifest.ts';
import { validateI18nManifest } from './sdk/i18n-manifest.ts';
import type { PluginHostManifest } from './sdk/types.ts';
import { asArray, assertAbsolutePath, assertMethods, assertOptionalBoolean, assertOptionalHandler, assertStringArray, assertStringRecord, isNonBlankString, isRecord } from './manifest-assert.ts';
import { validateDbManifest, type UnifiedDbManifest } from './db-manifest.ts';
import { parseDepends } from './dependency-spec.ts';

export type UnifiedPluginSurface = 'mcpTools' | 'apiRoutes' | 'proxy' | 'server' | 'menu' | 'cliSubcommands' | 'exportFormats';

export type UnifiedHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'HEAD' | 'ALL';

export interface UnifiedMcpToolManifest {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: string;
  /** INERT display metadata — unvalidated, steers no enablement; that lives in src/config/tool-groups*.ts (#2822). */
  group?: string;
  readOnly?: boolean;
  enabled?: boolean;
  enabledByDefault?: boolean;
  /** `false` keeps the tool off remote MCP (Streamable HTTP /mcp); stdio MCP still lists it. Default: served on both (#3157). */
  remote?: boolean;
  /** How long the handler may run, ms (default 5000, ARRA_PLUGIN_TIMEOUT_MS): LLM calls and uploads need more. */
  timeoutMs?: number;
  /** Federation interfaces this tool implements, e.g. ["arra.search/1"] (src/federation/interfaces.ts). Sent in tools/list as _meta["arra/implements"]. */
  implements?: string[];
  masterOnly?: boolean; // as on apiRoutes: no member token and no paired oracle sees or calls it
}

export interface UnifiedApiRouteManifest {
  path: string;
  methods?: UnifiedHttpMethod[];
  handler?: string;
  timeoutMs?: number; // as on mcpTools
  /** The handler gets the body's bytes untouched (`ctx.rawBody`), whatever the content type; core parses nothing. See src/plugins/raw-body.ts. */
  rawBody?: boolean;
  masterOnly?: boolean; // only the owner of this server may call it (src/plugins/master-only.ts)
}

export interface UnifiedProxyManifest {
  path: string;
  targetEnv: string;
  stripPrefix?: boolean;
  masterOnly?: boolean; // as on apiRoutes
  methods?: UnifiedHttpMethod[];
}

export interface UnifiedServerManifest {
  command: string;
  args?: string[];
  env?: Record<string, string>;
  healthPath?: string;
  autostart?: boolean;
  masterOnly?: boolean; // as on apiRoutes
}

export type PublicUnifiedServerManifest = Omit<UnifiedServerManifest, 'env'>;

export interface UnifiedMenuManifest {
  label: string;
  path: string;
  group?: 'main' | 'tools' | 'hidden';
  order?: number;
  icon?: string;
}

export interface UnifiedCliSubcommandManifest {
  command: string;
  help: string;
  handler?: string;
}

export interface UnifiedLifecycleManifest { init?: string; destroy?: string; start?: boolean; stop?: boolean; }

export interface UnifiedPluginManifest {
  name: string;
  version: string;
  entry: string;
  sdk?: string;
  tier?: ServerPluginTier;
  enabled?: boolean;
  description?: string;
  depends?: Array<string | Record<string, string>> | Record<string, string>; // names, or { name: range }: dependency-spec.ts
  provides?: string[]; // what it offers; derived from its surfaces when absent (src/plugins/provides.ts)
  config?: unknown;
  configSchema?: JsonSchema;
  mcpTools?: UnifiedMcpToolManifest[];
  apiRoutes?: UnifiedApiRouteManifest[];
  proxy?: UnifiedProxyManifest[];
  server?: UnifiedServerManifest;
  host?: PluginHostManifest; // what `ctx.host` holds for this plugin (src/plugins/sdk/host.ts)
  i18n?: Record<string, string>; // { en: 'locales/en.json', th: ... }: its catalogs, merged under `<plugin>.*` (sdk/i18n-manifest.ts)
  embedder?: UnifiedEmbedderManifest; // with `server`: registered as the embedding service embed:<name> (embedder-registration.ts)
  menu?: UnifiedMenuManifest[];
  cliSubcommands?: UnifiedCliSubcommandManifest[];
  exportFormats?: UnifiedExportFormatManifest[];
  db?: UnifiedDbManifest; // the plugin's own tables and migrations (db-manifest.ts, plugin-db.ts)
  api?: { path: string; methods?: UnifiedHttpMethod[]; masterOnly?: boolean };
  lifecycle?: UnifiedLifecycleManifest;
  seedMenu?: boolean;
  cli?: { command: string; help: string; handler?: string };
}

export interface NormalizedUnifiedPluginManifest extends Omit<UnifiedPluginManifest, 'api' | 'cli' | 'seedMenu' | 'depends'> {
  sdk: string;
  depends: string[]; // the names, whichever form plugin.json used
  dependRanges?: Record<string, string>; // the ranges written for some of them
  apiRoutes: UnifiedApiRouteManifest[];
  mcpTools: UnifiedMcpToolManifest[];
  proxy: UnifiedProxyManifest[];
  menu: UnifiedMenuManifest[];
  cliSubcommands: UnifiedCliSubcommandManifest[];
  exportFormats: UnifiedExportFormatManifest[];
}

const NAME_RE = /^[a-z0-9-]+$/;
const SEMVER_RE = /^\d+\.\d+\.\d+/;
const TOOL_RE = /^[a-z][a-z0-9_]*$/;

export function normalizeUnifiedPluginManifest(raw: unknown): NormalizedUnifiedPluginManifest {
  if (!isRecord(raw)) throw new Error('manifest must be a JSON object');
  assertMasterOnlySpelling(raw);
  const manifest = raw as unknown as UnifiedPluginManifest;

  if (!manifest.name || !NAME_RE.test(manifest.name)) {
    throw new Error(`manifest.name must match ${NAME_RE}, got: ${JSON.stringify(manifest.name)}`);
  }
  if (!manifest.version || !SEMVER_RE.test(manifest.version)) {
    throw new Error(`manifest.version must be semver, got: ${JSON.stringify(manifest.version)}`);
  }
  if (!manifest.entry || typeof manifest.entry !== 'string') throw new Error('manifest.entry must be a string path');
  assertStringArray(manifest.provides, 'provides');
  const depends = parseDepends(manifest.depends);

  const apiRoutes = [...asArray(manifest.apiRoutes)];
  if (manifest.api) apiRoutes.push({ path: manifest.api.path, methods: manifest.api.methods, handler: 'default', masterOnly: manifest.api.masterOnly });

  const cliSubcommands = [...asArray(manifest.cliSubcommands)];
  if (manifest.cli) cliSubcommands.push({ command: manifest.cli.command, help: manifest.cli.help, handler: manifest.cli.handler ?? 'default' });

  const menu = [...asArray(manifest.menu)];
  const mcpTools = asArray(manifest.mcpTools);
  const proxy = asArray(manifest.proxy);
  const exportFormats = asArray(manifest.exportFormats);

  for (const tool of mcpTools) {
    if (!TOOL_RE.test(tool.name)) throw new Error(`mcpTools.name must match ${TOOL_RE}, got: ${JSON.stringify(tool.name)}`);
    if (!tool.description || typeof tool.description !== 'string') throw new Error(`mcpTools.${tool.name}.description must be a string`);
    if (!isRecord(tool.inputSchema)) throw new Error(`mcpTools.${tool.name}.inputSchema must be an object`);
    if (!tool.handler || typeof tool.handler !== 'string') throw new Error(`mcpTools.${tool.name}.handler must be a string`);
    assertOptionalBoolean(tool.readOnly, `mcpTools.${tool.name}.readOnly`);
    assertOptionalBoolean(tool.enabled, `mcpTools.${tool.name}.enabled`);
    assertOptionalBoolean(tool.enabledByDefault, `mcpTools.${tool.name}.enabledByDefault`);
    assertOptionalBoolean(tool.remote, `mcpTools.${tool.name}.remote`); assertOptionalBoolean(tool.masterOnly, `mcpTools.${tool.name}.masterOnly`);
    validateTimeoutMs(tool.timeoutMs, `mcpTools.${tool.name}.timeoutMs`);
    assertInterfaceIds(tool.implements, `mcpTools.${tool.name}.implements`);
  }
  for (const route of apiRoutes) {
    assertAbsolutePath(route.path, 'apiRoutes.path');
    assertMethods(route.methods, 'apiRoutes.methods');
    assertOptionalHandler(route.handler, 'apiRoutes.handler');
    validateTimeoutMs(route.timeoutMs, `apiRoutes.${route.path}.timeoutMs`);
    validateRawBody(route); assertOptionalBoolean(route.masterOnly, 'apiRoutes.masterOnly');
  }
  for (const item of proxy) {
    assertAbsolutePath(item.path, 'proxy.path');
    if (!isNonBlankString(item.targetEnv)) throw new Error('proxy.targetEnv must be a string');
    assertMethods(item.methods, 'proxy.methods'); assertOptionalBoolean(item.masterOnly, 'proxy.masterOnly');
  }
  if (manifest.server) {
    if (!isNonBlankString(manifest.server.command)) throw new Error('server.command must be a string');
    assertStringArray(manifest.server.args, 'server.args');
    assertStringRecord(manifest.server.env, 'server.env');
    if (manifest.server.healthPath !== undefined) assertAbsolutePath(manifest.server.healthPath, 'server.healthPath');
    assertOptionalBoolean(manifest.server.autostart, 'server.autostart'); assertOptionalBoolean(manifest.server.masterOnly, 'server.masterOnly');
  }
  validateEmbedderManifest(manifest.embedder); validateDbManifest(manifest.db, manifest.name);
  validateHostManifest(manifest.host); validateI18nManifest(manifest.i18n);
  for (const item of menu) {
    assertAbsolutePath(item.path, 'menu.path');
    if (!isNonBlankString(item.label)) throw new Error('menu.label must be a string');
  }
  for (const command of cliSubcommands) {
    if (!isNonBlankString(command.command)) throw new Error('cliSubcommands.command must be a string');
    if (!isNonBlankString(command.help)) throw new Error('cliSubcommands.help must be a string');
    assertOptionalHandler(command.handler, 'cliSubcommands.handler');
  }
  if (manifest.cli) assertOptionalHandler(manifest.cli.handler, 'cli.handler');
  validateExportFormatManifests(exportFormats);
  if (manifest.configSchema !== undefined) validatePluginConfig(manifest.config ?? {}, manifest.configSchema, manifest.name);

  if (manifest.lifecycle) {
    const { init, destroy, start, stop } = manifest.lifecycle;
    assertOptionalHandler(init, 'lifecycle.init');
    assertOptionalHandler(destroy, 'lifecycle.destroy');
    if (start !== undefined && typeof start !== 'boolean') throw new Error('lifecycle.start must be a boolean');
    if (stop !== undefined && typeof stop !== 'boolean') throw new Error('lifecycle.stop must be a boolean');
  }

  return {
    ...manifest,
    sdk: manifest.sdk ?? '^0.0.1',
    depends: depends.names,
    ...(Object.keys(depends.ranges).length ? { dependRanges: depends.ranges } : {}),
    apiRoutes,
    mcpTools,
    proxy,
    menu,
    cliSubcommands,
    exportFormats,
  };
}

export function manifestSurfaces(manifest: NormalizedUnifiedPluginManifest): UnifiedPluginSurface[] {
  const surfaces: UnifiedPluginSurface[] = [];
  if (manifest.mcpTools.some((tool) => tool.enabled !== false)) surfaces.push('mcpTools');
  if (manifest.apiRoutes.length) surfaces.push('apiRoutes');
  if (manifest.proxy.length) surfaces.push('proxy');
  if (manifest.server) surfaces.push('server');
  if (manifest.menu.length) surfaces.push('menu');
  if (manifest.cliSubcommands.length) surfaces.push('cliSubcommands');
  if (manifest.exportFormats.length) surfaces.push('exportFormats');
  return surfaces;
}

export function mcpToolNamesForToggle(manifest: NormalizedUnifiedPluginManifest): string[] {
  return manifest.mcpTools.filter((tool) => tool.enabled !== false).map((tool) => tool.name);
}

export function publicUnifiedServerManifest(server?: UnifiedServerManifest): PublicUnifiedServerManifest | undefined {
  if (!server) return undefined;
  return { command: server.command, args: server.args, healthPath: server.healthPath, autostart: server.autostart };
}

/** `rawBody` is a boolean, and only a route that can carry a body may ask for one. */
function validateRawBody(route: UnifiedApiRouteManifest): void {
  if (route.rawBody === undefined) return;
  if (typeof route.rawBody !== 'boolean') throw new Error(`apiRoutes.${route.path}.rawBody must be a boolean`);
  if (route.rawBody && !(route.methods ?? []).some((method) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase()))) {
    throw new Error(`apiRoutes.${route.path}.rawBody needs a POST, PUT, PATCH or DELETE in methods (a GET has no body)`);
  }
}
