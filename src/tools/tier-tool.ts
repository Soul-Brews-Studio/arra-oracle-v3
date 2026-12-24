/**
 * The one wrapper behind every tier-made tool (#3432): the oracle_learn handler with the tier fixed. It writes nothing
 * itself. Embedded MCP calls it directly; POST /api/tiers/tool/:verb calls it for the MCP proxy.
 */
import { nodeInputProperties } from '../content-types/learn.ts';
import type { SaidAt } from '../content-types/said-at.ts';
import { dateSlug } from '../learn/markdown.ts';
import { announceLearned } from '../plugins/sdk/documents.ts';
import { sqliteSettingReader } from '../tiers/for-docs.ts';
import { loadTiers } from '../tiers/store.ts';
import { noTierToolMessage, tierTools, tierToolName } from '../tiers/tools.ts';
import type { Tier, TierTool } from '../tiers/types.ts';
import { handleLearn } from './learn.ts';
import type { ToolContext, ToolResponse } from './types.ts';

export function tierToolDef(tier: Tier & { tool: TierTool }) {
  // The key (^[a-z0-9-]+$), never the label: a label is free text a write member may set, and this reaches every space's agents.
  const required = tier.tool.said_by !== 'optional';
  return {
    name: tierToolName(tier.tool.verb),
    description: `${tier.tool.description}\nSaves a note in the memory tier "${tier.key}". said_by is the person whose words or decision it is, or your own name when you worked it out yourself; also pass posted_by (you, the agent, and your machine) and room when you know them. Names are taken as given: they are not proof of identity.`,
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'What to save, in the words it should be kept in (any language, can be multi-line)' },
        said_by: { type: 'string', description: `Who said it${required ? ' (required; never guess a name)' : ''}` },
        posted_by: { type: 'string', description: 'Who wrote it down: the agent and its machine' },
        said_at: { type: 'string', description: 'When it was said (ISO date, kept as a date, or datetime with offset). Left out: the server fills today' },
        room: nodeInputProperties.room,
        concepts: { type: 'array', items: { type: 'string' }, description: 'Optional concept tags' },
        project: { type: 'string', description: 'Source project, as oracle_learn takes it ("github.com/owner/repo" or "owner/repo")' },
        source: { type: 'string', description: 'Optional source attribution' },
        type: { ...nodeInputProperties.type, description: `Optional content type key (oracle_type_list), e.g. "decision". Default: learning. The note stays in tier "${tier.key}" whatever the type.` },
        fields: nodeInputProperties.fields,
      },
      required: required ? ['text', 'said_by'] : ['text'],
    },
  };
}

const refuse = (error: string): ToolResponse => ({ content: [{ type: 'text', text: JSON.stringify({ success: false, error }, null, 2) }], isError: true });
const blank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && !v.trim());

export async function handleTierTool(ctx: ToolContext, verb: string, input: unknown, request?: Request): Promise<ToolResponse> {
  const tiers = loadTiers(sqliteSettingReader(ctx.sqlite));
  const tier = tierTools(tiers).find((t) => t.tool.verb === verb);
  if (!tier?.enabled) return refuse(noTierToolMessage(tiers, verb));
  // Named fields only: a caller's `tier`, `id` or any other key never reaches the learn handler.
  const { text, concepts, project, source, type, fields, said_by, posted_by, said_at, room } = (input ?? {}) as Record<string, any>;
  const name = tierToolName(verb);
  if (typeof text !== 'string' || !text.trim()) return refuse(`${name} needs "text" (a non-empty string). Nothing was saved.`);
  if (tier.tool.said_by !== 'optional' && (typeof said_by !== 'string' || !said_by.trim())) {
    return refuse(`${name} needs "said_by": the person whose words or decision this is, or your own name when you worked it out yourself. Do not guess a name. Nothing was saved.`);
  }
  const filled = blank(said_at) ? dateSlug(new Date()) : undefined; // the server's local day
  const learning = { pattern: text, concepts, project, source, type, fields, said_by: blank(said_by) ? undefined : said_by, posted_by, said_at: filled ?? said_at, room, tier: tier.key };
  const response = await handleLearn(ctx, learning, undefined, request);
  if (response.isError) return response;
  announceLearned(response, learning); // core:document-learned (#3133), as oracle_learn does
  const said = JSON.parse(response.content[0].text);
  // Echo what the row holds, so the agent can confirm it to the person.
  const stored = ctx.sqlite.prepare('SELECT tier, type, said_by, said_at FROM oracle_documents WHERE id = ?').get(said.id) as { tier: string; type: string; said_by: string | null; said_at: SaidAt };
  const answer = { ...said, ...stored, said_at: typeof stored.said_at === 'number' ? new Date(stored.said_at).toISOString() : stored.said_at, ...(filled ? { note: "said_at was not given: the server filled it with today's date" } : {}) };
  return { content: [{ type: 'text', text: JSON.stringify(answer, null, 2) }] };
}
