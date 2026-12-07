// GET /api/oracles for the Studio: active oracles and documents per project (Map, Planets).
import { cached, cacheBus } from '../lib/cache';
import { apiUrl } from './host';

const API_BASE = apiUrl('/api');
const ONE_HOUR = 60 * 60 * 1000;

export interface OracleIdentity {
  oracle_name: string;
  source: string;
  last_seen: number;
  actions: number;
}
export interface OracleProject {
  project: string;
  docs: number;
  types: number;
  last_indexed: number;
}
export async function getOracles(): Promise<{
  identities: OracleIdentity[];
  projects: OracleProject[];
  total_projects: number;
  total_identities: number;
}> {
  const body = await cached(`${API_BASE}::oracles`, ONE_HOUR, async () => { // an hour, then revalidate: a day-old copy showed projects a cleanup had removed
    const res = await fetch(`${API_BASE}/oracles`);
    return res.json();
  }, { tag: 'oracles' });
  // Just after a server start the projects are still being counted (`counting: true`, empty lists): never keep that hour.
  if ((body as { counting?: boolean }).counting) cacheBus.invalidate('oracles');
  return body;
}
