/** Which files of private spaces lie in a shared folder, for `notes move-private-files`. Reads only. */
import type { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isTextOf, olderThan, traceWrote } from '@/indexer/file-evidence.ts';
import { privateSince } from '@/indexer/private-since.ts';
import { givenPaths, readGivenBack, regularPlace } from '@/indexer/given-back.ts';
import { givenNow, placeOf } from './given-now.ts';
import { closedByHand } from '@/indexer/closed-by-hand.ts';
import { indexedByRuns, namedByPrivateTools, onPrivateGround } from '@/indexer/first-indexed.ts';
import { isIndexCopy } from '@/indexer/index-copy.ts';
import { fileReader, projectPlaces } from '@/indexer/row-source.ts';
import { noteFolder } from '@/vault/space-files.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { DEFAULT_TENANT_ID, runWithTenant } from '@/middleware/tenant.ts';
import { overridesPath, readOverrides } from '@/tiers/store.ts';
import { tenantPathOwner } from '@/tools/read-owner.ts';
import { realLocation, within } from '@/util/dir-inside.ts';
import { planDistilled } from './distilled.ts';
import { copiesOfNote, ROW, saysItIs, writers, wroteFile, type Row } from './evidence.ts';
import { heldPath, readJournal, unreadLines, type Entry } from './journal.ts';
import { folded, isItsName, sameFile, spellingsIn } from './spellings.ts';
import { strayCopies } from './strays.ts';
import { ownerlessFiles } from './ownerless.ts';
import { unnamedFor } from './unnamed-files.ts';
import { namesFile, tracesNaming } from './traces.ts';

/** One file to move. `from` is its `source_file`, relative to `base`; `to` is relative to the notes root. */
export interface PrivateFile {
  space: string; from: string; to: string;
  /** The root `from` lies under: the notes root, or the vault repo an older build wrote to. */
  base: string;
  /** Notes of the default space to hand to `space` with the file: distilled from its trace. */
  give: string[];
  /** Other spellings of `from` that rows have for this file, on a disk that takes them for one. */
  spelled: string[];
  /** Rows of other spaces an index run made from the file: removed with it. */
  copies: string[];
}
export interface SpaceCount {
  space: string;
  /** Files to move: named by a note's row, by a trace, by a note distilled from a trace. */
  notes: number; traces: number; distilled: number;
  /** Rows of OTHER spaces an index run made from this space's files, moved now or before: removed by --apply. */
  copies: number;
  /** Entries of the shared tier-overrides.json that name a note of this space. */
  overrides: number;
  /** Moves of an earlier run whose last steps are left. */
  finish: number;
  /** Left where they are: only an index run named them; the file is not there; it is in a project's vault this run was not given; whose it is is not certain; or it is there again under the old name of a moved file. */
  indexed: number; missing: number; vault: number; /** There, but behind a link that leads out of the root: not touched. */ outside: number; unsure: number; back: number;
  /** Of `back`: the very bytes that were moved, so an old copy of the note. A person removes it. */
  same: number;
  /** Lines of the move's journal nobody can read whole. */
  unread: number;
}
export interface MovePlan {
  files: PrivateFile[]; counts: SpaceCount[]; /** The vault it looked into. Null for a copied data folder too: its settings name the vault of the original. */ vault: string | null;
  /** Moves an earlier run left before the end. `held`: only the file taken out of the shared folder is still to be compared. */
  finish: Array<Entry & { held: boolean }>;
  /** Copies whose private file is gone from the shared folder already. */
  stale: string[];
  /** Distilled notes whose file is gone: only the rows change hands. */
  rowsOnly: Array<{ space: string; id: string }>;
  distilled: { give: string[]; unsure: string[] };
  /** Rows of other spaces with the id or the path of a private note and other words, or none to compare: left for a person. */
  alike: string[];
  /** Rows (ids) with a source of their own, and files, that have some words of a private note: it may only quote them. Open, and counted. */
  quotes: string[]; quotingFiles: string[];
  /** Files in nobody's ground a run for a private space read too, but the default space had them in its index first: its own, open. Its owner looks at the names. The number for other open spaces. */
  openFirst: string[]; openElsewhere: number;
  /** Of `left`: the default space has the older row, but nothing proves it any more, as after an edit. Closed for that space too. */
  unproved: string[];
  /** The same for files a tool of a private space has a row on, and the default space the older one: closed for everybody but that space, until given back. */
  named: string[];
  /** Files a person gave back (given-back.ts), as numbers: open now; closed all the same; entries nobody can read (-1: the whole list). */
  givenBack: { open: number; closed: number; broken: number };
  /** The files left as `vault`, `unsure` or `back`. A name can hold words of the note. `gone`: notes whose file is not on the disk. */
  left: string[]; gone: string[];
  /** Files a tool wrote and nothing says the owner of, closed: handoffs in a shared inbox from before this build (absolute paths), learnings of a lost trace. */
  handoffs: string[]; lostTraces: string[];
  /** Other learnings no row and no trace names: files somebody put there by hand and has not indexed. Open. */
  unowned: number;
}
export interface Roots { root: string; vaultRoot?: string | null }

