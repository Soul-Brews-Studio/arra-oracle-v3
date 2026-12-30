/**
 * search_log.results: which notes a search returned, never what they say (#3456). One shape for the writer (logging.ts) and the
 * reader (GET /api/logs). Rows written before that rule still hold the first words of five notes: the reader drops them.
 */
const MAX_IDS = 50;

export interface LoggedResult { id: string; type: string; score?: number }

const pick = ({ id, type, score }: LoggedResult): LoggedResult => ({ id, type, score });

/** Every returned id (up to 50), so "returned, then read" can be matched. Null when the search found nothing. */
export const loggedResults = (results: readonly LoggedResult[]): string | null =>
  results.length > 0 ? JSON.stringify(results.slice(0, MAX_IDS).map(pick)) : null;

/** A stored value with everything but id, type and score taken out; null when it is not the list the writer stores. */
export function readLoggedResults(stored: string | null): string | null {
  if (!stored) return null;
  try {
    const rows: unknown = JSON.parse(stored);
    if (!Array.isArray(rows)) return null;
    return JSON.stringify(rows.filter((row) => row !== null && typeof row === 'object').map(pick));
  } catch { return null; }
}
