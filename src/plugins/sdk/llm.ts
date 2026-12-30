/**
 * `host.llm` (#3153): the ask client of `POST /api/ask` (`ORACLE_ASK_LLM=1`, `ORACLE_ASK_LLM_URL`), so a plugin that
 * summarises or judges (the sleep and consolidation workers) uses the endpoint the operator configured and never holds a
 * key. The client is src/search/llm-client.ts (moved out of `routes/ask/` by #3136).
 *
 * In a private space `available()` is false, so a caller skips the LLM, and the client refuses at its fetch (#3436).
 *
 * `signal` is the handler's `ctx.signal` unless the call passes its own: when it aborts, the HTTP request is aborted
 * and `ask` rejects, so a timed-out handler does not leave a request running.
 */
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import type { HostLlm, HostLlmPrompt } from './types.ts';

type Client = (prompt: HostLlmPrompt & { sources: unknown[] }, signal?: AbortSignal) => Promise<unknown>;

let override: (() => Client | undefined) | null = null;
/** Tests: a client of their own (or none) instead of the environment's. */
export function setHostLlmClient(make: (() => Client | undefined) | null): void { override = make; }

async function askClient(): Promise<Client | undefined> {
  if (override) return override();
  return (await import('@/search/llm-client.ts')).envAskClient() as Client | undefined;
}

export function createHostLlm(defaultSignal?: AbortSignal): HostLlm {
  return {
    available: () => isPrivateSpace(currentTenantId()) ? false : override
      ? override() !== undefined
      : ['1', 'true', 'yes'].includes(String(process.env.ORACLE_ASK_LLM ?? '').toLowerCase()) && Boolean(process.env.ORACLE_ASK_LLM_URL?.trim()),
    ask: async (prompt, opts) => {
      if (!prompt || typeof prompt.instruction !== 'string' || typeof prompt.question !== 'string') throw new Error('host.llm.ask needs { instruction, question, sources? }');
      const signal = opts?.signal ?? defaultSignal;
      signal?.throwIfAborted();
      const client = await askClient();
      if (!client) throw new Error('host.llm is not configured: set ORACLE_ASK_LLM=1 and ORACLE_ASK_LLM_URL on the server');
      signal?.throwIfAborted(); // it may have aborted while the client module loaded
      const call = client({ ...prompt, sources: prompt.sources ?? [] }, signal);
      if (!signal) return call;
      let onAbort!: () => void;
      const aborted = new Promise<never>((_, reject) => { onAbort = () => reject(signal.reason ?? new Error('aborted')); signal.addEventListener('abort', onAbort, { once: true }); });
      try { return await Promise.race([call, aborted]); } finally { signal.removeEventListener('abort', onAbort); call.catch(() => {}); }
    },
  };
}
