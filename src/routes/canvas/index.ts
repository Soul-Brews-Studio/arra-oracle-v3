// The canvas routes under one named instance: Elysia mounts a named plugin once, so the server and the
// standalone canvas app (src/canvas/standalone.ts) can both .use() it without registering the routes twice.
// No route list here: the routes are routes.gen.ts.
import { Elysia } from 'elysia';
import routes from './routes.gen.ts';

export const canvasRoutes = new Elysia({ name: 'canvas-routes' }).use(routes);
