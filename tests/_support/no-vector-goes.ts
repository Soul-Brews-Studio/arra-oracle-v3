/** A preload: the store of the vectors refuses every delete, as when another program has just changed it. Everything else works. */
import fs from 'node:fs';

Bun.plugin({
  name: 'no vector goes',
  setup(build) {
    build.onLoad({ filter: /src\/vector\/adapters\/lancedb\.ts$/ }, ({ path: file }) => {
      const start = 'async deleteDocuments(ids: string[]): Promise<void> {', source = fs.readFileSync(file, 'utf8');
      if (!source.includes(start)) throw new Error('lancedb.ts deletes in another way now');
      return { loader: 'ts', contents: source.replace(start, `${start}\n    if (ids.length) throw new Error('Commit conflict');`) };
    });
  },
});
