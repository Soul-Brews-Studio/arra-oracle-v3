import { setHeadLines } from '../indexer/note-head.ts';

/**
 * Set `tier: <key>` in a note's frontmatter. Returns the new text, or null when the file cannot be edited
 * safely (CRLF, or an opening `---` that never closes): the caller then falls back to the override file.
 * A note with no frontmatter gets a new block; an existing `tier:` line is replaced in place.
 */
export function setFrontmatterTier(text: string, tier: string): string | null {
  if (text.startsWith('---') && !/^---\n[\s\S]*?\n---(?=\n|$)/.test(text)) return null;
  return setHeadLines(text, { tier });
}
