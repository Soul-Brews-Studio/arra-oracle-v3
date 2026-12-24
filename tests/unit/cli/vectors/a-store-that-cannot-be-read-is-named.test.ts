// A vector store that cannot be read stops the dry run and the move. The error says which file it is: a server may have several, and the person who reads it has to look at that one.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, fileOf, longText, oldNote, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { cleanVectorFiles, findVectors } from '@/cli/notes/vector-clean.ts';
import { vectorFilesIn } from '@/cli/notes/vector-files.ts';

let dir: string;
beforeEach(() => {
  clear(); oldNote('learning_2026-12-03_mossgate', longText('mossgate'));
  seed({ id: 'learning_2026-12-03_mossgate_0', sourceFile: fileOf('learning_2026-12-03_mossgate'), createdBy: 'indexer', content: longText('mossgate') });
  dir = tempDir('arra-named-store-');
});

test('a SQLite store that is no database', async () => {
  const file = path.join(dir, 'vectors.db');
  fs.writeFileSync(file, 'no database, only some words that somebody wrote there. '.repeat(100));
  await expect(findVectors(dbMod.sqlite, repoRoot, vectorFilesIn(dir))).rejects.toThrow(`${file}: `);
  await expect(cleanVectorFiles(dbMod.sqlite, repoRoot, vectorFilesIn(dir))).rejects.toThrow(`${file}: `);
});

test('a LanceDB folder with a table nobody can open', async () => {
  const folder = path.join(dir, 'lancedb');
  fs.mkdirSync(path.join(folder, 'notes.lance'), { recursive: true });
  await expect(findVectors(dbMod.sqlite, repoRoot, vectorFilesIn(dir))).rejects.toThrow(`${folder}: `);
});
