/**
 * What belongs to which server. The space, the tenant and the token are kept as `<name>@<origin>`, for every server, home
 * included; the server the person chose is one value of its own, and its presence is the yes.
 *
 * Names without a server in them are read here and nowhere else. They are put in order once for each browser storage, when
 * this module loads and before space.ts wraps fetch:
 *
 *   nothing here speaks of another server  -> the values move to the home server's names, never over a value that is there
 *   something does                          -> they are removed, a notice names them, and a stored address is asked about
 *
 * Every change is read back, and `done` is written last. Until then this page load sends no space, tenant or token to any
 * server, and the next one goes on where this one stopped. `closing` means: what still stands under such a name is not the
 * home server's. Tabs share the storage without a lock, so what speaks of a server is read before and after the values.
 *
 * Limit: whoever clears this site's storage starts this again, so close other Studio tabs first. A page that is done and
 * hears of a clear writes `done` again.
 */
import { homeOrigin, hostOrigin, isPublicPage, serverOrigin } from './origins';
import { dropSure, putRoom, readSure, safeStorage } from './storage';

export const SPACE = 'arra-space';
export const TENANT = 'arra-tenant';
export const TOKEN = 'arra-tenant-token';
const VALUES = [TOKEN, TENANT, SPACE];
const ADDRESS = 'oracle-studio-host';
const ADDRESS_LIST = 'oracle-studio-host-recent';

const STATE = 'arra-server-keys';
const CHOSEN = 'arra-server';
const ASK = 'arra-server-ask';
const REMOVED = 'arra-server-removed';

let removed: string[] = [];
let ask: string | null = null;
const inBrowser = typeof window !== 'undefined';
const done = !inBrowser || putInOrder();
if (inBrowser && done) window.addEventListener?.('storage', (e) => { if (e.key === null || (e.key === STATE && e.newValue === null)) putRoom(STATE, 'done'); });

function putInOrder(): boolean {
  for (let turn = 0; turn < 4; turn += 1) {
    const state = readSure(STATE);
    if (state === 'done') return true;
    const before = signs();
    const values = VALUES.map((name) => ({ name, value: readSure(name) }));
    const after = signs();
    const now = readSure(STATE);
    if (state === undefined || now === undefined || !before || !after || values.some((v) => v.value === undefined)) return false;
    if (now !== state) continue; // another tab is at it: look again
    const others = state === 'closing' || before.others || after.others;
    if (!(others ? removeValues(values, after.address ?? before.address) : moveHome(values))) return false;
    return dropSure(ADDRESS) && dropSure(ADDRESS_LIST) && VALUES.every((name) => readSure(name) === null) && putRoom(STATE, 'done');
  }
  return false;
}

/** Does anything in the storage speak of another server? Null when it cannot be read. */
function signs(): { others: boolean; address: string | null } | null {
  const [address, list, asked, told] = [ADDRESS, ADDRESS_LIST, ASK, REMOVED].map(readSure);
  if (address === undefined || list === undefined || asked === undefined || told === undefined) return null;
  return { address, others: [address, ...addresses(list)].some(isOther) || asked !== null || told !== null };
}

/** A list that is no list of addresses counts as one address nobody can read. */
function addresses(list: string | null): string[] {
  if (list === null) return [];
  try {
    const all: unknown = JSON.parse(list);
    return Array.isArray(all) ? all.map(String) : [list];
  } catch { return [list]; }
}

/** Not the home server, and not a public page of ours written plainly. An address nobody can read is another server's. */
function isOther(address: string | null): boolean {
  if (!address?.trim()) return false;
  const origin = hostOrigin(address);
  if (!origin) return true;
  return origin !== homeOrigin && !(isPublicPage(origin) && /(?:\.buildwithoracle\.com|\.workers\.dev)/i.test(address));
}

type Values = Array<{ name: string; value: string | null | undefined }>;

/** One at a time, so it needs little room. */
function moveHome(values: Values): boolean {
  for (const { name, value } of values) {
    const own = serverKey(name, homeOrigin);
    const there = readSure(own);
    if (there === undefined || (value && there === null && !putRoom(own, value)) || !dropSure(name)) return false;
  }
  return putRoom(STATE, 'closing');
}

/** What was found is written down before the first removal; a storage too full for that gets room by the removal. */
function removeValues(values: Values, address: string | null): boolean {
  const other = isOther(address) ? serverOrigin(address) : null;
  if (other) ask = other;
  const noted = () => [putRoom(STATE, 'closing'), !other || putRoom(ASK, other)].every(Boolean); // each is a sign by itself
  const early = noted();
  removed = values.filter((v) => v.value).map((v) => v.name);
  const told = [...new Set([...storedRemoved(), ...removed])];
  if (told.length) safeStorage.setItem(REMOVED, told.join(' '));
  const gone = VALUES.map(dropSure).every(Boolean);
  return (early || noted()) && gone;
}

export function serverKey(name: string, server: string): string { return `${name}@${server}`; }
/** Nothing while the storage is not in order. */
export const serverValue = (name: string, server: string): string => (done ? safeStorage.getItem(serverKey(name, server)) ?? '' : '');
export function setServerValue(name: string, server: string, value: string): void {
  if (value) putRoom(serverKey(name, server), value); else safeStorage.removeItem(serverKey(name, server));
}

/** The server the person said yes to, or null: the home server. The value is the yes. */
export function chosenServer(): string | null {
  const origin = !inBrowser ? null : serverOrigin(safeStorage.getItem(CHOSEN));
  return origin === homeOrigin ? null : origin;
}
/** Null: back to the home server. False when this browser could not keep the choice: then the one before it stays. */
export function chooseServer(origin: string | null): boolean {
  if (origin === null || origin === homeOrigin) return dropSure(CHOSEN);
  const before = readSure(CHOSEN);
  if (before === undefined) return false;
  if (putRoom(CHOSEN, origin)) return true;
  notKept = { origin, before };
  takeBack();
  return false;
}
let notKept: { origin: string; before: string | null } | null = null;
/** Takes a choice back that was written but not confirmed by the browser; another tab's choice stays. */
export function takeBack(): void {
  if (!notKept || safeStorage.getItem(CHOSEN) !== notKept.origin) return;
  if (notKept.before === null) safeStorage.removeItem(CHOSEN); else safeStorage.setItem(CHOSEN, notKept.before);
}

/** The stored address that was found, until the person has answered. */
export const serverToAsk = (): string | null => (!inBrowser ? null : ask ?? serverOrigin(safeStorage.getItem(ASK)));
export function answered(host: string): void {
  if (ask === host) ask = null;
  if (done && safeStorage.getItem(ASK) === host) safeStorage.removeItem(ASK); // until then it is a sign (signs above)
}

function storedRemoved(): string[] {
  return (safeStorage.getItem(REMOVED) ?? '').split(' ').filter((name) => VALUES.includes(name));
}
/** The names of the values that were removed, until the person has seen the notice. */
export const removedValues = (): string[] => (!inBrowser || !done ? [] : [...new Set([...removed, ...storedRemoved()])]);
export function noticeSeen(): void {
  removed = [];
  if (done) safeStorage.removeItem(REMOVED);
}
/** True when this page load sends no space, tenant or token, because this browser did not let Studio put its storage in order. */
export const storageRefused = (): boolean => !done;
