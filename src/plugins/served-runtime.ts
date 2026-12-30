/**
 * The plugin runtime this process serves, for code that runs inside the server but is not handed the runtime: the plugin MCP
 * tools (src/tools/plugins.ts, plugin-switch.ts). They call the same routes as REST in-process, and without the runtime a
 * switch was saved but nothing was reloaded: the plugin's timers and server process ran on until the next restart.
 * Set by src/server.ts at start. Unset in a stdio process and in tests, where nothing is reloaded.
 */
import type { UnifiedRuntime } from './unified-loader.ts';
import type { UnifiedRuntimeRef } from './runtime-routes.ts';

let served: UnifiedRuntimeRef<UnifiedRuntime> | undefined;

export function setServedRuntime(ref: UnifiedRuntimeRef<UnifiedRuntime> | undefined): void { served = ref; }

/** Route options that read the served runtime at each call, not when the routes are built. */
export const servedRuntimeOptions = { get runtimeRef() { return served; } };
