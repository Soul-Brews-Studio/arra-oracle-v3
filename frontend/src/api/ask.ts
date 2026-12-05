// POST /api/ask — cited RAG answers over indexed Oracle memory.
// Same-origin `${API_BASE}/ask` like the rest of oracle.ts; the server 308s to /api/v1/ask
// (method and body preserved) and wraps the payload in {success, data}.
import { API_BASE } from './oracle';
import {
  askErrorMessage, normalizeAskResponse, unwrapEnvelope,
  type AskRequest, type AskResponse,
} from '../pages/ask/askModel';

export type { AskRequest, AskResponse } from '../pages/ask/askModel';

export async function postAsk(request: AskRequest): Promise<AskResponse> {
  const res = await fetch(`${API_BASE}/ask`, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({
      question: request.question,
      limit: request.limit ?? 8,
      ...(request.asOf ? { asOf: request.asOf } : {}),
    }),
  });
  const body = await res.text();
  let payload: unknown = {};
  try {
    payload = body ? JSON.parse(body) : {};
  } catch {
    throw new Error(`Ask returned ${res.status} (not JSON)`);
  }
  if (!res.ok) throw new Error(askErrorMessage(payload, res.status));
  return normalizeAskResponse(unwrapEnvelope(payload));
}
