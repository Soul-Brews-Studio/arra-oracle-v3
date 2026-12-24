import fs from 'fs';
import path from 'path';
import { REPO_ROOT } from '@/config.ts';
import { signed } from '@/indexer/note-head.ts';
import { nameTaken, realLocation, within } from '@/util/dir-inside.ts';
import { hasControlCharacter } from '@/util/plain-text.ts';

const repoRoot = () => process.env.ORACLE_REPO_ROOT || REPO_ROOT;

export const INVALID_LEARNING_ID = 'Invalid learning id';
export const INVALID_LEARNING_SOURCE_FILE = 'Invalid learning sourceFile';

/** A chosen id: letters, digits and `._:-`, never a dot first (its file is `<id>.md`, and a note's name has no leading dot). */
export function safeLearningId(id: string): boolean {
  return /^[A-Za-z0-9_:-][A-Za-z0-9._:-]{0,159}$/.test(id);
}

/** A `sourceFile` as it is stored: relative, slashes one way, dots resolved. null when it is not a relative path. */
export function safeLearningSourceFile(sourceFile: string): string | null {
  if (hasControlCharacter(sourceFile)) return null; // the value as it arrived, ends included
  const trimmed = sourceFile.trim();
  if (!trimmed) return null;
  const normalized = path.posix.normalize(trimmed.replaceAll('\\', '/'));
  if (path.posix.isAbsolute(normalized) || normalized === '.' || normalized === '..') return null;
  if (normalized.startsWith('../')) return null;
  return normalized;
}

/** Where a `sourceFile` really is under the repo root (see realLocation); null when it is not a relative path. */
export function learningRealLocation(sourceFile: string): string | null {
  const safeSourceFile = safeLearningSourceFile(sourceFile);
  return safeSourceFile ? realLocation(path.resolve(repoRoot(), safeSourceFile)) : null;
}

/**
 * The file a learning's `sourceFile` names, or null. A learning's file is a note: a `.md` file under `ψ/memory/`, in no
 * folder and under no name that starts with a dot. It is judged as written and then as the file system sees it, against
 * the real `ψ` (a data dir's `ψ` is a link to the vault), so a folder that is a link to somewhere else is not a note
 * folder. Nothing is created here.
 */
export function learningSourcePath(sourceFile: string): string | null {
  const safeSourceFile = safeLearningSourceFile(sourceFile);
  if (!safeSourceFile) return null;
  const parts = safeSourceFile.split('/');
  if (parts.length < 3 || !safeSourceFile.endsWith('.md') || parts.some((part) => part === '' || part.startsWith('.'))) return null;
  const root = path.resolve(repoRoot());
  const filePath = path.resolve(root, safeSourceFile);
  if (!filePath.startsWith(root + path.sep)) return null;
  const notes = realLocation(path.join(root, 'ψ', 'memory'));
  const real = realLocation(filePath);
  const psi = realLocation(path.join(root, 'ψ'));
  if (!notes || !real || !psi || notes !== path.join(psi, 'memory')) return null;
  if (real === notes || !within(notes, real)) return null;
  return path.relative(notes, real).split(path.sep).some((part) => part.startsWith('.')) ? null : filePath;
}

/**
 * The file of a name the server made itself (`ψ/memory/learnings/<date>_<slug>.md`, `<id>.md`): the default folder is
 * the operator's own, a link included, and is written to as it is. Only a `sourceFile` the caller names is judged by
 * where it really is (learningSourcePath).
 */
export function ownLearningPath(sourceFile: string): string {
  return path.resolve(repoRoot(), sourceFile);
}

const NOT_A_PLACE = new Set(['ENOTDIR', 'ENAMETOOLONG', 'EEXIST', 'EISDIR']);

/**
 * Write a new note, never over anything: 'exists' when the name is taken (a file, a link), 'invalid' when the name is
 * not a note's or cannot be one on this file system (a part that is too long, a folder that is a file). `own` is a name
 * the server made in its default folder (ownLearningPath); any other name is the caller's and is judged as one.
 */
export function writeLearningFile(sourceFile: string, content: string, own = false): 'written' | 'exists' | 'invalid' {
  const filePath = own ? ownLearningPath(sourceFile) : learningSourcePath(sourceFile);
  if (!filePath) return 'invalid';
  if (nameTaken(filePath)) return 'exists';
  const code = (error: unknown) => (error as { code?: string }).code ?? '';
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  } catch (error) {
    if (NOT_A_PLACE.has(code(error))) return 'invalid';
    throw error;
  }
  try {
    fs.writeFileSync(filePath, signed(content), { encoding: 'utf-8', flag: 'wx' });
  } catch (error) {
    if (code(error) === 'EEXIST') return 'exists';
    if (NOT_A_PLACE.has(code(error))) return 'invalid';
    throw error;
  }
  return 'written';
}
