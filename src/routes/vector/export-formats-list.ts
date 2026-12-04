/** GET /api/vector/export/formats: the registered vector export formats. */
import { availableExportFormats } from '../../vector/export-formats.ts';
import { route } from '../route.ts';

export default route('GET /api/vector/export/formats', (app, path) => {
  return app.get(path, () => ({ formats: availableExportFormats() }), {
    detail: {
      tags: ['vector'],
      summary: 'List available vector export formats',
    },
  });
});
