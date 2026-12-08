import { retrieveAskEvidence } from '@/search/ask-evidence.ts';
import {
  citationsFrom,
  envAskClient,
  rankAskResults,
  sourcesFrom,
  synthesize,
  warningsFrom,
  type AskClient,
} from './synthesis.ts';

export type AskDeps = { client?: AskClient; now?: () => Date };
export type AskInput = {
  q?: string;
  question?: string;
  type?: string;
  limit?: number;
  project?: string;
  cwd?: string;
  model?: string;
  asOf?: string;
  llm?: boolean;
};
export type AskResult = { status: number; body: Record<string, unknown> };

function sanitize(q: string): string {
  return q.replace(/<[^>]*>/g, '').replace(/[\x00-\x1f]/g, '').trim();
}

function limitOf(value: number | undefined): number {
  if (!Number.isFinite(value ?? NaN)) return 8;
  return Math.max(1, Math.min(20, Math.floor(value as number)));
}

export async function answerOracleAsk(body: AskInput, deps: AskDeps = {}): Promise<AskResult> {
  const q = sanitize(body.question ?? body.q ?? '');
  if (!q) return { status: 400, body: { error: 'Invalid query: empty after sanitization' } };

  const limit = limitOf(body.limit);
  const evidence = await retrieveAskEvidence({ q, limit, type: body.type, project: body.project, cwd: body.cwd, model: body.model, asOf: body.asOf });
  if (!evidence.ok) return { status: evidence.status, body: { error: evidence.error } };
  const sources = sourcesFrom(rankAskResults(evidence.results), limit);
  const client = body.llm === false ? undefined : deps.client ?? envAskClient();
  const synthesis = await synthesize(q, sources, client);
  return {
    status: 200,
    body: {
      query: q,
      answer: synthesis.answer,
      citations: citationsFrom(synthesis.citations, sources),
      citationIndexes: synthesis.citations,
      warnings: warningsFrom(sources, evidence.warning, synthesis.noEvidence),
      noEvidence: synthesis.noEvidence,
      mode: synthesis.mode,
      generatedAt: deps.now?.().toISOString() ?? new Date().toISOString(),
      ...evidence.asOf,
      search: { total: evidence.total, limit, vectorAvailable: evidence.vectorAvailable, warning: evidence.warning },
      sources,
    },
  };
}
