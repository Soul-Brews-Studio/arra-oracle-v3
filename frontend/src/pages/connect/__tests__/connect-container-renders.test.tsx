// The container itself mounts inside a router with a fake client, and draws the loading page (effects do not run in a static render).
import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { draw } from '../../../components/__tests__/mode-kit';
import type { ConnectClient } from '../../../api/connect';
import { Connect } from '../Connect';

const never = () => new Promise<never>(() => {});
const client: ConnectClient = { me: never, members: never, mint: never, revoke: never, setScope: never, createInvite: never };

test('Connect draws the loading page with a client of its own', () => {
  expect(draw(createElement(Connect, { client }), '/connect')).toContain('Loading');
});
