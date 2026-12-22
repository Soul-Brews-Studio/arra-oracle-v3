/**
 * With ARRA_API_TOKEN or ARRA_API_KEY beside it, ORACLE_MCP_HTTP_TOKEN opens the plugin routes for the owner and no core route. The export plugin, one of them, asks
 * core for the vector side with the header its caller sent (arra-export ex-vector.ts), so core takes that token here as well: these two paths as
 * routed, GET only. Who may export at all is still the store-admin gate's to say (src/routes/vector/index.ts).
 */
import { holdsMasterToken } from './all-spaces.ts';

const READS = new Set(['/api/vector/export', '/api/vector/export/formats']);

export function masterReadsVectorExport(request: Request): boolean {
  const { ORACLE_MCP_HTTP_TOKEN } = process.env;
  return request.method === 'GET' && READS.has(new URL(request.url).pathname) && !!ORACLE_MCP_HTTP_TOKEN?.trim() && holdsMasterToken(request.headers, { ORACLE_MCP_HTTP_TOKEN });
}
