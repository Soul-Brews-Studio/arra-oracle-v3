// processLearnings on disk: a temp repo root, a temp HOME and a temp data dir. `notes()` lists the files it wrote.
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

export const root = tempDir('arra-trace-learning-');
export const repo = path.join(root, 'repo');
for (const dir of [repo, path.join(root, 'home'), path.join(root, 'data')]) fs.mkdirSync(dir, { recursive: true });
process.env.HOME = path.join(root, 'home');
process.env.ORACLE_DATA_DIR = path.join(root, 'data');
process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
process.env.ORACLE_REPO_ROOT = repo;

export const { processLearnings } = await import('@/trace/learning-files.ts');
export const notesDir = path.join(repo, 'ψ', 'memory', 'learnings');
export const notes = () => (fs.existsSync(notesDir) ? fs.readdirSync(notesDir).sort() : []);
export const read = (rel: string) => fs.readFileSync(path.join(repo, rel), 'utf-8');
/** The frontmatter lines of a note, between the two `---`. */
export const frontmatter = (rel: string) => read(rel).split('\n---\n')[0].split('\n').slice(1);
