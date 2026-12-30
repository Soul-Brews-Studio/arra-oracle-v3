/** What the disk under the temp folder does with names: macOS takes `Elm.md` and `elm.md` for one file, Linux for two. */
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from './temp-dir.ts';

const dir = tempDir('arra-disk-');
fs.writeFileSync(path.join(dir, 'a'), '');
export const oneFileForTwoSpellings = fs.existsSync(path.join(dir, 'A'));
