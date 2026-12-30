/** A preload for tests: every disk is one that does not write down when a file was moved, as a stick (exFAT). It knows the time of the last words only. */
import fs from 'node:fs';

const stat = fs.statSync;
fs.statSync = ((place: fs.PathLike, how: { throwIfNoEntry: false }) => {
  const it = stat(place, how);
  if (it) it.ctimeMs = it.mtimeMs;
  return it;
}) as typeof stat;
