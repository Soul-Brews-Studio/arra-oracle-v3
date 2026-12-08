import { readFileSync } from 'fs';
import { pluginNameParams, resolveWasmPath, sanitizePluginName } from './model.ts';
import { route } from '../route.ts';
import { movedFor } from '@/catalog/moved.ts';

export default route('GET /api/plugins/:name', (app, path) => app.get(path,
  ({ params, set }) => {
    const name = sanitizePluginName(params.name);
    if (!name) {
      set.status = 400;
      return { error: 'invalid plugin name' };
    }
    const wasmPath = resolveWasmPath(name);
    if (!wasmPath) {
      set.status = 404;
      // A plugin whose feature left core (src/catalog/moved.ts) lives under /api/plugins/<name>: say where it went.
      const moved = movedFor(`/api/plugins/${name}`);
      if (moved) return moved;
      return { error: 'plugin not found', name };
    }
    const bytes = readFileSync(wasmPath);
    return new Response(bytes, {
      headers: { 'content-type': 'application/wasm' },
    });
  },
  {
    params: pluginNameParams,
    detail: {
      tags: ['plugins'],
      menu: { group: 'hidden' },
      summary: 'Fetch plugin wasm bytes',
    },
  },
));
