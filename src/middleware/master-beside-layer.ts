/**
 * With ARRA_API_TOKEN or ARRA_API_KEY beside it, ORACLE_MCP_HTTP_TOKEN opens the plugin routes for the owner, and of core's own routes these:
 *   - /api/arra and all below it: a write there takes the master token (src/routes/arra/guard.ts), and a request carries one Bearer;
 *   - GET of the two vector export routes: the export plugin asks core for the vector side with the header its caller sent (arra-export ex-vector.ts).
 * It passes the layer check only. Who may do the thing is still the route's own gate to say.
 */
import { holdsMasterToken } from './all-spaces.ts';

const READS = new Set(['/api/vector/export', '/api/vector/export/formats']);

export function masterPassesLayer(request: Request): boolean {
  const { ORACLE_MCP_HTTP_TOKEN } = process.env;
  const { pathname } = new URL(request.url);
  return (pathname.startsWith('/api/arra/') || (request.method === 'GET' && READS.has(pathname)))
    && !!ORACLE_MCP_HTTP_TOKEN?.trim() && holdsMasterToken(request.headers, { ORACLE_MCP_HTTP_TOKEN });
}
