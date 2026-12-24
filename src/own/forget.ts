/** `arra forget <folder>`: its notes leave the index. The files are not touched, and naming the folder again brings everything back. */
import { readConfig, writeConfig } from '@/arra/state.ts';
import { db, sqlite } from '@/db/index.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { dropVectors } from './meaning.ts';
import { asideDir } from './put-aside.ts';
import { fileOf, folders, rowsOf, toldBy } from './folders.ts';
import fs from 'node:fs';
import path from 'node:path';

export async function forget(folder: string): Promise<{ known: boolean; notes: number }> {
  const known = folders().includes(folder);
  if (!known) return { known, notes: 0 };
  const rows = rowsOf(folder);
  const ids = rows.map((row) => row.id);
  removeDocuments({ sqlite, db }, ids);
  await dropVectors(ids);
  const config = readConfig()!;
  writeConfig({ ...config, folders: (config.folders ?? []).filter((one) => one !== folder) });
  return { known, notes: new Set(rows.map((row) => row.f)).size };
}

const LAST = 'own_last_shown';
/** Which note stood first in the last answer: `forget that` means this one. */
export const showed = (id: string | null) => sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = ?3').run(LAST, id, Date.now());

/** Takes back what was told: its file is put aside, and its note goes with it. `file`: a note of a folder, which is the person's own file and is not touched. */
export async function forgetThat(): Promise<{ file: string; aside: string | null } | null> {
  const id = (sqlite.query('SELECT value FROM settings WHERE key = ?').get(LAST) as { value: string | null } | null)?.value;
  const row = id ? sqlite.query('SELECT id, source_file AS f FROM oracle_documents WHERE id = ?').get(id) as { id: string; f: string } | null : null, file = row && fileOf(row.f);
  if (!row || !file) return null;
  if (!toldBy(file)) return { file, aside: null };
  const aside = path.join(asideDir(), path.basename(file));
  fs.mkdirSync(path.dirname(aside), { recursive: true });
  fs.renameSync(file, aside);
  const pieces = (sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ?').all(row.f) as Array<{ id: string }>).map((one) => one.id); // a long one lies in several
  removeDocuments({ sqlite, db }, pieces);
  await dropVectors(pieces);
  return { file, aside };
}
