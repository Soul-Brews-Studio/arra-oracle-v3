/** What a piece of a note does not say of itself: which note it is from. Ten notes of one project say much the same, and the name tells which one is meant. */

/** Letters, all together, and of the heading. What is too long loses its beginning: the end of a path says more than the folders above it. */
const ROOM = 160, HEADING = 80;
const cut = (text: string, room: number) => [...text].slice(-room).join('');

/** Folders, file and first heading, as words. `source`: the note's name in the index, `mine/<folder>/<path>`. `head`: its first words. */
export function titleOf(source: string, head: string): string {
  const heading = [...(/^#{1,6}[ \t]+(.+?)[ \t#]*$/m.exec(head)?.[1] ?? '')].slice(0, HEADING).join('');
  const place = source.normalize('NFC').split('/').slice(2).join(' ').replace(/\.[a-z\d]{1,8}$/i, '').replace(/[-_\s]+/g, ' ');
  return [cut(place, ROOM - [...heading].length - 1), heading].join(' ').replaceAll('|', ' ').replace(/\s+/g, ' ').trim();
}
