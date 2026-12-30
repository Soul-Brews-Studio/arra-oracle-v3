// What the Search page asks the server for, read from its own URL: `?q=` and, when set, `?model=` (#3179).
import { search } from '../api/oracle';
import { modelFromUrl } from '../components/model-picker/urlModel';

export const SEARCH_LIMIT = 50;

/** The request of one Search URL. No `?model=` sends no model, and the server answers with its primary collection. */
export function searchForUrl(params: URLSearchParams) {
  return search(params.get('q') ?? '', 'all', SEARCH_LIMIT, 'hybrid', modelFromUrl(params));
}
