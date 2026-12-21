import type { EmbeddingProviderType } from './types.ts';

/** The backends core builds (#3125 took the cloud ones out). A `remote` service is priced by its provider, not here. */
export type CostProvider = Extract<EmbeddingProviderType, 'ollama' | 'local' | 'remote'>;

export interface CostEstimateInput {
  docs: number;
  tokensPerDoc?: number;
  provider?: CostProvider;
  model?: string;
}

export interface CostEstimate {
  docs: number;
  tokensPerDoc: number;
  totalTokens: number;
  provider: CostProvider;
  model: string;
  estimatedUsd: number;
  formula: string;
  note: string;
}

export type CostEstimateComparison = Partial<Record<CostProvider, CostEstimate>>;

export interface FallbackCostEstimate {
  providers: CostProvider[];
  estimates: CostEstimate[];
  worstCaseUsd: number;
  summary: string;
}

const DEFAULT_TOKENS_PER_DOC = 500;

const PRICE_PER_MILLION: Record<CostProvider, number> = {
  ollama: 0,
  local: 0,
  remote: 0,
};

const DEFAULT_MODEL: Record<CostProvider, string> = {
  ollama: 'nomic-embed-text',
  local: 'nomic-embed-text',
  remote: 'remote-embedder',
};

export const COST_PROVIDERS: readonly CostProvider[] = [
  'ollama',
  'local',
  'remote',
];

export function estimateEmbeddingCost(input: CostEstimateInput): CostEstimate {
  const docs = Math.max(0, Math.floor(input.docs));
  const tokensPerDoc = Math.max(1, Math.floor(input.tokensPerDoc ?? DEFAULT_TOKENS_PER_DOC));
  const provider = input.provider ?? 'ollama';
  const model = input.model || DEFAULT_MODEL[provider];
  const totalTokens = docs * tokensPerDoc;
  const estimatedUsd = Number(((totalTokens / 1_000_000) * PRICE_PER_MILLION[provider]).toFixed(4));
  return {
    docs,
    tokensPerDoc,
    totalTokens,
    provider,
    model,
    estimatedUsd,
    formula: `${docs.toLocaleString()} docs × ~${tokensPerDoc.toLocaleString()} tokens/doc ≈ ${compactTokens(totalTokens)} tokens`,
    note: noteFor(provider),
  };
}

export function estimateEmbeddingCosts(
  input: CostEstimateInput,
  providers: readonly CostProvider[],
): CostEstimateComparison {
  const unique = providers.filter((provider, index) => providers.indexOf(provider) === index);
  return Object.fromEntries(unique.map((provider) => [
    provider,
    estimateEmbeddingCost({
      ...input,
      provider,
      model: input.provider === provider ? input.model : undefined,
    }),
  ])) as CostEstimateComparison;
}

export function estimateFallbackChainCost(
  input: CostEstimateInput,
  providers: readonly CostProvider[],
): FallbackCostEstimate {
  const chain = uniqueProviders(providers.length ? providers : [input.provider ?? 'ollama']);
  const estimates = chain.map((provider) => estimateEmbeddingCost({
    ...input,
    provider,
    model: input.provider === provider ? input.model : undefined,
  }));
  const worstCaseUsd = Number(Math.max(0, ...estimates.map((item) => item.estimatedUsd)).toFixed(4));
  return {
    providers: chain,
    estimates,
    worstCaseUsd,
    summary: fallbackSummary(chain, worstCaseUsd),
  };
}

export function isCostProvider(value: string): value is CostProvider {
  return (COST_PROVIDERS as readonly string[]).includes(value);
}

export function recommendEmbeddingModel(docs: number, availableProviders: string[] = []): string {
  const available = new Set(availableProviders);
  if (docs < 10_000) return 'Any configured embedding model should work for this corpus size.';
  if (docs <= 100_000) {
    if (available.has('ollama') || available.has('local')) return 'Ollama/local embeddings are recommended to avoid remote cost.';
    return 'No local embedder was detected: a remote embedding service is priced by its provider, so review the cost first.';
  }
  return 'Use Ollama/local embeddings with GPU acceleration for large indexes.';
}

function compactTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${Number((tokens / 1_000_000).toFixed(1))}M`;
  if (tokens >= 1_000) return `${Number((tokens / 1_000).toFixed(1))}K`;
  return String(tokens);
}

function noteFor(provider: CostProvider): string {
  if (provider === 'ollama' || provider === 'local') return 'Local/Ollama estimate excludes hardware and electricity costs.';
  return 'Remote provider pricing depends on the configured service.';
}

function uniqueProviders(providers: readonly CostProvider[]): CostProvider[] {
  return providers.filter((provider, index) => providers.indexOf(provider) === index);
}

function fallbackSummary(providers: readonly CostProvider[], worstCaseUsd: number): string {
  const chain = providers.join(' → ');
  if (worstCaseUsd === 0) return `Fallback chain ${chain} stays free/local for this estimate.`;
  return `Fallback chain ${chain} worst-case remote spend: $${worstCaseUsd.toFixed(4)}.`;
}
