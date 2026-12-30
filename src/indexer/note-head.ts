/**
 * The words the server writes into the head of a note's file, and what a head says. The file has to be enough to build the index
 * again on another machine, so it carries whose it is and what replaced it:
 *
 *   arra_space: <id>            the space that wrote it; a file of the default space has none
 *   arra_private: true          that space was private on the server that wrote it
 *   arra_superseded_by: <id>    the note that replaced it, with arra_superseded_at and arra_superseded_reason
 *
 * Only the server writes them, from the space of the call: `signed` takes out what a caller's own text says under these names, also when
 * the text opens with a `---` of its own. What follows from them is decided in whose-file.ts: they can only close a file.
 */
import fs from 'node:fs';
import { isPrivateSpace } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { DEFAULT_TENANT_ID, activeTenantId, isValidTenantId } from '../middleware/tenant.ts';
import { mayOpen } from '../util/state-file.ts';

export interface Replaced { by: string | null; at: number | null; reason: string | null }
export interface NoteHead {
  /** The spaces it names: ids only, never `default`. One, unless somebody edited it. */
  spaces: string[];
  /** `no word`: the line is there and says no. The server writes nothing but `true`. */
  private: 'yes' | 'no word' | null;
  replaced: Replaced | null;
}

const SPACE = 'arra_space', PRIVATE = 'arra_private', BY = 'arra_superseded_by', AT = 'arra_superseded_at', REASON = 'arra_superseded_reason';
/** The head as an index run takes it off the text (frontmatter.ts, stripFrontmatter): the opening line, the lines, the closing one. */
const BLOCK = /^(---\r?\n)([\s\S]*?\r?\n)---[ \t]*(?=\r?\n|$)/;
/** Of a head that never ends, this much is looked at. */
const NO_END = 64 * 1024;

/** Where the lines of the head are. With a mark or an empty line before it, or without an end, a head is still read as one. */
function linesAt(text: string): { from: number; to: number } | null {
  const block = BLOCK.exec(text);
  if (block) return { from: block[1]!.length, to: block[1]!.length + block[2]!.length };
  const open = /^\s*---[ \t]*\r?\n/.exec(text); // \s takes a byte order mark too
  if (!open) return null;
  const from = open[0].length, rest = text.slice(from, from + NO_END), end = /^---/m.exec(rest);
  return { from, to: from + (end ? end.index : rest.length) };
}
/** Each line with its own line end, so that what is not touched stays byte for byte. */
const linesOf = (text: string) => text.split(/(?<=\n)/).filter(Boolean);

/** The server's own names are found however YAML may spell them; any other name (`tier`) only as core writes it. */
const lineOf = (name: string) => (name.startsWith('arra_') ? new RegExp(`^[ \\t]*["']?${name}["']?[ \\t]*:(.*)`, 'is') : new RegExp(`^${name}:(.*)`, 's'));
const OURS = new Map([SPACE, PRIVATE, BY, AT, REASON].map((name) => [name, lineOf(name)]));