export const sha256File = (file: string): string => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

/** The file under the root, when it is a regular file that really lies in the root or its ψ; else null. */
export function regularFile(root: string, sourceFile: string): string | null {
  if (path.isAbsolute(sourceFile)) return null;
  const file = path.resolve(root, sourceFile);
  const real = realLocation(file);
  const homes = [realLocation(path.resolve(root)), realLocation(path.join(root, 'ψ'))];
  if (!real || !within(path.resolve(root), file) || !homes.some((home) => home && within(home, real))) return null;
  try { return fs.lstatSync(file).isFile() ? file : null; } catch { return null; }
}

/** A file that cannot be read says nothing about whose it is. */
function readable(ask: () => boolean): boolean {
  try { return ask(); } catch (error) { if ((error as { code?: string }).code) return false; throw error; }
}

const isThere = (file: string) => { try { fs.lstatSync(file); return true; } catch { return false; } };

/** The same name for the same file on every run, so a run that was cut short goes on where it was. No words of the note in it. */
function targetOf(sqlite: Database, root: string, space: string, base: string, from: string): string {
  const date = /^\d{4}-\d{2}-\d{2}/.exec(path.basename(from))?.[0] ?? new Date(fs.statSync(path.resolve(base, from)).mtimeMs).toISOString().slice(0, 10);
  const id = createHash('sha256').update(`${space}\0${base === root ? '' : 'vault/'}${from}`).digest('hex').slice(0, 12);
  const name = runWithTenant(space, () => `${noteFolder(root, 'memory/learnings', { row: true }).rel}/${date}_${id}`);
  // A note, or a trace's file (it has no row), is there already when the old name was used again after its first file had moved.
  let to = `${name}.md`;
  for (let n = 2; namesFile(sqlite, to); n += 1) to = `${name}-${n}.md`;
  return to;
}

