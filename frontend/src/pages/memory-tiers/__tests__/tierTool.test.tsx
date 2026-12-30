// A tier's own tool in Studio (#3432): the drawer edits verb, description and said_by; the row shows oracle_<verb>.
import { expect, test } from 'bun:test';
import '../../content-types/__tests__/kit';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Tier } from '../../../api/tiers';
import { badTool, editTool } from '../editorModel';
import { TierDrawer } from '../TierDrawer';
import { TierSimpleRow } from '../TierSimpleRow';

const tool = { verb: 'remember', description: 'Keep it.' };
const tier: Tier = { key: 'memory', label: 'Memory', color: '#C084FC', order: 1, enabled: true, search: 'normal', fade: 'never', from: [], tool };

test('the drawer has the fields and the row names the tool', () => {
  const drawer = renderToStaticMarkup(<TierDrawer tier={tier} isNew={false} problem={null} error="name taken" busy={false} onChange={() => {}} onSave={() => {}} onDelete={() => {}} onClose={() => {}} />);
  for (const part of ['value="remember"', 'Keep it.', 'Who said it', 'name taken']) expect(drawer).toContain(part);
  const noop = () => {};
  const row = renderToStaticMarkup(<TierSimpleRow tier={tier} onEdit={noop} onEnabled={noop} onNudge={noop} drag={{ start: noop, over: noop, drop: noop, end: noop, target: false }} />);
  expect(row).toContain('oracle_remember');
});

test('emptying both fields takes the tool away; only a changed, incomplete tool blocks Save', () => {
  expect(editTool({ verb: 'ab', description: '' }, { verb: '' })).toBeUndefined();
  expect(editTool(undefined, { verb: 'ab' })).toEqual({ verb: 'ab', description: '' });
  expect(editTool(tool, { said_by: 'optional' })).toEqual({ ...tool, said_by: 'optional' });
  expect(badTool({ verb: 'ab', description: '' }, undefined)).toBe(true);
  expect(badTool({ verb: 'A', description: 'x' }, tool)).toBe(true);
  expect(badTool({ verb: 'A', description: 'x' }, { verb: 'A', description: 'x' })).toBe(false);
  expect(badTool(undefined, tool)).toBe(false);
});
