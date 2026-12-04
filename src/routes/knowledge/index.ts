/**
 * The knowledge extension's routes: learn/ (/api/learn...) and this folder's handoff + inbox, in that order.
 * No route list here: each folder's routes are its routes.gen.ts.
 *
 * Malformed JSON parse failures on /api/learn preserve the audited
 * 500 contract from the shared error middleware.
 */

import { Elysia } from 'elysia';
import learnRoutes from '../learn/routes.gen.ts';
import routes from './routes.gen.ts';

export const knowledgeRoutes = new Elysia()
  .use(learnRoutes)
  .use(routes);
