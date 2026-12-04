import { sqlite } from '../../db/index.ts';
import { FTS_BY_ID } from '../../search/fts-lookup.ts';
import { docParams } from './model.ts';
import { tenantFilter } from './doc-model.ts';
import { route } from '../route.ts';

export default route('GET /api/doc/:id', (app, path) => app.get(
  path,
  ({ params, set }) => {
    try {
      const filter = tenantFilter('d');
      const row = sqlite
        .prepare(
          `
      SELECT d.id, d.type, d.source_file, d.concepts, d.project, f.content
      FROM oracle_documents d
      JOIN ${FTS_BY_ID} f ON d.id = f.id
      WHERE d.id = ? ${filter.clause}
    `,
        )
        .get(params.id, ...filter.params) as any;

      if (!row) {
        set.status = 404;
        return { error: 'Document not found' };
      }

      return {
        id: row.id,
        type: row.type,
        content: row.content,
        source_file: row.source_file,
        concepts: JSON.parse(row.concepts || '[]'),
        project: row.project,
      };
    } catch (e: any) {
      set.status = 500;
      return { error: e.message };
    }
  },
  {
    params: docParams,
    detail: {
      tags: ['files'],
      menu: { group: 'hidden' },
      summary: 'Get one oracle document by id',
    },
  },
));
