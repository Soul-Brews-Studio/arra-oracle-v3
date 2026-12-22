/**
 * Oracle Learn Handler
 *
 * Add new patterns/learnings to the knowledge base.
 * Exports normalizeProject and extractProjectFromSource for testability.
 */
import path from 'path';
import fs from 'fs';
import { oracleDocuments } from '../db/schema.ts';
import { detectProject } from '../server/project-detect.ts';
import { getEmbeddingModels, ensureVectorStoreConnected } from '../vector/factory.ts';
import { primaryModelKey } from '../vector/primary-model.ts';
import { buildLearningMarkdown, dateSlug, learningSlug } from '../learn/markdown.ts';
import { ftsContent } from '../search/fts-write.ts';
import { tenantIdForWrite } from '../middleware/tenant.ts'; import { privateTenantWrite } from '../indexer/private-docs.ts'; import { currentCaller } from '../mcp/caller.ts';
import { sourceFileClaimedElsewhere } from './read-owner.ts';
import { defaultLearnLocation, resolveLearnIdentity, type LearnIdentity } from './learn-identity.ts';

// Lazy-loaded on first use — avoids top-level await which causes a TDZ
// error in consumers that import learnToolDef synchronously (the tools
// barrel) and breaks the M5 enqueue test that imports handleLearn before
// the dynamic import resolves.
let enqueueIndexJob: ((sqlite: any, opts: any) => void) | null = null;
let enqueueLoaded = false;
async function loadEnqueue(): Promise<typeof enqueueIndexJob> {
  if (enqueueLoaded) return enqueueIndexJob;
  enqueueLoaded = true;
  try {
    enqueueIndexJob = (await import('../indexer/jobs.ts')).enqueueIndexJob;
  } catch {
    // Indexer not available — learn still works, just no async job queuing
  }
  return enqueueIndexJob;
}
let getVaultPsiRootFn: typeof import('../vault/handler.ts').getVaultPsiRoot | null = null;
async function loadGetVaultPsiRoot(): Promise<typeof import('../vault/handler.ts').getVaultPsiRoot> {
  if (!getVaultPsiRootFn) {
    getVaultPsiRootFn = (await import('../vault/handler.ts')).getVaultPsiRoot;
  }
  return getVaultPsiRootFn;
}
import type { ToolContext, ToolResponse, OracleLearnInput } from './types.ts';
import { FTS_DELETE_BY_ID } from '../search/fts-lookup.ts';
import { indexableBody } from '../indexer/frontmatter.ts';
import { learnTier } from '../tiers/learn.ts';
import { errorDetails } from './learn-errors.ts';
import { nodeInputProperties, prepareNode } from '../content-types/learn.ts';
import { nodeFieldWriter } from '../content-types/node.ts';

/** Coerce concepts to string[] — handles string, array, or undefined from MCP input */
export function coerceConcepts(concepts: unknown): string[] {
  if (Array.isArray(concepts)) return concepts.map(String);
  if (typeof concepts === 'string') return concepts.split(',').map(s => s.trim()).filter(Boolean);
  return [];
}

export const learnToolDef = {
  name: 'oracle_learn',
  description: 'Add a new pattern or learning to the Oracle knowledge base. Creates a markdown file in ψ/memory/learnings/ and indexes it.',
  inputSchema: {
    type: 'object',
    properties: {
      pattern: {
        type: 'string',
        description: 'The pattern or learning to add (can be multi-line)'
      },
      source: {
        type: 'string',
        description: 'Optional source attribution (defaults to "Oracle Learn")'
      },
      concepts: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional concept tags (e.g., ["git", "safety", "trust"])'
      },
      project: {
        type: 'string',
        description: 'Source project. Accepts: "github.com/owner/repo", "owner/repo", local path with ghq/Code prefix, or GitHub URL. Auto-normalized to "github.com/owner/repo" format.'
      },
      tier: { type: 'string', description: 'Optional memory tier key (e.g. "pattern", "dream"); written as tier: frontmatter. Default: learning.' },
      ...nodeInputProperties,
    },
    required: ['pattern']
  }
};

// ============================================================================
// Pure helper functions (exported for testing)
// ============================================================================

/**
 * Normalize project input to "github.com/owner/repo" format.
 * Accepts: github.com/owner/repo, owner/repo, GitHub URLs, local ghq paths.
 */
export function normalizeProject(input?: string): string | null {
  if (!input) return null;

  // Already normalized
  if (input.match(/^github\.com\/[^\/]+\/[^\/]+$/)) {
    return input.toLowerCase();
  }

  // GitHub URL
  const urlMatch = input.match(/https?:\/\/github\.com\/([^\/]+\/[^\/]+)/);
  if (urlMatch) return `github.com/${urlMatch[1].replace(/\.git$/, '')}`.toLowerCase();

  // Local path with github.com
  const pathMatch = input.match(/github\.com\/([^\/]+\/[^\/]+)/);
  if (pathMatch) return `github.com/${pathMatch[1]}`.toLowerCase();

  // Short format: owner/repo
  const shortMatch = input.match(/^([^\/\s]+\/[^\/\s]+)$/);
  if (shortMatch) return `github.com/${shortMatch[1]}`.toLowerCase();

  return null;
}

