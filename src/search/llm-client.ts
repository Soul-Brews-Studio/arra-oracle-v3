/**
 * The small LLM client the sleep-consolidation worker shares with the ask plugin (#3136).
 *
 * It used to live in routes/ask/synthesis.ts, so a background worker imported a route folder. The ask feature is a plugin
 * now (`arra-ask`, which carries its own copy of this client); core keeps this one for the worker, so core never imports
 * from a plugin. Same env names as before: `ORACLE_ASK_LLM` (1, true or yes) and `ORACLE_ASK_LLM_URL`.
 */
export type AskSource = {
  index: number; id: string; type: string; title: string; sourceFile: string; score: number; confidence: number;
  excerpt: string; stale: boolean; supersededBy?: string; supersededAt?: string | null; supersededReason?: string | null;
  entityMatches?: string[]; chunk?: { index?: number; lineStart?: number; lineEnd?: number };
  /** Found by a keyword match (fts or hybrid). A MATCH is evidence whatever its bm25 size, which is ~0 in a tiny corpus. */
  keyword?: boolean;
};
export type AskPrompt = { instruction: string; question: string; sources: AskSource[] };
export type AskClient = (prompt: AskPrompt) => Promise<unknown>;

export function envAskClient(env: Record<string, string | undefined> = process.env): AskClient | undefined {
  const enabled = ['1', 'true', 'yes'].includes(String(env.ORACLE_ASK_LLM ?? '').toLowerCase());
  const url = env.ORACLE_ASK_LLM_URL?.trim();
  if (!enabled || !url) return undefined;
  return async (prompt) => {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(prompt) });
    if (!response.ok) throw new Error(`ask LLM endpoint failed (${response.status})`);
    return response.text();
  };
}
