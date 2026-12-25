/** A preload for tests of `remember`: the disk gets full while the words are written. The beginning of them is in the file, and then there is no room. */
import fs from 'node:fs';

const write = fs.writeFileSync;
fs.writeFileSync = ((to: fs.PathOrFileDescriptor, text: string, ...how: []) => {
  if (typeof to !== 'number') return write(to, text, ...how); // told words go through an open file, everything else by its name
  write(to, text.slice(0, 5));
  throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
}) as typeof write;
