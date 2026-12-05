/**
 * The v1 API wraps most bodies as `{ success, data }` (some also spread the
 * legacy fields at the top level; /api/v1/metrics is not wrapped at all).
 * Every ops/export page reads through this so either shape works.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function unwrapEnvelope(body: unknown): unknown {
  if (isRecord(body) && typeof body.success === 'boolean' && 'data' in body) return body.data;
  return body;
}

/** The error text of a failed envelope (`{ success:false, error }`) or a bare `{ error | message }`. */
export function envelopeError(body: unknown): string {
  if (!isRecord(body)) return '';
  for (const key of ['error', 'message', 'detail'] as const) {
    const value = body[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return isRecord(body.data) ? envelopeError(body.data) : '';
}

export function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** Parse a body that may be empty; a non-JSON body becomes a readable error. */
export async function readJsonBody(res: Response, path: string): Promise<unknown> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${path} returned invalid JSON`);
  }
}
