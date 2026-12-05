/** GET /api/arra/ontology: the Ossie ontology document, or its schema graph — #3110 graph view. */
import { t } from 'elysia';
import { arraOntology, ontologyGraph } from '../../arra/ontology.ts';
import { route } from '../route.ts';

export default route('GET /api/arra/ontology', (app, path) => app.get(path, ({ query }) => {
  if (query.format === 'graph') return { ok: true, ...ontologyGraph() };
  // A raw Response skips the server's {success, data} envelope: the body must be the Ossie document itself.
  return new Response(`${JSON.stringify(arraOntology(), null, 2)}\n`, { headers: { 'content-type': 'application/json; charset=utf-8' } });
}, {
  query: t.Object({ format: t.Optional(t.Union([t.Literal('ossie'), t.Literal('graph')])) }),
  detail: { tags: ['arra'], summary: 'arra memory ontology: an Apache Ossie ontology document (format=ossie, default) or its schema graph (format=graph)' },
}));
