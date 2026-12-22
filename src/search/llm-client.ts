/**
 * The small LLM client the sleep-consolidation worker shares with the ask plugin (#3136).
 *
 * It used to live in routes/ask/synthesis.ts, so a background worker imported a route folder. The ask feature is a plugin
 * now (`arra-ask`, which reaches this client through `host.llm`); the sleep-consolidation worker and `host.llm` use it,
 * so core never imports from a plugin. Same env names as before: `ORACLE_ASK_LLM` (1, true or yes) and `ORACLE_ASK_LLM_URL`.
 *
 * A private space's question and excerpts are never sent to that endpoint (#3436). The check is at the fetch, when the
 * client is CALLED, so a client built outside the space is covered too. It reads the space of the request being served:
 * a plugin's background job runs without a space and must skip private spaces itself.
 */
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { currentTenantId } from '@/middleware/tenant.ts';

export const PRIVATE_SPACE_NO_LLM = "a private space's question and excerpts are not sent to the server's LLM endpoint";
export const PRIVATE_SPACE_LLM_REFUSED = 'private_space_llm_refused';

/** No LLM for the space this call runs in. */
export const llmRefusedHere = (): boolean => isPrivateSpace(currentTenantId());
export type AskSource = {
  index: number; id: string; type: string; title: string; sourceFile: string; score: number; confidence: number;
  excerpt: string; stale: boolean; supersededBy?: string; supersededAt?: string | null; supersededReason?: string | null;
  entityMatches?: string[]; chunk?: { index?: number; lineStart?: number; lineEnd?: number };
  /** Found by a keyword match (fts or hybrid). A MATCH is evidence whatever its bm25 size, which is ~0 in a tiny corpus. */
  keyword?: boolean;
};
export type AskPrompt = { instruction: string; question: string; sources: AskSource[] };
/** `signal`: host.llm passes the plugin handler's, so a timed-out handler stops the request. */
export type AskClient = (prompt: AskPrompt, signal?: AbortSignal) => Promise<unknown>;

export function envAskClient(env: Record<string, string | undefined> = process.env): AskClient | undefined {
  const enabled = ['1', 'true', 'yes'].includes(String(env.ORACLE_ASK_LLM ?? '').toLowerCase());
  const url = env.ORACLE_ASK_LLM_URL?.trim();
  if (!enabled || !url) return undefined;
  return async (prompt, signal) => {
    if (llmRefusedHere()) throw Object.assign(new Error(PRIVATE_SPACE_NO_LLM), { status: 400, code: PRIVATE_SPACE_LLM_REFUSED });
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(prompt), ...(signal ? { signal } : {}) });
    if (!response.ok) throw new Error(`ask LLM endpoint failed (${response.status})`);
    return response.text();
  };
}
