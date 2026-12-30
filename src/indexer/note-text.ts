/** The hash of a note's text, whatever its line ends and spacing: how the same words in another file are recognised (other-space-notes.ts). */
export function textHash(text: string): string {
  return Bun.hash(text.normalize('NFC').replace(/\s+/g, ' ').trim()).toString(36);
}
