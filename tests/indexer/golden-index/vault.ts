/**
 * A small fixture vault and a runner that indexes it into a temp database, for the golden tests
 * (rows.test.ts, fts.test.ts, smart-delete.test.ts). Nothing here touches the live data directory:
 * ORACLE_DATA_DIR and ORACLE_DB_PATH point into a temp dir before any database module loads.
 *
 * The golden files record what the indexer wrote BEFORE the file splits of src/indexer/{parser,index,storage}.ts.
 * Timestamps (created_at, updated_at, indexed_at) are never compared: parsers stamp Date.now().
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const THAI = 'การทำดัชนีความจำของโอราเคิลต้องไม่เปลี่ยนผลลัพธ์เมื่อแยกไฟล์ออกจากกัน ค้นหาด้วยคำไทยยังต้องเจอเหมือนเดิม';
const PARA = 'The indexer reads markdown, splits it into chunks and keeps RAG notes searchable through FTS. ';
const LONG = Array.from({ length: 14 }, (_, i) => `Paragraph ${i}: ${PARA.repeat(3)}`).join('\n\n');

export const GONE = 'ψ/memory/learnings/2026-12-02_gone.md';

export const FIXTURE: Record<string, string> = {
  'ψ/memory/resonance/oracle.md': '---\ntags: [nothing-deleted, patterns]\n---\n### Nothing is Deleted\nAppend only, timestamps are truth.\n- Never rewrite history\n- Supersede instead of delete\n### Patterns Over Intentions\nObserve what happens in the fleet.\n',
  'ψ/memory/learnings/2026-12-01_alpha.md': '---\ntitle: Alpha lesson\ntags: [testing, golden]\nproject: github.com/acme/golden-vault\n---\n## First part\nGolden files pin what the indexer writes today.\n## Second part\nThe RAG pipeline reads a vault and stores chunks.\n',
  'ψ/memory/learnings/2026-12-03_framed.md': '---\narra_id: learning_framed\narra_type: learning\narra_concepts: [frame, identity]\n---\nA learning that carries its own id and has no section headers at all.\n',
  [GONE]: '# Gone soon\n\nThis learning is deleted from disk before the second run.\n',
  'ψ/memory/learnings/thai.md': `---\ntitle: บันทึกภาษาไทย\n---\n## ภาษาไทย\n${THAI}\n## English\nMixed Thai and English text in one file.\n`,
  'ψ/memory/learnings/long.md': `# A long file\n\n${LONG}\n`,
  'ψ/memory/retrospectives/2026-12/01/10.00_session.md': '---\ntags: [retro]\n---\n## What happened\nWe split three files and proved the rows stayed identical, row by row.\n## Short\nToo short.\n## Lessons\nA golden test recorded before the change is the only honest proof of a move.\n',
  'ψ/memory/distillations/l1-summary.md': '---\ntitle: Level one\n---\n## Core\nThe distilled core of the vault in two sentences. Nothing more.\n## Edge\nEdges matter less than the core.\n',
  'ψ/learn/acme/widget/2026-12-01/notes.md': '# Widget notes\n\nA studied repository with a handful of notes about the widget.\n',
  'ψ/inbox/2026-12-01_report.md': '---\nfrom: someone\nto: oracle\n---\n\n# Report\n\nA message from the fleet that counts as knowledge.\n',
  'ψ/outbox/2026-12-01_copy.md': '---\nfrom: someone\nto: oracle\n---\n\n# Report\n\nA message from the fleet that counts as knowledge.\n',
  'ψ/learn/security-corpus/web/hacktricks/xss.md': '# XSS\n## Reflected\nReflected cross-site scripting echoes unsanitised input back into the page response.\n## Stored\nStored cross-site scripting persists the payload on the server and serves it to every visitor.\n',
  'ψ/learn/security-corpus/web/hacktricks/notes.txt': 'A plain text note in the security corpus, indexed as one document.\n',
  'ψ/outbox/2026-12-01_reply.md': '# Reply\n\nAn outgoing note, picked up by the catch-all collector.\n',
};

export interface Snapshot {
  rows: Array<{ id: string; type: string; source_file: string; project: string | null; concepts: string; tier: string | null }>;
  fts: Array<{ id: string; content: string; concepts: string }>;
}

/** Index the fixture; with `afterDelete` also delete GONE and index again. Returns the snapshot after the last run. */
export async function indexFixture(afterDelete: boolean): Promise<Snapshot> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-golden-'));
  const root = path.join(tmp, 'github.com', 'acme', 'golden-vault');
  const dbPath = path.join(tmp, 'data', 'oracle.db');
  const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH, repo: process.env.ORACLE_REPO_ROOT, corpus: process.env.ORACLE_INDEX_SECURITY_CORPUS };
  process.env.ORACLE_DATA_DIR = path.join(tmp, 'data');
  process.env.ORACLE_DB_PATH = dbPath;
  delete process.env.ORACLE_REPO_ROOT;
  process.env.ORACLE_INDEX_SECURITY_CORPUS = '1'; // the opt-in corpus is part of the golden
  try {
    for (const [rel, body] of Object.entries(FIXTURE)) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), body);
    }
    const { createDatabase, resetDefaultDatabaseForTests } = await import('@/db/index.ts');
    resetDefaultDatabaseForTests(dbPath);
    const { OracleIndexer } = await import('@/indexer/index.ts');
    const { createIndexerConfig } = await import('@/indexer/runner.ts');
    const run = async () => {
      const indexer = new OracleIndexer(createIndexerConfig(root));
      try { await indexer.index(); } finally { await indexer.close(); }
    };
    await run();
    if (afterDelete) {
      fs.unlinkSync(path.join(root, GONE));
      await run();
    }
    const { sqlite } = createDatabase(dbPath);
    try {
      return {
        rows: sqlite.prepare('SELECT id, type, source_file, project, concepts, tier FROM oracle_documents ORDER BY id').all() as Snapshot['rows'],
        fts: sqlite.prepare('SELECT id, content, concepts FROM oracle_fts ORDER BY id, content').all() as Snapshot['fts'],
      };
    } finally {
      sqlite.close();
      resetDefaultDatabaseForTests(':memory:');
    }
  } finally {
    for (const [k, v] of [['ORACLE_DATA_DIR', saved.dir], ['ORACLE_DB_PATH', saved.db], ['ORACLE_REPO_ROOT', saved.repo], ['ORACLE_INDEX_SECURITY_CORPUS', saved.corpus]] as const) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
