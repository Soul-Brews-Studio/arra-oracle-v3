/** POST /api/tiers/tool/:verb (#3432): where the MCP proxy sends a tier-made tool, so the server that owns the data runs it. */
import { t } from 'elysia';
import pkg from '../../../package.json' with { type: 'json' };
import { REPO_ROOT } from '@/config.ts';
import { db, getSetting, sqlite } from '@/db/index.ts';
import { loadTiers } from '@/tiers/store.ts';
import { handleTierTool } from '@/tools/tier-tool.ts';
import type { ToolContext } from '@/tools/types.ts';
import { getVectorStoreByModel } from '@/vector/factory.ts';
import { createTierRefusal, viaMcp } from '../learn/tier.ts';
import { route } from '../route.ts';

function context(): ToolContext {
  return {
    db, sqlite, repoRoot: process.env.ORACLE_REPO_ROOT || REPO_ROOT, vectorStatus: 'connected', version: pkg.version,
    get vectorStore() { return getVectorStoreByModel(); }, // saving a note does not read it
  };
}

export default route('POST /api/tiers/tool/:verb', (app, path) => app.post(path, async ({ params, body, set, request }) => {
  const tier = loadTiers(getSetting).find((t) => t.tool?.verb === params.verb);
  const refused = tier && createTierRefusal(tier.key, viaMcp(request)); // agents-only, as POST /api/learn
  if (refused) { set.status = refused.status; return refused.body; }
  const response = await handleTierTool(context(), params.verb, body);
  set.status = response.isError ? 400 : 200;
  return JSON.parse(response.content[0].text);
}, {
  body: t.Record(t.String(), t.Unknown()), // the tool reads its own fields; a `tier` here changes nothing
  detail: { tags: ['memory'], menu: { group: 'hidden' }, summary: "Save a note with a memory tier's own tool" },
}));
