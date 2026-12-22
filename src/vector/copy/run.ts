/**
 * `vectors copy-to-lance` (#3458): every collection of a sqlite-vec file into LanceDB collections, without embedding again.
 * A dry run writes nothing. An apply run can be stopped and started again, and ends by comparing id sets and counts.
 */
import fs from 'node:fs';
import { privateRule, type LeftOut, type PrivateRule } from './private-rows.ts';
import { openSource, sourceCollections, sourceIds, sourceRows, type SourceCollection } from './source.ts';
import { connectTarget, copiedTable, finishTable, makeTable, targetIds, writeRows, type TargetSpec } from './target.ts';
import { modelOf } from './models.ts';

export interface CopyOptions {
  from: string; db: string; to: string; privateSpaces: string[]; apply: boolean;
  collection?: string; models?: Record<string, string>; batch?: number;
  log?: (line: string) => void;
}
export interface CollectionReport {
  collection: string; model: string; dimensions: number; source: number; incomplete: number;
  leftOut: Record<LeftOut, number>; expected: number; added: number; replaced: number; removed: number; error?: string;
}

export async function runCopy(options: CopyOptions): Promise<{ ok: boolean; collections: CollectionReport[] }> {
  const log = options.log ?? (() => {});
  if (!fs.existsSync(options.from)) throw new Error('the source file does not exist');
  const source = openSource(options.from);
  try {
    const rule = privateRule(options.db, options.privateSpaces);
    const found = sourceCollections(source).filter(({ name }) => !options.collection || name === options.collection);
    if (found.length === 0) throw new Error('the source holds no such collection');
    // Every model is known before anything is written.
    const planned = found.map((collection) => ({ collection, model: modelOf(options.from, collection, options.models) }));
    if (options.apply) fs.mkdirSync(options.to, { recursive: true, mode: 0o700 });
    const collections: CollectionReport[] = [];
    for (const { collection, model } of planned) {
      const report = await copyOne(source, rule, collection, { dir: options.to, collection: collection.name, model, dimensions: collection.dimensions }, options);
      collections.push(report);
      log(`${report.collection} (${report.model}, ${report.dimensions} dims): ${report.source} row(s), ${report.expected} to copy; left out: ${report.leftOut.private} private, `
        + `${report.leftOut.unreadable} unreadable metadata, ${report.incomplete} incomplete; ${options.apply ? '' : 'would be '}added ${report.added}, replaced ${report.replaced}, removed ${report.removed}`);
      if (report.error) log(`ERROR ${report.collection}: ${report.error}`);
    }
    if (!options.apply) log('Dry run: nothing was written. Re-run with --apply to copy.');
    return { ok: collections.every((report) => !report.error), collections };
  } finally { source.close(); }
}

async function copyOne(source: ReturnType<typeof openSource>, rule: PrivateRule, collection: SourceCollection, spec: TargetSpec, options: CopyOptions): Promise<CollectionReport> {
  const { ids, incomplete } = sourceIds(source, collection);
  const report: CollectionReport = { collection: spec.collection, model: spec.model, dimensions: spec.dimensions, source: ids.length, incomplete, leftOut: { private: 0, unreadable: 0 }, expected: 0, added: 0, replaced: 0, removed: 0 };
  const db = options.apply || fs.existsSync(spec.dir) ? await connectTarget(spec.dir) : null;
  try {
    let table = db ? await copiedTable(db, spec) : null;
    if (options.apply && !table) table = await makeTable(db!, spec);
    const before = new Set(table ? await targetIds(table) : []);
    const wanted = new Set<string>();
    const size = options.batch ?? 2000;
    for (let i = 0; i < ids.length; i += size) {
      const rows = sourceRows(source, collection, ids.slice(i, i + size)).filter((row) => {
        const why = rule.leftOut(row.id, row.metadata);
        if (why) report.leftOut[why]++; else wanted.add(row.id);
        return !why;
      });
      if (!options.apply) report.added += rows.filter((row) => !before.has(row.id)).length;
      else if (rows.length) {
        const written = await writeRows(table!, spec, rows);
        report.added += written.added;
        report.replaced += written.replaced;
      }
    }
    report.expected = wanted.size;
    const gone = [...before].filter((id) => !wanted.has(id));
    report.removed = gone.length;
    if (!options.apply) return report;
    await finishTable(table!, spec, gone, report.replaced > 0 || report.added > 0);
    report.error = await difference(source, rule, collection, table!, wanted);
    return report;
  } finally { db?.close(); }
}

/** The end check: the target holds exactly the ids meant, once each, and the source still says the same ids are meant. */
async function difference(source: ReturnType<typeof openSource>, rule: PrivateRule, collection: SourceCollection, table: Awaited<ReturnType<typeof makeTable>>, wanted: Set<string>): Promise<string | undefined> {
  await table.checkoutLatest();
  const held = await targetIds(table), unique = new Set(held);
  if (held.length !== wanted.size || unique.size !== held.length || held.some((id) => !wanted.has(id))) return `the target holds ${held.length} row(s), ${wanted.size} were to be copied`;
  const now = sourceIds(source, collection).ids;
  const fresh = now.filter((id) => !wanted.has(id));
  const newer = sourceRows(source, collection, fresh).filter((row) => !rule.leftOut(row.id, row.metadata)).length;
  const still = new Set(now);
  const vanished = [...wanted].filter((id) => !still.has(id)).length;
  return newer || vanished ? `the source changed while copying (${newer} new, ${vanished} gone); run again` : undefined;
}
