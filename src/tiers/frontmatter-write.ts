/**
 * Set `tier: <key>` in a note's frontmatter. Returns the new text, or null when the file cannot be edited
 * safely (CRLF, or an opening `---` that never closes): the caller then falls back to the override file.
 * A note with no frontmatter gets a new block; an existing `tier:` line is replaced in place.
 */
export function setFrontmatterTier(text: string, tier: string): string | null {
  if (!text.startsWith('---')) return `---\ntier: ${tier}\n---\n${text}`;
  const match = /^---\n([\s\S]*?)\n---(?=\n|$)/.exec(text);
  if (!match) return null;
  const lines = match[1].split('\n');
  const at = lines.findIndex((l) => /^tier:/.test(l));
  if (at >= 0) lines[at] = `tier: ${tier}`; else lines.push(`tier: ${tier}`);
  return `---\n${lines.join('\n')}\n---${text.slice(match[0].length)}`;
}
