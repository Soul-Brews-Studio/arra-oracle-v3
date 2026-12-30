/** A preload for tests of `arra again`: there are 8 MB free on every disk. */
import fs from 'node:fs';

const ask = fs.statfsSync;
fs.statfsSync = ((place: string) => ({ ...ask(place), bavail: 2048, bsize: 4096 })) as typeof ask;
