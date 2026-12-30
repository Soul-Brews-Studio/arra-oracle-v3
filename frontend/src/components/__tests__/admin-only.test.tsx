/** #3388: AdminOnly shows its children to an admin and a note to anyone else (the Settings write cards are inside it). */
import { expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { AdminOnly } from '../AdminOnly';

test('an admin sees the children', () => {
  const markup = draw(<AdminOnly admin note="admins only"><button>Set Password</button></AdminOnly>);
  expect(markup).toContain('Set Password');
  expect(markup).not.toContain('admins only');
});

test('anyone else sees the note and no children', () => {
  const markup = draw(<AdminOnly admin={false} note="admins only"><button>Set Password</button></AdminOnly>);
  expect(markup).toContain('admins only');
  expect(markup).not.toContain('Set Password');
});
