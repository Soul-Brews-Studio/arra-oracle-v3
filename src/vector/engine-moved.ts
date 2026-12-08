/**
 * Engines that left core for a plugin (#3143). An engine's line is here, its `case` is gone from factory.ts and its
 * name from engine-names.ts; a collection whose `adapter` still names it, with the plugin not installed, fails with the
 * plugin to install, not a bare "unknown vector engine". Same install sentence as src/catalog/moved.ts.
 */
import { MOVED_INSTALL } from '../catalog/moved.ts';

export const MOVED_VECTOR_ENGINES: Record<string, { plugin: string; repo: string }> = {
  qdrant: { plugin: 'arra-vector-qdrant', repo: 'Soul-Brews-Studio/arra-vector-qdrant' },
  chroma: { plugin: 'arra-vector-chroma', repo: 'Soul-Brews-Studio/arra-vector-chroma' },
  'cloudflare-vectorize': { plugin: 'arra-vector-cloudflare', repo: 'Soul-Brews-Studio/arra-vector-cloudflare' },
  turbovec: { plugin: 'arra-vector-turbovec', repo: 'Soul-Brews-Studio/arra-vector-turbovec' },
};

export function unknownVectorEngineMessage(type: string, available: string[], moved = MOVED_VECTOR_ENGINES): string {
  const hit = Object.hasOwn(moved, type) ? moved[type] : undefined;
  if (hit) return `vector engine "${type}" moved to plugin ${hit.plugin} (${hit.repo}), which is not installed. Install it: ${MOVED_INSTALL.replace('<repo>', hit.repo)}`;
  return `unknown vector engine "${type}" (ORACLE_VECTOR_DB or vector-server.json adapter); use one of: ${available.join(', ')}`;
}
