// #3313: GET /api/learn/:id with no tenant header read another tenant's learning by id. No tenant header = the
// default tenant only.
import { expect, test } from 'bun:test';
import '@tests/_support/all-spaces-kit.ts';

const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const get = (id: string) => learnRoutes.handle(new Request(`http://local/api/learn/${id}`));

test('no tenant header: GET /api/learn/<another tenant\'s id> is 404, the default tenant\'s id is 200', async () => {
  expect((await get('cedar-0')).status).toBe(404);
  expect((await get('blue-0')).status).toBe(404);
  expect((await get('self-0')).status).toBe(200);
});
