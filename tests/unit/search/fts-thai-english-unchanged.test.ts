/**
 * #3436 added Thai words to the keyword query. A query with no Thai must build the same MATCH string as before:
 * every expected string below was printed by the builders as they were before that change (commit ab492f5e).
 */
import { expect, test } from 'bun:test';
import { buildTenantFtsQuery } from '@/search/query.ts';
import { buildFtsQuery } from '@/server/handlers.ts';
import { sanitizeFtsQuery } from '@/tools/search/helpers.ts';

const COMMON = ['the', 'oracle', 'to', 'api'];
const isCommon = (term: string) => COMMON.includes(term);

// query, HTTP, tenant, MCP, MCP with common terms
const BEFORE: ReadonlyArray<readonly [string, string, string, string, string]> = [
  ["deploy", "\"deploy\"", "\"deploy\"", "\"deploy\"", "\"deploy\""],
  ["how to deploy", "\"how\" OR \"to\" OR \"deploy\"", "\"how\" OR \"to\" OR \"deploy\"", "\"how\" OR \"to\" OR \"deploy\"", "\"how\" OR \"deploy\""],
  ["   ---   ", "", "", "", ""],
  ["", "", "", "", ""],
  ["PANE-PID", "\"PANE PID\" OR \"PANE\" OR \"PID\"", "\"PANE PID\" OR \"PANE\" OR \"PID\"", "\"PANE PID\" OR \"PANE\" OR \"PID\"", "\"PANE PID\" OR \"PANE\" OR \"PID\""],
  ["pane_pid", "\"pane pid\" OR \"pane\" OR \"pid\"", "\"pane pid\" OR \"pane\" OR \"pid\"", "\"pane pid\" OR \"pane\" OR \"pid\"", "\"pane pid\" OR \"pane\" OR \"pid\""],
  ["path/to/file.ts", "\"path to file ts\" OR \"path\" OR \"to\" OR \"file\" OR \"ts\"", "\"path to file ts\" OR \"path\" OR \"to\" OR \"file\" OR \"ts\"", "\"path to file ts\" OR \"path\" OR \"to\" OR \"file\" OR \"ts\"", "\"path to file ts\" OR \"path\" OR \"file\" OR \"ts\""],
  ["BARB-PAIR-6ACA3E tag", "\"BARB PAIR 6ACA3E\" OR \"BARB\" OR \"PAIR\" OR \"6ACA3E\" OR \"tag\"", "\"BARB PAIR 6ACA3E\" OR \"BARB\" OR \"PAIR\" OR \"6ACA3E\" OR \"tag\"", "\"BARB PAIR 6ACA3E\" OR \"BARB\" OR \"PAIR\" OR \"6ACA3E\" OR \"tag\"", "\"BARB PAIR 6ACA3E\" OR \"BARB\" OR \"PAIR\" OR \"6ACA3E\" OR \"tag\""],
  ["the CORS error on the api", "\"the\" OR \"CORS\" OR \"error\" OR \"on\" OR \"api\"", "\"Cross Origin\" OR \"Access Control Allow Origin\" OR \"the\" OR \"CORS\" OR \"error\" OR \"on\" OR \"api\" OR \"Cross\" OR \"Origin\" OR \"Resource\" OR \"Sharing\" OR \"Access\" OR \"Control\" OR \"Allow\" OR \"Application\" OR \"Programming\" OR \"Interface\"", "\"Cross Origin\" OR \"Access Control Allow Origin\" OR \"the\" OR \"CORS\" OR \"error\" OR \"on\" OR \"api\" OR \"Cross\" OR \"Origin\" OR \"Resource\" OR \"Sharing\" OR \"Access\" OR \"Control\" OR \"Allow\" OR \"Application\" OR \"Programming\" OR \"Interface\"", "\"Cross Origin\" OR \"Access Control Allow Origin\" OR \"CORS\" OR \"error\" OR \"on\" OR \"Cross\" OR \"Origin\" OR \"Resource\" OR \"Sharing\" OR \"Access\" OR \"Control\" OR \"Allow\" OR \"Application\" OR \"Programming\" OR \"Interface\""],
  ["vector url preflight", "\"vector\" OR \"url\" OR \"preflight\"", "\"VECTOR URL\" OR \"vector\" OR \"url\" OR \"preflight\" OR \"Uniform\" OR \"Resource\" OR \"Locator\" OR \"VECTOR\" OR \"URL\" OR \"vectorAvailable\" OR \"vectorMode\"", "\"VECTOR URL\" OR \"vector\" OR \"url\" OR \"preflight\" OR \"Uniform\" OR \"Resource\" OR \"Locator\" OR \"VECTOR\" OR \"URL\" OR \"vectorAvailable\" OR \"vectorMode\"", "\"VECTOR URL\" OR \"vector\" OR \"url\" OR \"preflight\" OR \"Uniform\" OR \"Resource\" OR \"Locator\" OR \"VECTOR\" OR \"URL\" OR \"vectorAvailable\" OR \"vectorMode\""],
  ["\"quoted\" AND (near) OR NOT *star^ col:val", "\"col val\" OR \"quoted\" OR \"AND\" OR \"near\" OR \"OR\" OR \"NOT\" OR \"star\" OR \"col\" OR \"val\"", "\"col val\" OR \"quoted\" OR \"AND\" OR \"near\" OR \"OR\" OR \"NOT\" OR \"star\" OR \"col\" OR \"val\"", "\"col val\" OR \"quoted\" OR \"AND\" OR \"near\" OR \"OR\" OR \"NOT\" OR \"star\" OR \"col\" OR \"val\"", "\"col val\" OR \"quoted\" OR \"AND\" OR \"near\" OR \"OR\" OR \"NOT\" OR \"star\" OR \"col\" OR \"val\""],
  ["<b>bold</b> text", "\"bold\" OR \"text\"", "\"bold\" OR \"text\"", "\"bold\" OR \"text\"", "\"bold\" OR \"text\""],
  ["ＦＵＬＬ ｗｉｄｔｈ Ａ１", "\"FULL\" OR \"width\" OR \"A1\"", "\"FULL\" OR \"width\" OR \"A1\"", "\"FULL\" OR \"width\" OR \"A1\"", "\"FULL\" OR \"width\" OR \"A1\""],
  ["Café naïve résumé", "\"Café\" OR \"naïve\" OR \"résumé\"", "\"Café\" OR \"naïve\" OR \"résumé\"", "\"Café\" OR \"naïve\" OR \"résumé\"", "\"Café\" OR \"naïve\" OR \"résumé\""],
  ["部署 ドキュメント 배포", "\"部署\" OR \"ドキュメント\" OR \"배포\"", "\"部署\" OR \"ドキュメント\" OR \"배포\"", "\"部署\" OR \"ドキュメント\" OR \"배포\"", "\"部署\" OR \"ドキュメント\" OR \"배포\""],
  ["oracle oracle brain", "\"oracle\" OR \"brain\"", "\"oracle\" OR \"brain\"", "\"oracle\" OR \"brain\"", "\"brain\""],
  ["mawjs-oracle", "\"mawjs oracle\" OR \"mawjs\" OR \"oracle\"", "\"mawjs oracle\" OR \"mawjs\" OR \"oracle\"", "\"mawjs oracle\" OR \"mawjs\" OR \"oracle\"", "\"mawjs oracle\" OR \"mawjs\""],
  ["one two three four five six seven eight nine ten eleven twelve", "\"one\" OR \"two\" OR \"three\" OR \"four\" OR \"five\" OR \"six\" OR \"seven\" OR \"eight\"", "\"one\" OR \"two\" OR \"three\" OR \"four\" OR \"five\" OR \"six\" OR \"seven\" OR \"eight\" OR \"nine\" OR \"ten\" OR \"eleven\" OR \"twelve\"", "\"one\" OR \"two\" OR \"three\" OR \"four\" OR \"five\" OR \"six\" OR \"seven\" OR \"eight\" OR \"nine\" OR \"ten\" OR \"eleven\" OR \"twelve\"", "\"one\" OR \"two\" OR \"three\" OR \"four\" OR \"five\" OR \"six\" OR \"seven\" OR \"eight\" OR \"nine\" OR \"ten\" OR \"eleven\" OR \"twelve\""],
  ["don't stop v26.12.22-alpha.1323", "\"don t\" OR \"v26 12 22 alpha 1323\" OR \"don\" OR \"t\" OR \"stop\" OR \"v26\" OR \"12\" OR \"22\" OR \"alpha\" OR \"1323\"", "\"don t\" OR \"v26 12 22 alpha 1323\" OR \"don\" OR \"t\" OR \"stop\" OR \"v26\" OR \"12\" OR \"22\" OR \"alpha\" OR \"1323\"", "\"don t\" OR \"v26 12 22 alpha 1323\" OR \"don\" OR \"t\" OR \"stop\" OR \"v26\" OR \"12\" OR \"22\" OR \"alpha\" OR \"1323\"", "\"don t\" OR \"v26 12 22 alpha 1323\" OR \"don\" OR \"t\" OR \"stop\" OR \"v26\" OR \"12\" OR \"22\" OR \"alpha\" OR \"1323\""],
  ["emoji 🐳 whale", "\"emoji\" OR \"whale\"", "\"emoji\" OR \"whale\"", "\"emoji\" OR \"whale\"", "\"emoji\" OR \"whale\""],
];

test('a query with no Thai builds the MATCH string it built before', () => {
  for (const [query, http, tenant, mcp, mcpCommon] of BEFORE) {
    expect(buildFtsQuery(query)).toBe(http);
    expect(buildTenantFtsQuery(query)).toBe(tenant);
    expect(buildTenantFtsQuery(query, isCommon)).toBe(tenant); // tenant search drops common Thai terms only
    expect(sanitizeFtsQuery(query)).toBe(mcp);
    expect(sanitizeFtsQuery(query, isCommon)).toBe(mcpCommon);
  }
});
