// Where the checkouts lie: GHQ_ROOT, else what `ghq` says, else what the notes root shows. A notes root that is no checkout shows nothing, and then the whole disk is not the answer.
import { afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { ghqRootFor } from '@/server/ghq-root.ts';

let back = () => {};
afterEach(() => back());
const withGhq = (script: string | null) => {
  const bin = tempDir('ghq-bin-'); if (script !== null) { fs.writeFileSync(path.join(bin, 'ghq'), `#!/bin/sh\n${script}\n`); fs.chmodSync(path.join(bin, 'ghq'), 0o755); }
  back = setEnv({ GHQ_ROOT: undefined, PATH: script === null ? bin : `${bin}:/bin:/usr/bin` });
};

test('GHQ_ROOT comes first, then what ghq says', () => {
  withGhq('echo /made-up/checkouts'); expect(ghqRootFor('/home/ann/.arra-oracle-v2')).toBe('/made-up/checkouts');
  process.env.GHQ_ROOT = '/made-up/named'; expect(ghqRootFor('/home/ann/.arra-oracle-v2')).toBe('/made-up/named');
});

for (const [what, script] of [['no ghq on the machine', null], ['a ghq that says nothing', 'exit 1']] as const) test(`${what}: a checkout shows where the others lie, a data folder stands for itself`, () => {
  withGhq(script);
  expect(['/home/ann/src/github.com/ann/notes', '/home/ann/src/gitlab.com/ann/notes', '/home/ann/.arra-oracle-v2', '/data', '/home/first.last/data/arra'].map(ghqRootFor)).toEqual(
    ['/home/ann/src', '/home/ann/src', '/home/ann/.arra-oracle-v2', '/data', '/home/first.last/data/arra']);
});
