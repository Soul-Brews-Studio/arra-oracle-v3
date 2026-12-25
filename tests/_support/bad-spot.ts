/** A preload for tests of `arra again`: the disk has a bad spot. The file that BAD_SPOT names is read once more, and never again. */
import fs from 'node:fs';

const read = fs.readFileSync;
let times = 0;
fs.readFileSync = ((file: string, ...how: []) => {
  if (path(file) !== process.env.BAD_SPOT || times++ === 0) return read(file, ...how);
  throw Object.assign(new Error(`EIO: i/o error, read '${file}'`), { code: 'EIO' });
}) as typeof read;
const path = (file: unknown) => String(file).split('/').at(-1);
