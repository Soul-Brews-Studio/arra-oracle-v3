import type { InvokeContext, InvokeResult } from '../../plugin/types.ts';

// The unified runtime (src/plugins/unified-*.ts) hands a plugin more than the CLI's InvokeContext/InvokeResult describe.
type UnifiedContext = Omit<InvokeContext, 'source'> & {
  source: InvokeContext['source'] | 'lifecycle';
  request?: { method?: string };
  body?: unknown;
  server?: { logger?: { info(message: string): void } };
  lifecycle?: string;
};
type UnifiedResult = InvokeResult & { body?: unknown };

export default async function handler(ctx: UnifiedContext): Promise<UnifiedResult> {
  if (ctx.source === 'api') {
    return {
      ok: true,
      body: {
        ok: true,
        plugin: 'unified-example',
        source: ctx.source,
        method: ctx.request?.method ?? 'GET',
        body: ctx.body ?? null,
      },
    };
  }

  if (ctx.source === 'lifecycle') {
    ctx.server?.logger?.info(`[unified-example] ${ctx.lifecycle}`);
    return { ok: true };
  }

  return {
    ok: true,
    output: 'Hello from the unified-example plugin (cli surface)',
  };
}
