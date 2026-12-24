// The `{ success, data }` envelope of /api/v1 answers, and the JSON reader of every read here: an answer that is not 2xx throws
// `<path> returned <status>: <error>`. It lived in api/forum.ts until the forum left core (#3148).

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

/** An answer that is not 2xx: the message says path, status and the server's reason. */
export class AnswerError extends Error {
  readonly status: number;
  constructor(path: string, status: number, reason: string) { super(`${path} returned ${status}: ${reason}`); this.name = 'AnswerError'; this.status = status; }
}

function errorText(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'error' in body) return String((body as { error: unknown }).error);
  return fallback;
}

/** The JSON of a 2xx answer as it came. Any other answer throws, so what a server says instead of the data is never drawn, counted or cached as data. */
export async function readJson<T>(response: Response, path: string): Promise<T> {
  const text = await response.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new AnswerError(path, response.status, 'not JSON');
  }
  if (!response.ok) throw new AnswerError(path, response.status, errorText(body, response.statusText));
  return body as T;
}

/** The same, out of its envelope. */
export async function readApiJson<T>(response: Response, path: string): Promise<T> {
  return unwrapEnvelope<T>(await readJson(response, path));
}
