// The `{ success, data }` envelope of /api/v1 answers, and a JSON reader that throws `<path> returned <status>: <error>`.
// Fleet Log, Dig and Learn use it. It lived in api/forum.ts until the forum left core (#3148).

/**
 * Unwrap the v1 envelope. `/api/v1/*` answers `{success, data}`; some routes also mirror the
 * payload at the top level, some do not (fleet-log). Prefer `data` when the envelope is present.
 */
export function unwrapEnvelope<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'success' in body && 'data' in body) {
    const data = (body as { data: unknown }).data;
    if (data !== undefined && data !== null) return data as T;
  }
  return body as T;
}

function errorText(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'error' in body) return String((body as { error: unknown }).error);
  return fallback;
}

/** Read a JSON response, throwing `<path> returned <status>: <error>` on a non-2xx answer. */
export async function readApiJson<T>(response: Response, path: string): Promise<T> {
  const text = await response.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${path} returned ${response.status}: not JSON`);
  }
  if (!response.ok) throw new Error(`${path} returned ${response.status}: ${errorText(body, response.statusText)}`);
  return unwrapEnvelope<T>(body);
}
