// What the search model picker offers (#3179): the server's enabled collections with their rows, then `multi`.
// The list itself is the palette's (../palette/collections.ts): one read of /api/v1/vector/config for both.
import type { PaletteCollection } from '../palette/collections';

/** `?model=multi`: every enabled collection asked, the answers fused by rank (#3176). */
export const MULTI = 'multi';

export interface ModelOption { value: string; label: string }

export interface OptionText {
  /** The text of the `multi` entry, in the reader's language. */
  multi: string;
  /** A row count as the reader's language writes it. */
  count: (rows: number) => string;
}

/**
 * One entry per collection, in the order given (enabled only, the primary first), as `<label> · <rows>`; then `multi`.
 * A collection with no usable count keeps its bare label: never "undefined" or "NaN". Nothing enabled means nothing to
 * fuse either, so the list is empty. `multi: false` is for a page whose endpoint cannot answer it.
 */
export function modelOptions(collections: PaletteCollection[], text: OptionText, multi = true): ModelOption[] {
  const options = collections.map((c) => ({
    value: c.key,
    label: typeof c.count === 'number' && Number.isFinite(c.count) ? `${c.label} · ${text.count(c.count)}` : c.label,
  }));
  return multi && options.length > 0 ? [...options, { value: MULTI, label: text.multi }] : options;
}

/** The values `modelOptions` lists, for a page that needs the chosen one without drawing the labels. */
export function offeredModels(collections: PaletteCollection[], multi = true): string[] {
  return modelOptions(collections, { multi: MULTI, count: String }, multi).map((option) => option.value);
}

/**
 * The entry a picker shows as chosen: the asked one when it is offered, else the primary (the default), else the
 * first. A `<select>` holding a value it does not list shows its first option while the page believes another.
 */
export function chosenModel(asked: string | undefined, offered: string[], primary: string | null): string {
  if (asked && offered.includes(asked)) return asked;
  if (primary && offered.includes(primary)) return primary;
  return offered[0] ?? '';
}
