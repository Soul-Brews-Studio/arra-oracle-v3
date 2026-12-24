// While copies of a private note lay in default, its searches and reads put their ids on record, and an id holds words of the
// note. The move, and an index run that takes the copies out, take these ids out of the records of other spaces too.
import { beforeEach, expect, test } from 'bun:test';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, fileOf, longText, move, oldNote, read, seed } from '@tests/_support/move-notes-kit.ts';

const ID = 'learning_2026-12-08_fernrecordx', OPEN = 'learning_2026-12-08_open', LIKE = `${ID}_7`;
const log = (space: string, ids: string[]) => dbMod.db.insert(dbMod.searchLog).values({ query: 'gate', tenantId: space, createdAt: 1, resultsCount: ids.length, results: JSON.stringify(ids.map((id) => ({ id, type: 'learning' }))) } as never).run();
const access = (space: string, id: string) => dbMod.sqlite.query('INSERT INTO document_access (document_id, tenant_id, access_type, created_at) VALUES (?, ?, ?, 1)').run(id, space, 'read');
const logged = (space: string) => (dbMod.sqlite.query('SELECT results AS r FROM search_log WHERE tenant_id = ? ORDER BY id').all(space) as { r: string | null }[]).map(({ r }) => (r ? (JSON.parse(r) as { id: string }[]).map(({ id }) => id) : null));
const accessed = (space: string) => (dbMod.sqlite.query('SELECT document_id AS d FROM document_access WHERE tenant_id = ? ORDER BY id').all(space) as { d: string }[]).map(({ d }) => d);

beforeEach(() => { clear(); dbMod.sqlite.exec('DELETE FROM search_log; DELETE FROM document_access'); });

for (const [size, text] of Object.entries({ short: '# Fern\n\nfernrecordx words', long: longText('fernrecordx') })) for (const how of ['the move', 'an index run']) {
  test(`${how} takes the ids of a ${size} note out of the records of others only`, async () => {
    oldNote(ID, text);
    for (const n of [0, 1]) seed({ id: `${ID}_${n}`, sourceFile: fileOf(ID), createdBy: 'oracle_learn', content: read(fileOf(ID)) });
    seed({ id: OPEN, sourceFile: fileOf(OPEN), createdBy: 'oracle_learn', content: 'open words', file: true });
    seed({ id: LIKE, sourceFile: 'ψ/memory/learnings/like.md', createdBy: 'oracle_learn', content: 'default wrote this', file: true }); // its own, whatever its id looks like
    log('default', [`${ID}_0`, OPEN, `${ID}_1__chunk_2`, LIKE]); log('default', [ID]); log('relic', [ID, `${ID}_5`]);
    for (const id of [`${ID}_1`, OPEN]) access('default', id);
    access('relic', ID);
    if (how === 'the move') move(); else await reindex();
    expect(logged('default')).toEqual([[OPEN, LIKE], null]);
    expect(accessed('default')).toEqual([OPEN]);
    expect([logged('relic'), accessed('relic')]).toEqual([[[ID, `${ID}_5`]], [ID]]);
    expect(dbMod.sqlite.query('SELECT count(*) AS n FROM search_log').get()).toEqual({ n: 3 }); // that somebody searched stays on record
  });
}
