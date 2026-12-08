import type { ToolGroupConfig } from '../config/tool-groups.ts';
import type { UnifiedRuntime } from '../plugins/unified-loader.ts';
import type { UnifiedRuntimeRef } from '../plugins/runtime-routes.ts';
import { OracleMCPServer } from './server.ts';
import { remoteableMcpToolNames, remoteHttpToolGroups } from './http-policy.ts';
import { remoteMcpPolicy } from './remote-policy.ts';

type Env = Record<string, string | undefined>;

export type HttpOracleMcpServerOptions = {
  env?: Env;
  readOnly?: boolean;
  toolGroups?: ToolGroupConfig;
  /** The server's live plugin runtime: /mcp serves its tools and follows its hot reloads. Without one the endpoint loads the plugin folders itself. */
  runtimeRef?: UnifiedRuntimeRef<UnifiedRuntime>;
};

export function createHttpOracleMcpServer(options: HttpOracleMcpServerOptions = {}): OracleMCPServer {
  const env = options.env ?? process.env;
  return new OracleMCPServer({
    readOnly: options.readOnly ?? env.ORACLE_READ_ONLY === 'true',
    toolGroups: remoteHttpToolGroups(options.toolGroups),
    remote: remoteMcpPolicy(remoteableMcpToolNames, env),
    unifiedRuntimeRef: options.runtimeRef,
    installSignalHandlers: false,
  });
}
