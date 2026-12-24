/**
 * What is not read in a folder, and why: one line for each reason, with how many there are and one of them by name. Whoever passes something over
 * writes it down here, so nothing is left out without a word. Of private notes only the number is said, not the name.
 */
import path from 'node:path';
import { at, count, typed } from './say.ts';

const REASONS = {
  other: ['other file', 'other files', 'I read .md and .txt'],
  empty: ['empty file', 'empty files', ''],
  big: ['file over 2 MB', 'files over 2 MB', ''],
  'no text': ['file that holds no text', 'files that hold no text', ''],
  shut: ['file or folder I may not open', 'files or folders I may not open', ''],
  link: ['link', 'links', 'I do not follow links: name the folder one leads to'],
  hidden: ['hidden file or folder', 'hidden files or folders', ''],
  program: ['folder that a program fills', 'folders that programs fill', ''],
  studied: ['copy of a program below ψ/learn', 'copies of programs below ψ/learn', ''],
  clone: ['git clone', 'git clones', 'of a clone only its ψ, where notes lie; name one for all of it'],
  apart: ['folder that I read on its own', 'folders that I read on their own', ''],
  came: ['folder from another machine', 'folders from other machines', 'what came from there is not sent on'],
  key: ['note that seems to hold a key', 'notes that seem to hold a key', ''],
  private: ['note or folder that is private or of another space', 'notes or folders that are private or of another space', ''],
  closed: ['folder that may hold notes of a private space', 'folders that may hold notes of a private space', 'opened when ORACLE_PRIVATE_SPACES names those'],
} as const satisfies Record<string, readonly [one: string, more: string, hint: string]>;
export type Why = keyof typeof REASONS;
const ALL = Object.keys(REASONS) as Why[];

/** Reasons that lie in the file itself, not in its name: these are remembered file by file, so that a look can tell which of them are new. */
const OF_THE_FILE: ReadonlySet<Why> = new Set<Why>(['empty', 'big', 'no text', 'shut', 'private', 'closed']);

export class LeftOut {
  private readonly found = new Map<Why, { n: number; first: string }>();
  /** Of the files that are no notes: how many end how. */
  private readonly endings = new Map<string, number>();
  /** The files that were looked at and are not read. */
  readonly files = new Map<string, Why>();

  add(why: Why, place: string): void {
    if (OF_THE_FILE.has(why)) {
      if (this.files.has(place)) return;
      this.files.set(place, why);
    }
    const known = this.found.get(why);
    if (known) known.n++; else this.found.set(why, { n: 1, first: place });
    if (why !== 'other') return;
    const ending = path.extname(place).toLowerCase() || 'no ending';
    this.endings.set(ending, (this.endings.get(ending) ?? 0) + 1);
  }

  count(why: Why): number { return this.found.get(why)?.n ?? 0; }
  /** Files that a person may expect to be read. */
  missed(): number { return (['big', 'no text', 'shut', 'closed'] as const).reduce((sum, why) => sum + this.count(why), 0); }

  /** `3 links`: how many for each reason, without a name. */
  counts(but: readonly Why[] = []): Array<{ why: Why; said: string }> {
    return ALL.filter((why) => this.found.has(why) && !but.includes(why)).map((why) => {
      const n = this.count(why), [one, more] = REASONS[why];
      return { why, said: `${n.toLocaleString('en-US')} ${n === 1 ? one : more}` };
    });
  }

  /** One line for each reason. `from`: the folder that was named; places below it are said without it. */
  lines(from: string, but: readonly Why[] = []): string[] {
    return this.counts(but).map(({ why, said }) => {
      const { n, first } = this.found.get(why)!, name = onOneLine(path.relative(from, first) || at(first)), hint = REASONS[why][2];
      const example = why === 'private' ? '' : n === 1 ? `: ${name}` : `, like ${name}`, note = why === 'other' ? `${this.kinds()}; ${hint}` : hint;
      return `${said}${example}${note ? ` (${note})` : ''}`;
    });
  }

  private kinds(): string {
    const all = [...this.endings].sort((a, b) => b[1] - a[1]).map(([ending]) => onOneLine(ending));
    return `${all.slice(0, 4).join(', ')}${all.length > 4 ? ', ...' : ''}`;
  }
}

export const missedIn = (folder: string, n: number): string =>
  `${count(n, 'file or folder', 'files or folders')} in ${at(folder)} I do not read. Which, and why: arra ${typed(folder)}`;

/** A name may hold any sign, also one that moves the cursor of a terminal. */
export const onOneLine = (name: string): string => name.replace(/\p{Cc}/gu, '?');
