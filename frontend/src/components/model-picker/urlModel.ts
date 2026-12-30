// The chosen model lives in the URL as `?model=`, so a reload and a shared link keep it (#3179).
// No `?model=` means "the server's primary": the default leaves the link as short as it was before the picker.
import { MULTI } from './options';

export const MODEL_PARAM = 'model';

/** What the URL asks for: a collection key, `multi`, or undefined when it leaves the choice to the server. */
export function modelFromUrl(params: URLSearchParams): string | undefined {
  return params.get(MODEL_PARAM)?.trim() || undefined;
}

/** The URL after a choice. Choosing the primary removes `?model=`; anything else writes it. Every other param stays. */
export function urlWithModel(params: URLSearchParams, choice: string, primary: string | null): URLSearchParams {
  const next = new URLSearchParams(params);
  if (!choice || choice === primary) next.delete(MODEL_PARAM);
  else next.set(MODEL_PARAM, choice);
  return next;
}

/** The URL of a new query: `q` is replaced and the chosen model is carried over. */
export function urlWithQuery(params: URLSearchParams, q: string): URLSearchParams {
  const next = new URLSearchParams({ q });
  const model = modelFromUrl(params);
  if (model) next.set(MODEL_PARAM, model);
  return next;
}

/**
 * A link can name a collection this server has since switched off (or never had): the server refuses it with a 400
 * and the page would show no results under a picker that says something else. Returns the same URL without that
 * model, so the primary answers; null when there is nothing to fix. `known` empty = the list is not known: keep it.
 */
export function withoutUnknownModel(params: URLSearchParams, known: string[]): URLSearchParams | null {
  const model = modelFromUrl(params);
  if (!model || model === MULTI || known.length === 0 || known.includes(model)) return null;
  const next = new URLSearchParams(params);
  next.delete(MODEL_PARAM);
  return next;
}
