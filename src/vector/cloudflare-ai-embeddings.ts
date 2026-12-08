/**
 * Cloudflare Workers AI embedding provider (REST). It stayed in core when the Vectorize adapters moved to the
 * arra-vector-cloudflare plugin (#3143): any engine can embed with Workers AI (ORACLE_EMBEDDER=cloudflare-ai).
 * Model: @cf/baai/bge-m3 (multilingual, 1024 dimensions).
 */

import type { EmbeddingProvider, EmbedType } from './types.ts';

const CF_MODEL = '@cf/baai/bge-m3';
const CF_DIMENSIONS = 1024;
const BATCH_SIZE = 20; // Thai text uses 2-3x tokens, keep under 60K limit

/**
 * Cloudflare Workers AI Embedding Provider
 * Works via REST API from any runtime.
 */
export class CloudflareAIEmbeddings implements EmbeddingProvider {
  readonly name = 'cloudflare-ai';
  readonly dimensions = CF_DIMENSIONS;
  private accountId: string;
  private apiToken: string;
  private model: string;

  constructor(config: { accountId?: string; apiToken?: string; model?: string } = {}) {
    this.accountId = config.accountId || process.env.CLOUDFLARE_ACCOUNT_ID || '';
    this.apiToken = config.apiToken || process.env.CLOUDFLARE_API_TOKEN || '';
    this.model = config.model || process.env.ORACLE_EMBEDDING_MODEL || CF_MODEL;

    if (!this.accountId || !this.apiToken) {
      throw new Error('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN required for Cloudflare AI embeddings');
    }
  }

  async embed(texts: string[], _type?: EmbedType): Promise<number[][]> {
    if (!texts.length) return [];

    const allEmbeddings: number[][] = [];

    // Batch to stay under token limits
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE);
      // Truncate each text to ~3000 chars (safe for Thai)
      const truncated = batch.map(t => t.length > 3000 ? t.slice(0, 3000) : t);

      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/ai/run/${this.model}`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ text: truncated }),
        }
      );

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Cloudflare AI error: ${error}`);
      }

      const data = await response.json() as {
        result: { shape: number[]; data: number[][] };
        success: boolean;
      };

      if (!data.success || !data.result?.data) {
        throw new Error('Cloudflare AI returned no embeddings');
      }

      allEmbeddings.push(...data.result.data);
    }

    return allEmbeddings;
  }
}