export function planMove(sqlite: Database, { root, vaultRoot }: Roots): MovePlan {
  const plan: MovePlan = { files: [], counts: [], vault: vaultRoot ?? null, finish: [], stale: [], rowsOnly: [], distilled: { give: [], unsure: [] }, alike: [], quotes: [], quotingFiles: [], left: [], gone: [], handoffs: [], lostTraces: [], openFirst: [], openElsewhere: 0, unproved: [], named: [], givenBack: { open: 0, closed: 0, broken: 0 }, unowned: 0 };
  const distilled = planDistilled(sqlite, root);
  const byName = sqlite.query(`SELECT ${ROW} FROM oracle_documents WHERE source_file = ?`), { elsewhere } = fileReader(sqlite, [root, vaultRoot], projectPlaces(root));
  const onFile = (file: string) => (byName.all(file) as Row[]).filter((row) => !elsewhere(row)); // a page in a project may have the name: its rows are its own
  const spaceOf = (row: Row) => (row.tenant_id ?? DEFAULT_TENANT_ID).toLowerCase();
  const traces = tracesNaming(sqlite);
  const doubt = new Set<string>(), otherNames = spellingsIn(sqlite), along = new Set<string>();
  const missing = new Set<string>(), unnamed = unnamedFor(sqlite, { root, vaultRoot, traces, give: distilled.give, doubt });
  const ground = onPrivateGround(sqlite, { root, vaultRoot, traces }), runs = indexedByRuns(sqlite, { root, vaultRoot, traces });
  const named = namedByPrivateTools(sqlite, { root, vaultRoot, traces }), provable = [...named, ...runs.closed].filter((item) => item.unproved);
  const givenBack = givenNow(sqlite, { root, vaultRoot, traces, give: distilled.give, doubt }, provable);
  const byRuns = new Set([...runs.closed, ...runs.open].map(({ file }) => file)); // counted by themselves below
  const sameAs = (file: string) => (name: string) => name === file || (folded(name) === folded(file) && sameFile(path.resolve(root, name), path.resolve(root, file)));
  for (const space of [...privateSpaces()].sort()) {
    const count: SpaceCount = { space, notes: 0, traces: 0, distilled: 0, copies: 0, overrides: 0, finish: 0, indexed: 0, missing: 0, vault: 0, outside: 0, unsure: 0, back: 0, same: 0, unread: unreadLines(root, space) };
    const given = new Map(distilled.give.filter((item) => item.space === space).map(({ row }) => [row.id, row]));
    const named = sqlite.query(`SELECT DISTINCT source_file AS f FROM oracle_documents WHERE lower(tenant_id) = ? AND instr(source_file, 'ψ/') > 0 ORDER BY 1`).all(space) as Array<{ f: string }>;
    const byTrace = new Set([...traces].filter(([, by]) => by.some((trace) => trace.space === space)).map(([file]) => file));
    const drop = (all: Row[]) => { const rows = all.filter((row) => !row.project); count.copies += rows.length; return rows.map((row) => row.id); }; // one of a project goes for its own words (`stray`), or stays, closed, counted with `alike`

    for (const from of new Set([...named.map((row) => row.f), ...[...given.values()].map((row) => row.source_file), ...byTrace])) {
      if (tenantPathOwner(from) === space) { for (const row of given.values()) if (row.source_file === from) plan.rowsOnly.push({ space, id: row.id }); continue; }
      if (along.has(from)) continue; // goes with another spelling of its name
      const here = [root, vaultRoot].find((dir) => dir && regularFile(dir, from));
      const spelled = here ? otherNames(from).filter((name) => sameFile(path.resolve(here, name), path.resolve(here, from))) : [];
      const rows = [from, ...spelled].flatMap(onFile);
      const give = rows.filter((row) => given.has(row.id));
      const mine = [...writers(rows.filter((row) => spaceOf(row) === space)), ...give];
      const foreign = rows.filter((row) => spaceOf(row) !== space && !given.has(row.id));
      const by = byTrace.has(from) && mine.length === 0 ? traces.get(from)! : null;
      if (!by && mine.length === 0) { if (!byRuns.has(from) && rows.some((row) => spaceOf(row) === space && !row.id.toLowerCase().startsWith(`${space}:`))) count.indexed += 1; continue; }
      const base = regularFile(root, from) ? root : vaultRoot && regularFile(vaultRoot, from) ? vaultRoot : null;
      if (!base) {
        const inVault = !vaultRoot && !from.startsWith('ψ/');
        const outside = !inVault && [root, vaultRoot].some((dir) => dir && isThere(path.resolve(dir, from))); // a folder on the way is a link out of ψ
        count[inVault ? 'vault' : outside ? 'outside' : 'missing'] += 1;
        if (!inVault && !outside) missing.add(from);
        if (inVault || outside) plan.left.push(from); // the file stays; the rows below do not need it
        plan.stale.push(...drop(copiesOfNote(mine, foreign))); // the note is private and its file is gone: these are what is left of it elsewhere
        for (const row of give) plan.rowsOnly.push({ space, id: row.id });
        continue;
      }
      const file = path.resolve(base, from), naming = traces.get(from) ?? [];
      if (!isItsName(file, from) && spelled.some((name) => mine.some((row) => row.source_file === name) && isItsName(file, name))) continue; // a row of this space has the right spelling: it takes this one along
      const says = saysItIs(file, from, space);
      const ok = readable(() => (says || isItsName(file, from)) && (by
        ? by.every((trace) => trace.space === space) && (says || by.some((trace) => traceWrote(file, trace.query) === true && !olderThan(file, trace.created_at))) && foreign.every((row) => isIndexCopy(row))
        : wroteFile(sqlite, file, mine, foreign, says) && naming.every((trace) => trace.space === space)));
      if (!ok && [from, ...spelled].some((name) => givenBack.has(name))) continue;
      if (!ok) { count.unsure += 1; plan.left.push(from); doubt.add(from); continue; }
      count[by ? 'traces' : give.length ? 'distilled' : 'notes'] += 1;
      for (const name of spelled) along.add(name);
      plan.files.push({ space, from, spelled, to: targetOf(sqlite, root, space, base, from), base, give: give.map((row) => row.id), copies: drop(foreign) });
    }
    // What earlier runs moved. Nothing is taken away on the journal's word: whose the file is is asked again now.
    const planned = new Set(plan.files.map((file) => `${file.base}\0${file.from}`));
    for (const { done, ...entry } of readJournal(root, space)) {
      const base = entry.base ?? root, rows = onFile(entry.from);
      if (planned.has(`${base}\0${entry.from}`)) continue;
      const there = fs.existsSync(path.resolve(base, entry.from));
      if (!done && !namesFile(sqlite, entry.to)) continue; // the rows were never pointed at the copy
      // Somebody may have written a new file under the old name since: by its name alone it is not the note's.
      const ids = onFile(entry.to).map((row) => row.id), at = path.resolve(base, entry.from);
      const others = rows.some((row) => !isIndexCopy(row)) || traces.has(entry.from) || (there && !done && sha256File(at) !== entry.sha256 && !readable(() => isTextOf(sqlite, at, ids)));
      const waits = fs.existsSync(heldPath(root, entry.to)); // the old file is out of the shared folder: what lies there now is somebody's new one
      if (there && done) { count.back += 1; if (sha256File(path.resolve(base, entry.from)) === entry.sha256) count.same += 1; plan.left.push(entry.from); }
      else if (there && others && !waits) { count.unsure += 1; plan.left.push(entry.from); continue; }
      if (!done || waits) { plan.finish.push({ ...entry, held: done || (there && others) }); count.finish += 1; }
      if (!there || (!done && !others)) plan.stale.push(...drop(rows.filter((row) => spaceOf(row) !== space && isIndexCopy(row) && !plan.stale.includes(row.id))));
    }
    // Files an index run read for this space before any other: written here by hand, or somebody else's.
    for (const { file } of runs.closed.filter((item) => item.space === space)) if (!givenBack.has(file) && !plan.left.includes(file)) { count.unsure += 1; plan.left.push(file); }
    // Files no row and no trace names, with the words of a note of this space.
    for (const { file, how, note } of unnamed.filter((item) => item.space === space)) {
      if ([...plan.left, ...plan.files.map((item) => item.from)].some(sameAs(file))) continue; // a row names it, in another spelling
      const was = note.names[0]!, twice = unnamed.filter((item) => item.note === note && item.how === 'same').length > 1;
      if (how === 'quotes') { plan.quotingFiles.push(file); continue; }
      if (how === 'same' && !note.file && !twice && note.ids.length === 1 && missing.delete(was)) { // the note's own file, under a new name
        count.missing -= 1; count.notes += 1;
        plan.files.push({ space, from: file, spelled: [was], to: targetOf(sqlite, root, space, root, file), base: root, give: [], copies: [] });
      } else { count.unsure += 1; plan.left.push(file); }
    }
    count.overrides = overridesOf(sqlite, root, space, new Set(plan.files.filter((file) => file.space === space).map((file) => file.from))).length;
    plan.counts.push(count);
  }
  plan.gone = [...missing].sort();
  // What other spaces hold of these notes under another name. The database is asked, so no file has to be there.
  const taken = new Set([...plan.stale, ...plan.files.flatMap((file) => file.copies)]);
  const stray = strayCopies(sqlite, { root, vaultRoot, traces, give: distilled.give, doubt });
  for (const { space, row } of stray.sure) if (!taken.has(row.id)) { plan.stale.push(row.id); plan.counts.find((count) => count.space === space)!.copies += 1; }
  const byHand = closedByHand(sqlite, { root, vaultRoot }); // of a file that lies in the space's folder by now a run's rows are left over
  for (const { space, copies } of byHand) for (const id of copies) if (!taken.has(id) && !plan.stale.includes(id)) { plan.stale.push(id); plan.counts.find((count) => count.space === space)!.copies += 1; }
  plan.alike = stray.unsure.map(({ row }) => row.id).filter((id) => !taken.has(id));
  // What others have of a file in a private space's own ground: closed. Counted here unless a rule above has the row already.
  const seen = new Set([...taken, ...plan.stale, ...plan.alike, ...distilled.unsure, ...distilled.give.map(({ row }) => row.id)]);
  for (const { space, file, rows } of [...ground, ...byHand]) if (rows.some((id) => !seen.has(id)) && !plan.left.includes(file)) { (plan.counts.find((count) => count.space === space) ?? plan.counts[0]!).unsure += 1; plan.left.push(file); }
  const away = new Set(plan.files.flatMap((file) => [file.from, ...file.spelled]));
  for (const { file, space } of named) if (!givenBack.has(file) && !away.has(file) && !plan.left.some(sameAs(file))) { plan.counts.find((count) => count.space === space)!.unsure += 1; plan.left.push(file); }
  plan.named = named.filter((item) => item.unproved && !givenBack.has(item.file) && !away.has(item.file)).map(({ file }) => file).sort();
  plan.openFirst = runs.open.filter((item) => item.space === DEFAULT_TENANT_ID).map(({ file }) => file).sort();
  plan.unproved = runs.closed.filter((item) => item.unproved && plan.left.includes(item.file)).map(({ file }) => file).sort();
  plan.openElsewhere = runs.open.length - plan.openFirst.length;
  plan.quotes.push(...stray.quotes.map(({ row }) => row.id).filter((id) => !taken.has(id)));
  const going = new Set([...plan.files.flatMap((file) => file.give), ...plan.rowsOnly.map((row) => row.id)]);
  plan.distilled = { give: [...going], unsure: [...distilled.unsure, ...distilled.give.map(({ row }) => row.id).filter((id) => !going.has(id))] };
  // Another rule may have closed a file that was given back: it counted it, by its row.
  const doubted = new Set([...plan.alike, ...plan.stale]), closedNow = [...named, ...runs.closed], stands = closedNow.filter(({ file, rows }) => givenBack.has(file) && !plan.left.includes(file) && !rows.some((id) => doubted.has(id)));
  const shut = new Set([...plan.left, ...plan.files.map((item) => item.from), ...closedNow.filter((item) => !stands.includes(item)).map(({ file }) => file), ...ground.map(({ file }) => file)].map((file) => placeOf({ root, vaultRoot }, file)));
  plan.givenBack = { open: stands.length, broken: readGivenBack(sqlite).broken, closed: [...givenPaths(sqlite)].filter((place) => shut.has(place) || !regularPlace(place)).length };
  const names = (dir: string) => { try { return fs.readdirSync(path.join(root, dir)).filter((name) => name.endsWith('.md')); } catch { return []; } };
  const ownerless = ownerlessFiles(sqlite, { root, vaultRoot, traces }, privateSince(sqlite, root));
  plan.unproved = plan.unproved.filter((file) => !ownerless.some((item) => item.file === file)); // those open by a new name, not by giving back
  plan.handoffs = ownerless.filter((item) => item.kind === 'handoff').map(({ base, file }) => path.join(base, file)).sort();
  plan.lostTraces = ownerless.filter((item) => item.kind === 'trace').map(({ file }) => file);
  plan.unowned = names('ψ/memory/learnings').filter((name) => { const file = `ψ/memory/learnings/${name}`; return !traces.has(file) && onFile(file).length === 0 && !plan.lostTraces.includes(file); }).length;
  return plan;
}

/** The shared override file's entries for a note of this space alone, or for one of `taken`. */
export function overridesOf(sqlite: Database, root: string, space: string, taken = new Set<string>()): Array<[string, string]> {
  const on = sqlite.query(`SELECT ${ROW} FROM oracle_documents WHERE source_file = ?`);
  return Object.entries(readOverrides(overridesPath(root, DEFAULT_TENANT_ID))).filter(([key]) => {
    if (taken.has(key)) return true;
    const rows = on.all(key) as Row[];
    return rows.length > 0 && rows.every((row) => row.tenant_id?.toLowerCase() === space) && writers(rows).length > 0;
  });
}
