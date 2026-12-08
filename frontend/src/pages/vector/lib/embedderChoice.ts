// Pure helpers for the per-collection embedding-service picker (VectorEmbedderChoice.tsx).
import type { EmbedderRow } from './embedders';

export const BUILT_IN_LABEL = 'Built-in backend';
export interface ChoiceOption { value: string; label: string }

/** '' (built-in) first, then every registered service by name. A service the collection names that is no longer registered stays selectable so the select never lies. */
export function choiceOptions(rows: EmbedderRow[], current?: string): ChoiceOption[] {
  const options: ChoiceOption[] = [{ value: '', label: BUILT_IN_LABEL }];
  for (const row of [...rows].sort((a, b) => a.name.localeCompare(b.name))) {
    const note = row.enabled ? '' : ' (disabled)';
    options.push({ value: row.name, label: `${row.name}${row.plugin ? ` · plugin ${row.plugin}` : ''}${note}` });
  }
  if (current && !rows.some((r) => r.name === current)) options.push({ value: current, label: `${current} (not registered)` });
  return options;
}

export const choiceChanged = (current: string | undefined, draft: string): boolean => (current ?? '') !== draft;
export const choiceLabel = (service?: string): string => service || BUILT_IN_LABEL;

export type ChoiceResult = { ok: true } | { ok: false; message: string };

/** What PUT /api/vector/config/:collection answered: success, or the server's own refusal text, unchanged. */
export function embedderChoiceResult(payload: unknown): ChoiceResult {
  const body = typeof payload === 'object' && payload !== null ? payload as Record<string, unknown> : {};
  if (typeof body.error === 'string' && body.error) return { ok: false, message: body.error };
  if (body.success === true) return { ok: true };
  if (typeof body.message === 'string' && body.message) return { ok: false, message: body.message };
  return { ok: false, message: 'The server did not confirm the change.' };
}

export function choiceDone(key: string, service: string): string {
  return service ? `${key} now embeds through ${service}.` : `${key} uses the built-in backend.`;
}
