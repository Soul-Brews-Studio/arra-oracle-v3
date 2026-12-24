/** How an own arra speaks: short lines, places with ~, days as people write them. */
import os from 'node:os';

const home = () => process.env.HOME || os.homedir();
export const at = (place: string) => (place === home() ? '~' : place.startsWith(`${home()}/`) ? `~${place.slice(home().length)}` : place);
/** A place as it can be typed again, into a shell or at the prompt. (Within double quotes a shell still reads $ and `.) */
export function typed(place: string): string {
  if (/^[\p{L}\p{M}\p{N}_./~+-]+$/u.test(at(place))) return at(place);
  return /["$`\\!]/.test(place) ? `'${place.replaceAll("'", "'\\''")}'` : `"${place}"`;
}
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const dayWords = (day: string) => { const [year, month, date] = day.split('-').map(Number); return `${date} ${MONTHS[month! - 1]} ${year}`; };
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const isPerson = () => process.stdin.isTTY === true && process.stdout.isTTY === true;
export const faint = (text: string) => (process.stdout.isTTY && !process.env.NO_COLOR ? `\x1b[2m${text}\x1b[0m` : text);
export const say = (...lines: string[]) => process.stdout.write(`${lines.join('\n')}\n`);
/** What can be typed, and what comes of it. */
export const line = (command: string, what: string) => `   ${command.padEnd(25)}  ${what}`;
