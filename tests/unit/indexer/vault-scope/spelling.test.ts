// #3388: names are compared as a disk that ignores case and Unicode form sees them: ψ, host, owner, repo and tenants/<id>.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { getAllMarkdownFiles } from '@/indexer/walk-markdown.ts';
import { vaultScope } from '@/indexer/vault-scope.ts';
import { linkRoot, restoreLinkEnv } from './kit.ts';

beforeEach(() => { process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT = '1'; });
afterEach(restoreLinkEnv);

const NFC = 'caf\u00e9', NFD = 'cafe\u0301';
const NOTE = 'memory/learnings/note.md';

/** Does this disk open a file by another spelling of its directory? */
const probe = linkRoot('scope-disk-');
probe.put('Case/x.md');
probe.put(`${NFD}/x.md`);
const ignoresCase = fs.existsSync(probe.at('case/x.md'));
const ignoresForm = fs.existsSync(probe.at(`${NFC}/x.md`));

/** [what differs, the private id as configured, the vault as stored on disk, the vault as asked for] */
const CASES: Array<[string, string, string, string]> = [
  ['ψ in capital', 'relic', 'github.com/relic/r/Ψ', 'github.com/relic/r/ψ'],
  ['host in capitals', 'relic', 'GitHub.com/relic/r/ψ', 'github.com/relic/r/ψ'],
  ['owner in capitals', 'relic', 'github.com/Relic/r/ψ', 'github.com/relic/r/ψ'],
  ['repo in capitals', 'relic', 'github.com/acme/Relic/ψ', 'github.com/acme/relic/ψ'],
  ['tenants in capitals', 'relic', 'github.com/acme/a/ψ/Tenants/Relic', 'github.com/acme/a/ψ/tenants/relic'],
  ['owner in NFD', NFC, `github.com/${NFD}/r/ψ`, `github.com/${NFC}/r/ψ`],
  ['owner in NFC', NFD, `github.com/${NFC}/r/ψ`, `github.com/${NFD}/r/ψ`],
  ['repo in NFD', NFC, `github.com/acme/${NFD}/ψ`, `github.com/acme/${NFC}/ψ`],
  ['repo in NFC', NFD, `github.com/acme/${NFC}/ψ`, `github.com/acme/${NFD}/ψ`],
  ['tenant id in NFD', NFC, `github.com/acme/a/ψ/tenants/${NFD}`, `github.com/acme/a/ψ/tenants/${NFC}`],
  ['tenant id in NFC', NFD, `github.com/acme/a/ψ/tenants/${NFC}`, `github.com/acme/a/ψ/tenants/${NFD}`],
];

for (const [what, id, stored, asked] of CASES) {
  test(`${what}, as stored: a private place is recognised by name and through a link`, () => {
    process.env.ORACLE_PRIVATE_SPACES = id;
    const k = linkRoot('scope-spelling-');
    k.put(`${stored}/${NOTE}`);
    k.link('shared/ψ/inbox', stored);
    expect(getAllMarkdownFiles(k.at(stored))).toEqual([]);
    expect(getAllMarkdownFiles(k.at('shared/ψ/inbox'))).toEqual([]);
    process.env.ORACLE_PRIVATE_SPACES = 'somebody-else';
    expect(getAllMarkdownFiles(k.at('shared/ψ/inbox'))).toHaveLength(/^tenant/.test(what) ? 0 : 1); // a space's own folder is for its own run, on the list or not
  });

  test.skipIf(!(what.includes('NF') ? ignoresForm : ignoresCase))(`${what}, asked for in the other spelling`, () => {
    process.env.ORACLE_PRIVATE_SPACES = id;
    const k = linkRoot('scope-spelling-ask-');
    k.put(`${stored}/${NOTE}`);
    k.link('shared/ψ/inbox', asked);
    expect(getAllMarkdownFiles(k.at(asked))).toEqual([]);
    expect(getAllMarkdownFiles(k.at('shared/ψ/inbox'))).toEqual([]);
  });
}

test('a project is in its own place whatever the spelling there', () => {
  delete process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT;
  delete process.env.ORACLE_PRIVATE_SPACES;
  for (const [name, place] of [[NFC, NFD], [NFD, NFC], ['repo', 'Repo']]) {
    const k = linkRoot('scope-spelling-place-');
    k.put(`code/github.com/Acme/${place}/ψ/${NOTE}`);
    k.link(`root/github.com/acme/${name}/ψ`, `code/github.com/Acme/${place}/ψ`);
    expect(vaultScope(k.at('root')).reads(k.at(path.join('root/github.com/acme', name!, 'ψ', NOTE)))).toBe(true);
  }
});
