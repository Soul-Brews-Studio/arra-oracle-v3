import type { LoadedPlugin, InvokeContext, InvokeResult, ResolvedCliCommand } from "./types.ts";

function timeoutMs(): number {
  return Number(process.env.ARRA_PLUGIN_TIMEOUT_MS ?? 5000);
}

type PluginModule = Record<string, unknown> & { default?: unknown };
/** A plugin may open a database, and the SQLite that can load extensions has to be chosen before the first one is (#3056). */
async function load(entryPath: string): Promise<PluginModule> {
  await import("../../../src/db/sqlite-runtime.ts");
  return await import(entryPath) as PluginModule;
}
type Handler = (ctx: InvokeContext) => InvokeResult | Promise<InvokeResult>;

async function invokeHandler(label: string, handler: unknown, ctx: InvokeContext): Promise<InvokeResult> {
  if (typeof handler !== "function") {
    return { ok: false, error: `${label}: handler must be a function` };
  }
  const ms = timeoutMs();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<InvokeResult>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([(handler as Handler)(ctx), tooLate]) ?? { ok: true };
  } finally {
    clearTimeout(timer); // a timer that is left keeps the program open until it rings
  }
}

export async function invokePlugin(plugin: LoadedPlugin, ctx: InvokeContext): Promise<InvokeResult> {
  try {
    const mod = await load(plugin.entryPath);
    return await invokeHandler(`plugin ${plugin.manifest.name}`, mod.default, ctx);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function invokePluginCommand(command: ResolvedCliCommand, ctx: InvokeContext): Promise<InvokeResult> {
  try {
    const mod = await load(command.plugin.entryPath);
    const handler = command.handler ? mod[command.handler] : mod.default;
    return await invokeHandler(`plugin ${command.plugin.manifest.name} command ${command.command}`, handler, ctx);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
