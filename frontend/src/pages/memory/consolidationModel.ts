// Consolidation review queue: normalize suggestion payloads and derive their labels. Pure, no React.

export type ConsolidationDoc = { id: string; title: string; sourceFile?: string; type?: string; content?: string };
export type ConsolidationMetrics = { cosine?: number; ftsOverlap?: number; oldConfidence?: number; newConfidence?: number };
export type ConsolidationSuggestion = {
  id: string;
  original: ConsolidationDoc;
  suggested: ConsolidationDoc;
  confidence: number;
  reason: string;
  source: string;
  model?: string;
  metrics?: ConsolidationMetrics;
};

function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null; }
function text(value: unknown, fallback = ''): string { return typeof value === 'string' && value.trim() ? value.trim() : fallback; }
function unit(value: unknown, fallback = 0): number { const n = Number(value); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback; }

export function percent(value: number): string { return `${Math.round(value * 100)}%`; }
export function docPreview(doc: ConsolidationDoc): string { return doc.content || doc.sourceFile || doc.id; }

function docFrom(value: unknown, idFallback: string): ConsolidationDoc {
  const row = isRecord(value) ? value : {};
  const id = text(row.id ?? row.documentId ?? row.docId, idFallback);
  return {
    id,
    title: text(row.title ?? row.sourceFile ?? row.source_file, id),
    sourceFile: text(row.sourceFile ?? row.source_file, ''),
    type: text(row.type, ''),
    content: text(row.content ?? row.preview ?? row.excerpt, ''),
  };
}

function metricsFrom(value: Record<string, unknown>): ConsolidationMetrics | undefined {
  const m = isRecord(value.metrics) ? value.metrics : value;
  const next = {
    cosine: Number(m.cosine),
    ftsOverlap: Number(m.ftsOverlap ?? m.fts_overlap),
    oldConfidence: Number(m.oldConfidence ?? m.old_confidence),
    newConfidence: Number(m.newConfidence ?? m.new_confidence),
  };
  return Object.values(next).some(Number.isFinite) ? next : undefined;
}

function sourceFrom(row: Record<string, unknown>, reason: string, model: string): string {
  const source = text(row.source ?? row.provenance, '');
  if (source) return source;
  return model || reason.toLowerCase().includes('llm') ? 'sleep-time-llm' : 'similarity-sweep';
}

export function normalizeSuggestion(value: unknown): ConsolidationSuggestion | null {
  if (!isRecord(value)) return null;
  const oldId = text(value.oldId ?? value.old_id ?? value.originalId);
  const newId = text(value.newId ?? value.new_id ?? value.suggestedId);
  if (!oldId || !newId) return null;
  const reason = text(value.reason, 'Memory consolidation suggested a supersede relationship.');
  const model = text(value.model, '');
  const metrics = metricsFrom(value);
  return {
    id: text(value.id, `${oldId}->${newId}`),
    original: docFrom(value.original ?? value.old ?? value.oldDoc, oldId),
    suggested: docFrom(value.suggested ?? value.replacement ?? value.new ?? value.newDoc, newId),
    confidence: unit(value.confidence ?? value.score ?? value.cosine, 0),
    reason,
    source: sourceFrom(value, reason, model),
    ...(model ? { model } : {}),
    ...(metrics ? { metrics } : {}),
  };
}

export function suggestionsFromPayload(payload: unknown): ConsolidationSuggestion[] {
  const list = isRecord(payload) && !Array.isArray(payload) ? payload.suggestions ?? payload.items ?? payload.plans ?? [] : payload;
  return Array.isArray(list) ? list.map(normalizeSuggestion).filter((item): item is ConsolidationSuggestion => Boolean(item)) : [];
}

export function isLlmSource(item: ConsolidationSuggestion): boolean {
  return item.source.toLowerCase().includes('llm');
}

export function sourceLabel(item: ConsolidationSuggestion): string {
  return isLlmSource(item) ? `LLM ${item.model || 'review'}` : 'similarity sweep';
}

export function confidenceContext(item: ConsolidationSuggestion): string {
  const parts = [`${percent(item.confidence)} confidence`];
  const m = item.metrics;
  if (m && Number.isFinite(m.cosine)) parts.push(`cosine ${percent(m.cosine!)}`);
  if (m && Number.isFinite(m.ftsOverlap)) parts.push(`overlap ${percent(m.ftsOverlap!)}`);
  if (m && Number.isFinite(m.newConfidence)) parts.push(`new doc ${percent(m.newConfidence!)}`);
  return parts.join(' · ');
}

export function queueSummary(items: ConsolidationSuggestion[]): { pending: number; high: number; avg: number } {
  const high = items.filter((item) => item.confidence >= 0.85).length;
  const avg = items.length ? items.reduce((sum, item) => sum + item.confidence, 0) / items.length : 0;
  return { pending: items.length, high, avg };
}

/** 'high' ≥ 85%, 'medium' ≥ 65%, else 'low'. */
export function confidenceTier(score: number): 'high' | 'medium' | 'low' {
  return score >= 0.85 ? 'high' : score >= 0.65 ? 'medium' : 'low';
}