function plain(raw: string): string {
  const value = raw.trim();
  if (/^".*"$/s.test(value)) { try { return String(JSON.parse(value)); } catch { return value.slice(1, -1); } }
  return /^'.*'$/s.test(value) ? value.slice(1, -1) : value.replace(/(?:^|\s+)#.*$/s, '');
}

/** What the head of this text says, or null when it has none of these words. */
export function headOf(text: string): NoteHead | null {
  const at = linesAt(text), inside = at ? text.slice(at.from, at.to) : '';
  if (!/arra_(?:space|private|superseded)/i.test(inside)) return null;
  const lines = linesOf(inside);
  const values = (name: string) => lines.flatMap((line) => { const found = OURS.get(name)!.exec(line); return found ? [plain(found[1]!)] : []; });
  const spaces = [...new Set(values(SPACE).map((value) => value.normalize('NFKC').trim()).filter(isValidTenantId).map(canonicalSpaceId))].filter((id) => id !== DEFAULT_TENANT_ID);
  const secret = values(PRIVATE), time = Date.parse(values(AT)[0] ?? '');
  const replaced = { by: values(BY)[0] || null, at: Number.isFinite(time) ? time : null, reason: values(REASON)[0] || null };
  if (!spaces.length && !secret.length && !replaced.by && !replaced.at) return null; // one of the words in another line, or a value that names no space
  return {
    spaces,
    private: secret.length === 0 ? null : secret.every((value) => /^(?:false|no|off|0|)$/i.test(value)) ? 'no word' : 'yes',
    replaced: replaced.by || replaced.at ? replaced : null,
  };
}

/** The same of a file on disk. */
export const readHead = (file: string): NoteHead | null => { const text = headText(file); return text === null ? null : headOf(text); };

/** As much of a file as its head takes, all of it when the head is a long one: what somebody writes into it must not hide the lines below. Null for one that is not there or cannot be read, and for the server's own files, which are not opened (util/state-file.ts). */
export function headText(file: string): string | null {
  let fd: number;
  try { if (!fs.statSync(file).isFile() || !mayOpen(file)) return null; fd = fs.openSync(file, 'r'); } catch { return null; }
  try {
    for (let size = 4096; ; size *= 8) {
      const bytes = Buffer.alloc(size), read = fs.readSync(fd, bytes, 0, size, 0), text = bytes.toString('utf-8', 0, read);
      if (read < size || !/^\s*---/.test(text) || BLOCK.test(text)) return text;
      if (size > NO_END) return fs.readFileSync(fd, 'utf-8');
    }
  } catch { return null; } finally { fs.closeSync(fd); }
}

/**
 * The text with these lines in its head. A value takes the place of the line that is there, or comes last; null takes the line out. The text
 * below the head stays as it is. A text without a head that an index run would see gets one in front, and one left empty goes again.
 */
export function setHeadLines(text: string, lines: Record<string, string | null>): string {
  const names = Object.keys(lines).map((name) => [name, OURS.get(name) ?? lineOf(name)] as const);
  const toWrite = new Map(Object.entries(lines).filter((entry): entry is [string, string] => entry[1] !== null));
  const block = BLOCK.exec(text), at = linesAt(text), end = block ? block[1]!.slice(3) : '\n';
  const kept = linesOf(at ? text.slice(at.from, at.to) : '').flatMap((line) => {
    const name = names.find(([, is]) => is.test(line))?.[0], ours = !!name && OURS.has(name);
    if (!name || (!block && !ours)) return [line];
    const value = block ? toWrite.get(name) : undefined; // a head no index run sees is not written into, only cleaned
    if (value === undefined) return ours ? [] : [line];
    toWrite.delete(name);
    return [`${name}: ${value}${/\r?\n$/.exec(line)?.[0] ?? end}`];
  });
  const added = [...toWrite].map(([name, value]) => `${name}: ${value}${end}`);
  if (!block) return `${added.length ? `---\n${added.join('')}---\n` : ''}${at ? `${text.slice(0, at.from)}${kept.join('')}${text.slice(at.to)}` : text}`;
  const inside = [...kept, ...added].join('');
  return inside ? `${block[1]}${inside}${text.slice(at!.to)}` : text.slice(block[0].length).replace(/^\r?\n/, '');
}

/** The lines that say whose a file is. A file of the default space says nothing. */
export function ownerLines(space: string): Record<string, string | null> {
  const id = canonicalSpaceId(space), named = id !== DEFAULT_TENANT_ID;
  return { [SPACE]: named ? id : null, [PRIVATE]: named && isPrivateSpace(id) ? 'true' : null };
}

const scalar = (value: string) => (/^[A-Za-z0-9][A-Za-z0-9._:/@+-]*$/.test(value) ? value : JSON.stringify(value));
/** The lines that say what replaced a note; null: nothing did. */
export const replacedLines = (mark: Replaced | null): Record<string, string | null> => ({
  [BY]: mark?.by ? scalar(mark.by) : null, [AT]: mark?.at ? new Date(mark.at).toISOString() : null, [REASON]: mark?.reason ? scalar(mark.reason) : null,
});

/** The text of a NEW note file as this server writes it for the calling space: every door that writes one goes through here. */
export const signed = (text: string, space: string = activeTenantId()): string => setHeadLines(text, { ...ownerLines(space), ...replacedLines(null) });
