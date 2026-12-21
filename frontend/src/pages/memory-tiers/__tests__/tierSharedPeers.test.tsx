// A tier shared with named peers (#3170 step 3): the summary names them, the drawer offers the peer list when the
// all-peers switch is off, and the typed list becomes lower-case unique names (none = not shared).
import { expect, test } from 'bun:test';
import '../../content-types/__tests__/kit';
import { renderToStaticMarkup } from 'react-dom/server';
import { t as translate } from '@ui-oracle/shared-ui';
import type { Tier } from '../../../api/tiers';
import { parsePeers, peersText } from '../editorModel';
import { TierDrawer } from '../TierDrawer';
import { summaryLine } from '../tierSummary';

const tier = (over: Partial<Tier> = {}): Tier => ({ key: 'a', label: 'A', color: '#C084FC', order: 1, enabled: true, search: 'normal', fade: 'normal', from: [], ...over });
const t = (key: string, params?: Record<string, string | number>) => translate(key, params);
const props = { isNew: false, problem: null, busy: false, onChange() {}, onSave() {}, onDelete() {}, onClose() {} };

test('a tier shared with named peers says who, edits as a list, and parses typed names', () => {
  expect(summaryLine(tier({ shared: ['white'] }), t)).toBe('Normal · shared with white');
  expect(summaryLine(tier({ shared: [] }), t)).toBe('Normal');
  expect(parsePeers('White, neo  white')).toEqual(['white', 'neo']);
  expect(parsePeers(' , ')).toEqual([]);
  expect(peersText(['neo', 'white'])).toBe('neo, white');
  expect(peersText(true)).toBe('');
  const listed = renderToStaticMarkup(<TierDrawer {...props} tier={tier({ shared: ['neo', 'white'] })} />);
  expect(listed).toContain('Or only these oracles');
  expect(listed).toContain('value="neo, white"');
  expect(renderToStaticMarkup(<TierDrawer {...props} tier={tier({ shared: true })} />)).not.toContain('Or only these oracles');
});
