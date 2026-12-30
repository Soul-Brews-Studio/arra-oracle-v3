/** The default space asks for a token too. The server's health is open to all then, so a good answer there does not say that the space is open. */
import { expect, test } from 'bun:test';
import { ask, refuse, server, spaceRefusal } from './refusal-env';

test('health answers, everything else is refused: refused from the start, and health does not end it', async () => {
  await ask('/api/v1/health');
  server.answer = refuse('tenant token required');
  await ask('/api/v1/auth/status');
  const refused = { space: '', reason: 'no-token', words: 'tenant token required', late: false } as const;
  expect(spaceRefusal()).toEqual(refused);
  server.answer = () => Response.json({ success: true });
  await ask('/api/v1/health');
  expect(spaceRefusal()).toEqual(refused);
});
