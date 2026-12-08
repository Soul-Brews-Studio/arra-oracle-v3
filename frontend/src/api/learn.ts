// Learn entries CRUD client — ported from the retired UI's ApiClient learn methods (#3110).
// `${API_BASE}/learn` 308s to /api/v1/learn; fetch re-sends method and body on a 308.
import { API_BASE } from './oracle';
import { readApiJson } from './envelope';

export interface LearnEntry {
  id: string;
  title: string;
  content: string;
  concepts: string[];
  sourceFile: string;
  createdAt: number;
  updatedAt: number;
  origin?: string | null;
  project?: string | null;
}

export interface LearnListResponse {
  items: LearnEntry[];
  total: number;
}

export interface LearnMutationPayload {
  pattern: string;
  concepts?: string[];
  source?: string;
  /** Memory tiers: the shelf the note is written on (frontmatter `tier:`). */
  tier?: string;
}

export interface LearnMutationResponse {
  success?: boolean;
  id?: string;
  file?: string;
  error?: string;
}

export interface LearnClient {
  learn(): Promise<LearnListResponse>;
  /** One entry with its full content, for the edit panel. */
  learnOne(id: string): Promise<LearnEntry>;
  createLearn(payload: LearnMutationPayload): Promise<LearnMutationResponse>;
  updateLearn(id: string, payload: LearnMutationPayload): Promise<LearnMutationResponse>;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init?.body) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  return readApiJson<T>(response, `/api${path}`);
}

function itemPath(id: string): string {
  return `/learn/${encodeURIComponent(id)}`;
}

export const learnClient: LearnClient = {
  async learn() {
    const body = await call<Partial<LearnListResponse>>('/learn?limit=200');
    const items = Array.isArray(body.items) ? body.items : [];
    return { items, total: typeof body.total === 'number' ? body.total : items.length };
  },
  learnOne: (id) => call<LearnEntry>(itemPath(id)),
  createLearn: (payload) => call('/learn', { method: 'POST', body: JSON.stringify(payload) }),
  updateLearn: (id, payload) => call(itemPath(id), { method: 'PUT', body: JSON.stringify(payload) }),
};
