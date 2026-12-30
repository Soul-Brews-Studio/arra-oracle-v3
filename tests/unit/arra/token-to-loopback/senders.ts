// Every command or client here that attaches a token of the server after it saw that the server is on this machine.
import { apiFetch } from '../../../../cli/src/lib/api.ts';
import { hubFetch } from '@/arra/hub-client.ts';
import { fetchIndex } from '@/catalog/index-fetch.ts';
import { runRemoteExportCommand } from '@/cli/commands/export.ts';
import { proxyRest, proxyToolCall } from '@/mcp/http-proxy.ts';
import { vectorConfigCli } from '@/plugins/arra/vector-config-cli.ts';
import { runExportCommand } from '@tools/maw-plugin-arra/commands/export.ts';
import { requestText } from '@tools/maw-plugin-arra/commands/http.ts';
import mawHandler from '@tools/maw-plugin/index.ts';
import { OllamaEmbeddings } from '@/vector/embeddings.ts';
import { detectEmbeddingProviders } from '@/vector/provider-detection.ts';
import { MASTER } from './kit.ts';

export const SENDERS: Record<string, (base: string) => Promise<unknown>> = {
  'arra-cli': () => apiFetch('/api/x'),
  'arra-cli, a route for the owner': () => apiFetch('/api/ask', { method: 'POST', body: 'made-up question' }, { ownerOnly: true }),
  'stdio proxy, a tool': (base) => proxyToolCall(base, 'oracle_stats', {}),
  'stdio proxy, a request': (base) => proxyRest(base, 'POST', '/api/x', { made: 'up' }),
  'arra export': (base) => runRemoteExportCommand(['--url', base, '--collection', 'c', '--format', 'json', '--output', '/x'], { mkdir: (async () => undefined) as never, writeFile: async () => {} }),
  'arra vector-config': () => vectorConfigCli(['list']),
  'maw plugin arra, export': () => runExportCommand([]),
  'maw plugin arra, a request': () => requestText('/api/x'),
  'maw plugin': () => mawHandler({ source: 'cli', args: ['search', 'zz'] }),
  'a private plugin index': (base) => fetchIndex(`${base}/index.json`, MASTER),
  'an embedder with a token': (base) => new OllamaEmbeddings({ baseUrl: base, token: MASTER }).embed(['made up']),
  'the search for an embedder': (base) => detectEmbeddingProviders({ env: { OLLAMA_TOKEN: MASTER }, ollamaUrl: base }),
  'a node of a hub': (base) => hubFetch({ url: base, token: MASTER }, '/vault'),
};
