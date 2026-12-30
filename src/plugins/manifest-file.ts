/** Reads a plugin.json, one way for every reader: Bun's own JSON reader skips a byte order mark and JSON.parse does not, so a file that loaded was off for good. */
import { readFileSync } from 'node:fs';

export const readManifestJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
