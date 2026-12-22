import path from 'path';
import { REPO_ROOT } from '@/config.ts';
import { realLocation, within } from '@/util/dir-inside.ts';

const repoRoot = () => process.env.ORACLE_REPO_ROOT || REPO_ROOT;

export const INVALID_LEARNING_ID = 'Invalid learning id';
export const INVALID_LEARNING_SOURCE_FILE = 'Invalid learning sourceFile';

export function safeLearningId(id: string): boolean {
  return /^[A-Za-z0-9._:-]{1,160}$/.test(id);
}

const CONTROL = /[\u0000-\u001f\u007f]/;

/** A `sourceFile` as it is stored: relative, slashes one way, dots resolved. null when it is not a relative path. */
export function safeLearningSourceFile(sourceFile: string): string | null {
  const trimmed = sourceFile.trim();
  if (!trimmed || CONTROL.test(trimmed)) return null;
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
