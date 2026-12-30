/**
 * All that `remember` needs before it writes: my own folder, and the day. Nothing is imported here on purpose. src/config.ts checks every setting when it is
 * loaded and throws when one is wrong (an index folder that may not be written, for one), and then the words would be lost before they are a file.
 */

/** My own folder, `~/arra`: whoever starts this process has named it (cli/src/lib/own-arra.ts). */
export const ownPlace = (): string => process.env.ORACLE_REPO_ROOT!.trim();

const pad = (n: number) => String(n).padStart(2, '0');
/** The day by the clock on the wall. */
export const today = (at = new Date()): string => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
