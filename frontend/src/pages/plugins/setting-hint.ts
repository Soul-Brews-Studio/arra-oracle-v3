/**
 * The muted line under one plugin setting: its description, its range, its default. Parts that are missing leave no
 * mark: a setting with no description used to read ', default "sqlite"' (the comma lived in the default string).
 */
export function settingHint(description: string | undefined, range: string, def: string): string {
  const head = `${(description ?? '').trim()}${range ? ` ${range.trim()}` : ''}`.trim();
  return [head, def.trim()].filter(Boolean).join(', ');
}