/**
 * Extract project from source field (fallback).
 * Handles "oracle_learn from github.com/owner/repo" and "rrr: org/repo" formats.
 */
export function extractProjectFromSource(source?: string): string | null {
  if (!source) return null;

  const oracleLearnMatch = source.match(/from\s+(github\.com\/[^\/\s]+\/[^\/\s]+)/);
  if (oracleLearnMatch) return oracleLearnMatch[1].toLowerCase();

  const rrrMatch = source.match(/^rrr:\s*([^\/\s]+\/[^\/\s]+)/);
  if (rrrMatch) return `github.com/${rrrMatch[1]}`.toLowerCase();

  const directMatch = source.match(/(github\.com\/[^\/\s]+\/[^\/\s]+)/);
  if (directMatch) return directMatch[1].toLowerCase();

  return null;
}

export { errorDetails };

// ============================================================================
// Handler
// ============================================================================

/** `identity` is for the plugin SDK (`host.documents.learn`): oracle_learn over MCP never sets it. */
export async function handleLearn(ctx: ToolContext, input: OracleLearnInput, identity?: LearnIdentity): Promise<ToolResponse> {
  // Null-guard: MCP clients sometimes call with no args. Show usage instead of crashing.
  if (input == null || typeof input !== 'object') {
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          success: false,
          error: "arra_learn requires field 'pattern' (non-empty string).",
          usage: "arra_learn({ pattern: 'your learning or pattern...', concepts?: ['tag1','tag2'], project?: 'github.com/owner/repo', source?: 'optional source' })",
          tip: "Search for similar topics first with arra_search, and use arra_supersede if updating older info."
        }, null, 2)
      }],
      isError: true
    };
  }

  const { pattern, source, concepts, project: projectInput } = input;

  // Validate pattern: must be a non-empty string before any string ops or filename derivation.
  // (Cast through `unknown` so the runtime check survives even when callers pass undefined despite TS typing.)
  if (typeof (pattern as unknown) !== 'string' || (pattern as string).trim().length === 0) {
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          success: false,
          error: "arra_learn requires field 'pattern' (non-empty string).",
          received: pattern === undefined ? 'undefined' : typeof pattern,
          usage: "arra_learn({ pattern: 'your learning or pattern...', concepts?: ['tag1','tag2'] })",
          tip: "Empty pattern would produce a corrupt filename; reject upfront."
        }, null, 2)
      }],
      isError: true
    };
  }

  const now = new Date();
  const dateStr = dateSlug(now);

  // Was an inline copy of the slug logic WITHOUT learningSlug's `|| 'learning'`
  // fallback. The regex strips everything outside [a-z0-9\s-], so a wholly
  // non-ASCII pattern — Thai, Japanese, Cyrillic — slugged to the empty string,
  // the file became `<date>_.md`, and the SECOND such learning on the same day
  // hit the "File already exists" throw below. The caller is an AI that does not
  // retry, so the learning was silently lost. See #2819.
  const slug = learningSlug(pattern);

  // Resolve vault root for central writes
  const getVaultPsiRoot = await loadGetVaultPsiRoot();
  const vault = getVaultPsiRoot();
  if ('needsInit' in vault) console.error(`[Vault] ${vault.hint}`);
  const vaultRoot = 'path' in vault ? vault.path : null;

  const project = normalizeProject(projectInput)
    || extractProjectFromSource(source)
    || detectProject(ctx.repoRoot);
  const projectDir = (project || '_universal').toLowerCase();

  const custom = resolveLearnIdentity(identity, () => `learning_${dateStr}_${slug}-${now.getTime()}`,
    (rowId) => !!ctx.sqlite.prepare('SELECT 1 FROM oracle_documents WHERE id = ?').get(rowId),
    (rel) => sourceFileClaimedElsewhere(ctx.sqlite, rel, null, [], tenantIdForWrite()));
  let id: string, filePath: string, sourceFileRel: string;
  if (custom?.id) {
    ({ id, filePath, sourceFileRel } = custom);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  } else {
    ({ id, filePath, sourceFileRel } = defaultLearnLocation({ vaultRoot, projectDir, dateStr, slug }));
  }
  const title = pattern.split('\n')[0].substring(0, 80);
  const conceptsList = coerceConcepts(concepts);
  const nodeType = typeof input.type === 'string' && input.type ? input.type : 'learning';
  const tier = learnTier(ctx.sqlite, input.tier, sourceFileRel, nodeType);
  if (!tier.ok) return { content: [{ type: 'text', text: JSON.stringify({ success: false, error: tier.error }, null, 2) }], isError: true };
  const node = prepareNode(input);
  if (!node.ok) return { content: [{ type: 'text', text: JSON.stringify({ success: false, error: node.error }, null, 2) }], isError: true };
  const frontmatter = buildLearningMarkdown({
    tier: input.tier || undefined,
    type: node.node.type,
    extra: [...node.node.lines, ['ingested_by', custom?.createdBy ?? currentCaller() ?? 'oracle_learn']], // who wrote the note down: the plugin, else the member calling, else this tool
    id,
    pattern,
    title,
    concepts: conceptsList,
    createdAt: now,
    source,
    project,
  });

  fs.writeFileSync(filePath, frontmatter, 'utf-8');

  ctx.db.insert(oracleDocuments).values({
    id,
    tenantId: tenantIdForWrite(),
    type: node.node.type,
    sourceFile: sourceFileRel,
    concepts: JSON.stringify(conceptsList),
    createdAt: now.getTime(),
    updatedAt: now.getTime(),
    indexedAt: now.getTime(),
    origin: null,
    project,
    createdBy: custom?.createdBy ?? currentCaller() ?? 'oracle_learn',
    tier: tier.tier,
    ...node.node.columns, // provenance (src/content-types/): said_by, posted_by, said_at, room, machine, source_kind
  }).run();
  nodeFieldWriter(ctx.sqlite)(tenantIdForWrite(), id, node.node.rows, false);

  // FTS5 has no unique constraint on id — delete-then-insert to be idempotent.
  ctx.sqlite.prepare(FTS_DELETE_BY_ID).run(id);
  const body = indexableBody(frontmatter); // index the body; frontmatter stays in the file (#3026)
  ctx.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, ftsContent(ctx.sqlite, id, body), conceptsList.join(' '));

  // Vector indexing — two paths:
  //   - Default (env unset): inline embed via Ollama. Keeps DB + lancedb in
  //     step so oracle_search hybrid mode works immediately. Graceful fallback
  //     on embedder failure — FTS row above is still searchable.
  //   - ORACLE_INDEXER_ENQUEUE=1 (M5 of indexer-CLI): queue a row in
  //     indexing_jobs for the daemon to embed asynchronously. FTS-first /
  //     vector-later. Never blocks ingest. Architecture:
  //     ψ/lab/indexer-cli/DESIGN.md.
  let embeddingStatus: 'ok' | 'skipped' | 'failed' | 'enqueued' = 'skipped';
  let embeddingError: ReturnType<typeof errorDetails> | undefined;
  const enqueue = process.env.ORACLE_INDEXER_ENQUEUE === '1' ? await loadEnqueue() : null;
  if (privateTenantWrite()) {
    embeddingStatus = 'skipped'; // a private space is keyword-only: the shared vector store has no per-space wall (#3383)
  } else if (enqueue) {
    try {
      enqueue(ctx.sqlite, { docId: id, models: getEmbeddingModels() });
      embeddingStatus = 'enqueued';
    } catch (err) {
      // Never block ingest on the queue — same posture as the inline path.
      embeddingStatus = 'failed';
      embeddingError = errorDetails(err);
      console.warn(`[oracle_learn] enqueue failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else {
    try {
      const model = process.env.ORACLE_EMBEDDING_MODEL || primaryModelKey(getEmbeddingModels());
      // Awaited: getVectorStoreByModel returns before its fire-and-forget connect()
      // resolves, so addDocuments could throw on a null db and silently degrade (#2931).
      const vectorStore = await ensureVectorStoreConnected(model);
      await vectorStore.addDocuments([{
        id,
        document: body,
        metadata: {
          type: node.node.type,
          source_file: sourceFileRel,
          project: project || '',
          concepts: conceptsList.join(','),
          tenant_id: tenantIdForWrite(),
        },
      }]);
      embeddingStatus = 'ok';
    } catch (err) {
      embeddingStatus = 'failed';
      embeddingError = errorDetails(err);
      console.warn(`[oracle_learn] vector embedding failed for ${id}: ${err instanceof Error ? err.message : String(err)}`);
      console.warn(`[oracle_learn] document still searchable via FTS5; run 'bun src/scripts/index-model.ts <model>' later to backfill vectors`);
    }
  }

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({
        success: true,
        // Absolute: a caller cannot know which root a relative path meant (#2931); sourceFileRel below
        // stays root-relative for the dashboard's /api/file.
        file: filePath,
        id,
        embedding: embeddingStatus,
        ...(embeddingError && { embeddingError }),
        message: `Pattern added to Oracle knowledge base${vaultRoot ? ' (vault)' : ''}${embeddingStatus === 'failed' ? ' — vector embedding failed, see server log' : ''}`
      }, null, 2)
    }]
  };
}
