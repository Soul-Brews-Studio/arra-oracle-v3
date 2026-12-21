import { OllamaEmbeddings } from '@/vector/embeddings.ts';
import { runBgeM3DriftBenchmark, type BenchmarkConfig } from '@/vector/drift-benchmark.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';

/**
 * Workers AI bge-m3 over REST, for this benchmark only. It was the `cloudflare-ai` embedding backend of core until #3125
 * (docs/RETIRED.md); the benchmark is the one thing that still measures it, so the class lives here, out of the server.
 */
class CloudflareAIEmbeddings implements EmbeddingProvider {
  readonly name = 'cloudflare-ai';
  readonly dimensions = 1024;
  constructor(private readonly config: { accountId?: string; apiToken?: string; model: string }) {}

  async embed(texts: string[]): Promise<number[][]> {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += 20) { // Thai text uses 2-3x tokens: keep a batch under the 60K limit
      const batch = texts.slice(i, i + 20).map((text) => text.slice(0, 3000));
      const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${this.config.accountId}/ai/run/${this.config.model}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.config.apiToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: batch }),
      });
      if (!response.ok) throw new Error(`Cloudflare AI error: ${await response.text()}`);
      const data = await response.json() as { result?: { data?: number[][] }; success?: boolean };
      if (!data.success || !data.result?.data) throw new Error('Cloudflare AI returned no embeddings');
      out.push(...data.result.data);
    }
    return out;
  }
}

const config: BenchmarkConfig = {
  dbPath: process.env.BGE_DRIFT_DB_PATH || process.env.ORACLE_DB_PATH,
  repoRoot: process.env.BGE_DRIFT_REPO_ROOT || process.env.ORACLE_REPO_ROOT || process.cwd(),
  reportDir: process.env.BGE_DRIFT_REPORT_DIR,
  sampleSize: intEnv('BGE_DRIFT_SAMPLE_SIZE', 100),
  queryCount: intEnv('BGE_DRIFT_QUERY_COUNT', 8),
  topK: intEnv('BGE_DRIFT_TOP_K', 10),
  queries: process.env.BGE_DRIFT_QUERIES?.split(/\n|\|\|/),
};

const local = new OllamaEmbeddings({
  model: process.env.BGE_DRIFT_LOCAL_MODEL || 'bge-m3',
  baseUrl: process.env.OLLAMA_BASE_URL || process.env.OLLAMA_HOST,
});
const cloudflare = hasCloudflareSecrets() ? new CloudflareAIEmbeddings({
  model: '@cf/baai/bge-m3',
  accountId: process.env.CLOUDFLARE_ACCOUNT_ID || process.env.ACCOUNT_ID,
  apiToken: process.env.CLOUDFLARE_API_TOKEN,
}) : undefined;
const result = await runBgeM3DriftBenchmark(config, { local, cloudflare });
console.log(`status=${result.status}`);
console.log(`docs=${result.docs.length} queries=${result.queries.length}`);
if (result.metrics) {
  console.log(`meanDrift=${result.metrics.meanDrift} p95Drift=${result.metrics.p95Drift} overlap=${result.metrics.avgTopKOverlap} verdict=${result.metrics.verdict}`);
} else {
  console.log('cloudflare=skipped (missing CLOUDFLARE_ACCOUNT_ID/CLOUDFLARE_API_TOKEN; blocked on #2680)');
}
console.log(`report=${result.reportPath}`);

function hasCloudflareSecrets(): boolean {
  return Boolean((process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || process.env.ACCOUNT_ID?.trim()) && process.env.CLOUDFLARE_API_TOKEN?.trim());
}
function intEnv(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
