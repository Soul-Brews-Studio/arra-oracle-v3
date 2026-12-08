/**
 * What a plugin says it needs (#3162): `depends` in plugin.json (and in a plugin index entry) is a list of names, or
 * names with a version range, in any mix:
 *
 *   "depends": ["viz-data"]
 *   "depends": ["viz-data", { "arra-sessions": ">=26.12.8" }]
 *   "depends": { "viz-data": "*", "arra-sessions": ">=26.12.8" }
 *
 * A name alone means any version. Everything here is pure (no files, no database). Versions are semver, and arra's own
 * are CalVer `yy.m.d-alpha.HMM`, so ranges are read by the day: a bound without a prerelease tag compares the release
 * `yy.m.d` only (`>=26.12.8` holds for 26.12.8-alpha.1 and for 26.12.9-alpha.100, `<26.12.9` does not hold for
 * 26.12.9-alpha.100), a bound with a tag (`>=26.12.8-alpha.1437`) compares the whole version, ordered by semver
 * (alpha.1436 < alpha.1437 < 26.12.9-alpha.100). Bun.semver.satisfies is not used: it keeps every prerelease out of
 * a plain range, so `>=26.12.8` would never be true for arra itself.
 */
export type DependRanges = Record<string, string>;
export interface DependSpec { names: string[]; ranges: DependRanges }

const NAME = /^[a-z0-9][a-z0-9-]*$/;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const PART = String.raw`(?:\d+|[xX*])`;
const TOKEN = new RegExp(String.raw`^(>=|<=|>|<|=|\^|~)?v?(${PART})(?:\.(${PART}))?(?:\.(${PART}))?(?:-([0-9A-Za-z][0-9A-Za-z.-]*))?(?:\+[0-9A-Za-z.-]+)?$`);

type Triple = [number, number, number];
interface Bound { op: string; parts: Array<number | null>; pre?: string }

/** `>= 1.2.3 <2` -> `>=1.2.3 <2` (an operator may be spaced from its version). */
const compact = (range: string): string => range.trim().replace(/(>=|<=|>|<|=|\^|~)\s+/g, '$1');

function bound(token: string): Bound | null {
  if (token === '*' || token === 'x' || token === 'X') return { op: '', parts: [null, null, null] };
  const m = TOKEN.exec(token);
  if (!m) return null;
  const parts = [m[2], m[3], m[4]].filter((part) => part !== undefined).map((part) => (/^\d+$/.test(part) ? Number(part) : null));
  while (parts.length < 3) parts.push(null);
  if (parts.some((part, i) => part === null && parts.slice(i).some((later) => later !== null))) return null; // 1.x.3
  if (m[5] && parts.includes(null)) return null; // 1.2-alpha
  return { op: m[1] ?? '', parts, ...(m[5] ? { pre: m[5] } : {}) };
}

function alternatives(range: string): Bound[][] | null {
  const text = compact(range);
  if (!text) return null;
  const out: Bound[][] = [];
  for (const alt of text.split('||')) {
    const tokens = alt.trim().split(/\s+/).filter(Boolean);
    const bounds = tokens.map(bound);
    if (!bounds.length || bounds.some((b) => b === null)) return null;
    out.push(bounds as Bound[]);
  }
  return out;
}

/** Why `range` is not a version range, or undefined when it is. */
export function rangeProblem(range: unknown): string | undefined {
  if (typeof range !== 'string') return 'a range must be text';
  return alternatives(range) ? undefined : `${JSON.stringify(range)} is not a version range (use for example ">=26.12.8", "^26.12.0", "26.12.x" or "*")`;
}

