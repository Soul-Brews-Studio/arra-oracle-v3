/**
 * For the rules that go by the name of a file (other-space-notes.ts): is it the file a tool's row names, or another one that is only called so? Names count from the
 * notes root and the vault of the server (notes-place.ts). A page in the folder of a project has a `ψ/…` name as well, and may have the date and the title of a
 * private note.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../config.ts';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { withoutExpansions } from '../search/acronyms.ts';
import { vaultOf } from '../vault/vault-of.ts';
import { isNotesPlace, notesPsi } from './closed-notes.ts';
import { stripFrontmatter } from './frontmatter.ts';
import type { IdRow } from './index-copy.ts';
import { firstText } from './note-words.ts';
import { byPlace, psiOf } from './notes-place.ts';
import { fileReader, realOf, projectPlaces, type RowOfFile } from './row-source.ts';
import { givenWords, nothingOf } from './same-words.ts';

export interface NamedFiles {
  /** An index run of another folder: there a name says nothing, the words are asked later (leave-out.ts). */
  runElsewhere: boolean;
  /** What a tool's row may call the file. */
  namesOf: (file: string) => string[];
  /** The file is not the one the note's row names, and has no line of the note. False when a caller changed the words of the row: nobody knows then what they were. */
  onlyNamed: (file: string, row: IdRow) => boolean;
  /** An index run made the row of another file of that name. */
  ofAnother: (file: string, row: RowOfFile) => boolean;
}

export function namedFiles(sqlite: Database, disk: (file: string) => string, rule: { root?: string; file?: string; asks?: string }): NamedFiles {
  const elsewhere = rule.file === undefined && rule.root !== undefined && !isNotesPlace(sqlite, rule.root), runElsewhere = elsewhere && (rule.asks ?? 'run') === 'run';
  let named: Map<string, string[]> | null = null, places: Array<string | null> | null = null, reader: ReturnType<typeof fileReader>['fileOf'] | null = null; // looked up when a name is met
  const here = () => places ??= [REPO_ROOT, vaultOf(sqlite)];
  const load = () => {
    const spaces = [...privateSpaces()], psi = notesPsi(sqlite);
    const names = spaces.length ? sqlite.query(`SELECT DISTINCT source_file AS f FROM oracle_documents WHERE lower(tenant_id) IN (${spaces.map(() => '?').join(',')}) AND instr(source_file, 'ψ/') > 0`).all(...spaces) as Array<{ f: string }> : [];
    return byPlace(names.map(({ f }) => f), here()[1]!, psi, psi === psiOf(REPO_ROOT));
  };
  const textOf = (file: string) => withoutExpansions(stripFrontmatter(fs.readFileSync(file, 'utf-8')));
  return {
    runElsewhere,
    namesOf: (file) => [...new Set([...runElsewhere ? [] : [file], ...elsewhere ? (named ??= load()).get(realOf(disk(file))) ?? [] : []])],
    onlyNamed: (file, row) => {
      const all = here().flatMap((dir) => (dir ? [path.resolve(dir, row.source_file)] : [])), there = all.find((at) => fs.existsSync(at)), first = firstText(sqlite, row.id);
      if (first === null || (there ? [there] : all).some((at) => realOf(at) === realOf(disk(file)))) return false;
      try { return nothingOf(textOf(disk(file)), [first, ...there ? [textOf(there)] : []].map(givenWords).filter(({ size }) => size > 0)); } catch { return false; }
    },
    ofAnother: (file, row) => { const its = (reader ??= fileReader(sqlite, here(), projectPlaces(REPO_ROOT)).fileOf)(row); return its?.sure === true && its.at !== realOf(disk(file)); },
  };
}
