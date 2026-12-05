// Pure view-model for the Ask page: response normalisation, citation tokens, warning labels.
// No DOM, no fetch — see api/ask.ts for the request and AskPage.tsx for the view.

export type AskCitation = {
  index: number; id: string; title: string; sourceFile: string; excerpt: string;
  score?: number; confidence?: number; stale?: boolean;
};
export type AskSource = AskCitation & {
  type?: string; supersededBy?: string; supersededReason?: string | null; entityMatches?: string[];
};
export type AskResponse = {
  query: string; answer: string; citations: AskCitation[]; citationIndexes: number[]; warnings: string[];
  noEvidence: boolean; mode?: string; generatedAt?: string; asOf?: string;
  search?: { total?: number; limit?: number }; sources: AskSource[];
};
export type AskRequest = { question: string; asOf?: string; limit?: number };
export type Token = { text: string; citation?: number };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** /api/x answers `{success, data}`; older servers answer the payload bare. Accept both. */
export function unwrapEnvelope(payload: unknown): unknown {
  if (isRecord(payload) && 'success' in payload && isRecord(payload.data)) return payload.data;
  return payload;
}

export function askErrorMessage(payload: unknown, status: number): string {
  if (isRecord(payload) && typeof payload.error === 'string') return payload.error;
  return `Ask returned ${status}`;
}

/** The datetime-local picker gives local wall-clock time; the API wants ISO. Unparseable input passes through. */
export function asOfInputToIso(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : trimmed;
}

/** Split an answer into text runs and `[n]` citation markers. */
export function answerTokens(answer: string): Token[] {
  const tokens: Token[] = [];
  const pattern = /\[(\d{1,3})\]/g;
  let cursor = 0;
  for (let match = pattern.exec(answer); match; match = pattern.exec(answer)) {
    if (match.index > cursor) tokens.push({ text: answer.slice(cursor, match.index) });
    tokens.push({ text: match[0], citation: Number(match[1]) });
    cursor = match.index + match[0].length;
  }
  if (cursor < answer.length) tokens.push({ text: answer.slice(cursor) });
  return tokens.length ? tokens : [{ text: answer }];
}

export function warningLabel(warning: string): string {
  if (warning === 'no_evidence_found') return 'No evidence found';
  if (/superseded|stale/i.test(warning)) return 'Stale or superseded evidence';
  if (/low confidence/i.test(warning)) return 'Low-confidence evidence';
  if (/vector search is off/i.test(warning)) return 'Keyword-only search';
  return 'Retrieval warning';
}

export function confidenceLabel(confidence?: number): string {
  return confidence === undefined ? '—' : `${Math.round(confidence * 100)}%`;
}

export function askSummary(response: AskResponse | null): string {
  if (!response) return 'Cited answers from indexed Oracle memory';
  const n = response.citationIndexes.length;
  const w = response.warnings.length;
  return `${n} citation${n === 1 ? '' : 's'} · ${w} warning${w === 1 ? '' : 's'}`;
}

export function askMetaLine(response: AskResponse): string {
  const parts = [
    `${response.mode || 'ask'} mode`,
    `${response.search?.total ?? response.sources.length} retrieved`,
    response.generatedAt ? `generated ${new Date(response.generatedAt).toLocaleString()}` : 'live answer',
  ];
  if (response.asOf) parts.push(`as of ${response.asOf}`);
  return parts.join(' · ');
}

const text = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
const num = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};
const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String).filter(Boolean) : []);

export function normalizeSource(value: unknown, index: number): AskSource {
  const row = isRecord(value) ? value : {};
  return {
    index: num(row.index) ?? index,
    id: text(row.id, `source-${index}`),
    title: text(row.title, `Source ${index}`),
    sourceFile: text(row.sourceFile ?? row.source_file),
    excerpt: text(row.excerpt ?? row.content),
    score: num(row.score),
    confidence: num(row.confidence),
    stale: Boolean(row.stale),
    type: text(row.type),
    supersededBy: text(row.supersededBy ?? row.superseded_by),
    supersededReason: text(row.supersededReason ?? row.superseded_reason),
    entityMatches: list(row.entityMatches ?? row.entity_matches),
  };
}

export function normalizeAskResponse(value: unknown): AskResponse {
  const row = isRecord(value) ? value : {};
  const citations = Array.isArray(row.citations) ? row.citations.map((s, i) => normalizeSource(s, i + 1)) : [];
  const sources = Array.isArray(row.sources) ? row.sources.map((s, i) => normalizeSource(s, i + 1)) : citations;
  return {
    query: text(row.query),
    answer: text(row.answer),
    citations,
    citationIndexes: Array.isArray(row.citationIndexes)
      ? row.citationIndexes.map(Number).filter(Number.isFinite)
      : citations.map((c) => c.index),
    warnings: list(row.warnings),
    noEvidence: Boolean(row.noEvidence ?? row.no_evidence),
    mode: text(row.mode),
    generatedAt: text(row.generatedAt ?? row.generated_at),
    asOf: text(row.asOf),
    search: isRecord(row.search) ? { total: num(row.search.total), limit: num(row.search.limit) } : undefined,
    sources,
  };
}