const triple = (version: string): Triple | null => {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
const text = (t: Triple, pre?: string): string => `${t.join('.')}${pre ? `-${pre}` : ''}`;

/** -1, 0 or 1; `ref` decides how far the comparison looks: with no prerelease tag, only the release `yy.m.d`. */
function cmp(version: string, ref: Triple, pre: string | undefined): number {
  const v = triple(version);
  if (!v) return NaN;
  if (pre === undefined) {
    for (let i = 0; i < 3; i++) if (v[i] !== ref[i]) return v[i] < ref[i] ? -1 : 1;
    return 0;
  }
  return Bun.semver.order(version.trim().replace(/^v/, '').split('+')[0], text(ref, pre));
}

const fill = (parts: Array<number | null>): Triple => [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
const next = (t: Triple, at: 0 | 1 | 2): Triple => (at === 0 ? [t[0] + 1, 0, 0] : at === 1 ? [t[0], t[1] + 1, 0] : [t[0], t[1], t[2] + 1]);

function holds(version: string, b: Bound): boolean {
  const lo = fill(b.parts);
  const given = b.parts.filter((part) => part !== null).length; // 0 = `*`, 1 = 26, 2 = 26.12, 3 = 26.12.8
  const above = (r: Triple, pre?: string) => cmp(version, r, pre) >= 0;
  const below = (r: Triple, pre?: string) => cmp(version, r, pre) < 0;
  const widest = Math.max(0, given - 1) as 0 | 1 | 2; // the last part a partial version names
  switch (b.op) {
    case '>=': return above(lo, b.pre);
    case '<': return below(lo, b.pre);
    case '>': return given === 3 ? cmp(version, lo, b.pre) > 0 : given === 0 ? false : above(next(lo, widest));
    case '<=': return given === 3 ? cmp(version, lo, b.pre) <= 0 : given === 0 ? true : below(next(lo, widest));
    case '^': {
      const at = lo[0] > 0 || given === 1 ? 0 : lo[1] > 0 || given === 2 ? 1 : 2;
      return above(lo, b.pre) && below(next(lo, at));
    }
    case '~': return above(lo, b.pre) && below(next(lo, given >= 2 ? 1 : 0));
    default: // exact, or a partial version / wildcard: 26.12 = 26.12.x
      if (given === 0) return triple(version) !== null;
      if (given === 3) return cmp(version, lo, b.pre) === 0;
      return above(lo) && below(next(lo, widest));
  }
}

/** Does `version` satisfy `range`? A range that cannot be read, or a version that is not semver, satisfies nothing. */
export function satisfies(version: string, range: string): boolean {
  const alts = alternatives(range);
  return !!alts && triple(version) !== null && alts.some((bounds) => bounds.every((b) => holds(version, b)));
}

/** The manifest's (or index entry's) `depends`: names and ranges. Throws with the field that is wrong. */
export function parseDepends(raw: unknown, field = 'depends'): DependSpec {
  const names: string[] = [];
  const ranges: DependRanges = {};
  const add = (name: unknown, range?: unknown) => {
    if (typeof name !== 'string' || !NAME.test(name)) throw new Error(`${field} names must be plugin names (lowercase letters, digits, -), got: ${JSON.stringify(name)}`);
    if (range !== undefined) {
      const problem = rangeProblem(range);
      if (problem) throw new Error(`${field}.${name}: ${problem}`);
      const normal = compact(range as string);
      if (ranges[name] !== undefined && ranges[name] !== normal) throw new Error(`${field}.${name} has two different ranges`);
      ranges[name] = normal;
    }
    if (!names.includes(name)) names.push(name);
  };
  if (raw === undefined) return { names, ranges };
  if (isRecord(raw)) for (const [name, range] of Object.entries(raw)) add(name, range);
  else if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isRecord(item)) for (const [name, range] of Object.entries(item)) add(name, range);
      else add(item);
    }
  } else throw new Error(`${field} must be an array of names or { name: range }`);
  return { names, ranges };
}

/** `viz-data >=26.12.8` for messages. */
export const needText = (name: string, ranges: DependRanges | undefined): string => (ranges?.[name] ? `${name} ${ranges[name]}` : name);
