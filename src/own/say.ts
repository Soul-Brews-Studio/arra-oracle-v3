/** How an own arra speaks: short lines, places with ~, days as people write them. */
import os from 'node:os';
import path from 'node:path';

const home = () => process.env.HOME || os.homedir();
export const at = (place: string) => (place === home() ? '~' : place.startsWith(`${home()}/`) ? `~${place.slice(home().length)}` : place);
/** The place that `at` wrote. */
export const placeOf = (written: string) => path.resolve(written.replace(/^~(?=\/|$)/, home()));
/**
 * A place as it can be typed again, in a shell and at the prompt of arra: in quotes, or, where a letter means something in quotes too, as Finder writes it
 * into a terminal (`100\$`).
 */
export function typed(place: string): string {
  const said = at(place);
  if (/^~?[\p{L}\p{M}\p{N}_./+-]+$/u.test(said)) return said;
  return /["$`\\!]/.test(place) ? said.replace(/(?!^~)[^\p{L}\p{M}\p{N}_./+-]/gu, '\\$&') : `"${place}"`;
}
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const dayWords = (day: string) => { const [year, month, date] = day.split('-').map(Number); return `${date} ${MONTHS[month! - 1]} ${year}`; };
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const isPerson = () => process.stdin.isTTY === true && process.stdout.isTTY === true;
export const faint = (text: string) => (process.stdout.isTTY && !process.env.NO_COLOR ? `\x1b[2m${text}\x1b[0m` : text);
export const say = (...lines: string[]) => process.stdout.write(`${lines.join('\n')}\n`);
/** What can be typed, and what comes of it. */
export const line = (command: string, what: string) => `   ${command.padEnd(25)}  ${what}`;
