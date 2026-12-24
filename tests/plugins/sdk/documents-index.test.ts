/** host.documents.index (#3145): a ψ/learn file's documents are stored and queued once per model, on a throwaway database. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { openSdkTestDb } from './_db.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let docs: ReturnType<typeof import('@/plugins/sdk/documents.ts').createHostDocuments>;
let setModels: typeof import('@/plugins/sdk/documents-index.ts').setHostIndexModels;
const MODELS = { 'bge-m3': { collection: 'c_bge' }, qwen3: { collection: 'c_qwen' } };

const count = (sql: string, ...params: string[]) => (env.dbMod.sqlite.query(sql).get(...params) as { n: number }).n;
const write = (rel: string, text = '# Note\n\n## Finding\n\nAn index test document.') => {
  const file = path.join(env.repoRoot, 'ψ', 'learn', rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};

beforeAll(async () => {
  env = await openSdkTestDb();
  const mod = await import('@/plugins/sdk/documents.ts');
  ({ setHostIndexModels: setModels } = await import('@/plugins/sdk/documents-index.ts'));
  docs = mod.createHostDocuments({ search: false, get: false, list: false, learn: false, supersede: false, index: true });
  setModels(() => MODELS);
});
afterAll(() => { setModels(null); env.close(); });

describe('host.documents.index', () => {
  test('only what is asked for is on host.documents', async () => {
    const { createHostDocuments } = await import('@/plugins/sdk/documents.ts');
    expect(Object.keys(docs)).toEqual(['index']);
    expect(createHostDocuments({ search: true, get: false, list: false, learn: false, supersede: false, index: false }).index).toBeUndefined();
  });

  test('stores the document and its full-text row, and queues one job per model', async () => {
    const file = write('github.com/o/r/one.md');
    const result = await docs.index!(file);
    expect(result.errors).toEqual([]);
    expect(result.ids).toHaveLength(1);
    expect(result.jobs).toBe(2);
    expect(count('SELECT COUNT(*) AS n FROM oracle_documents WHERE id = ?', result.ids[0])).toBe(1);
    expect(count('SELECT COUNT(*) AS n FROM oracle_fts WHERE id = ?', result.ids[0])).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM indexing_jobs WHERE doc_id = ? AND status = 'pending'", result.ids[0])).toBe(2);
  });

  test('a document with a pending job is stored again but not queued again; a done job no longer blocks', async () => {
    const file = write('github.com/o/r/two.md');
    const first = await docs.index!(file);
    const again = await docs.index!(file);
    expect(again.ids).toEqual(first.ids);
    expect(again.jobs).toBe(0);
    env.dbMod.sqlite.query("UPDATE indexing_jobs SET status = 'done' WHERE doc_id = ?").run(first.ids[0]);
    expect((await docs.index!(file)).jobs).toBe(2);
  });

  test('a model registry that throws reports it, keeps the stored documents and queues nothing', async () => {
    setModels(() => { throw new Error('no registry'); });
    try {
      const result = await docs.index!(write('three.md'));
      expect(result.ids).toHaveLength(1);
      expect(result.jobs).toBe(0);
      expect(result.errors).toEqual(['failed to resolve vector models: no registry']);
      expect(count('SELECT COUNT(*) AS n FROM oracle_documents WHERE id = ?', result.ids[0])).toBe(1);
    } finally { setModels(() => MODELS); }
  });

  test('a queue failure is reported per document and the documents are still stored', async () => {
    const file = write('four.md');
    env.dbMod.sqlite.exec('ALTER TABLE indexing_jobs RENAME TO indexing_jobs_away');
    try {
      const result = await docs.index!(file);
      expect(result.jobs).toBe(0);
      expect(result.errors[0]).toContain(`failed to enqueue vector jobs for ${result.ids[0]}`);
      expect(count('SELECT COUNT(*) AS n FROM oracle_documents WHERE id = ?', result.ids[0])).toBe(1);
    } finally { env.dbMod.sqlite.exec('ALTER TABLE indexing_jobs_away RENAME TO indexing_jobs'); }
  });

  test('an empty file stores nothing; the other repoRoot is honoured', async () => {
    expect(await docs.index!(write('empty.md', '   '))).toEqual({ ids: [], jobs: 0, errors: [] });
    const other = tempDir('other-', env.root);
    const file = path.join(other, 'ψ', 'learn', 'x.md');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '# X\n\n## Finding\n\nFrom another root.');
    expect((await docs.index!(file, { repoRoot: other })).ids).toHaveLength(1);
  });

  test('refuses what is not a ψ/learn markdown file, and ψ/learn/security-corpus', async () => {
    const notes = path.join(env.repoRoot, 'notes.md');
    fs.writeFileSync(notes, '# Outside');
    await expect(docs.index!(notes)).rejects.toThrow('not a ψ/learn markdown file');
    await expect(docs.index!(write('plain.txt', 'text'))).rejects.toThrow('not a ψ/learn markdown file');
    await expect(docs.index!(write('security-corpus/s.md'))).rejects.toThrow('not a ψ/learn markdown file');
    await expect(docs.index!(path.join(env.repoRoot, 'ψ', 'learn', '..', '..', 'notes.md'))).rejects.toThrow('not a ψ/learn markdown file');
  });
});
