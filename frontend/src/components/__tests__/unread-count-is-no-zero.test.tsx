// The picker counts each organisation's notes with that one's stats. A count nobody could read is not "0 notes".
import { answers, mount } from '../../pages/__tests__/trouble-kit';
import { expect, test } from 'bun:test';
import { useSpaces } from '@ui-oracle/shared-ui';

const Counts = () => <p>{useSpaces().oracles.map((o) => `${o.label}:${o.docs}`).join()}</p>;

test('refused stats give no number, an empty organisation gives 0', async () => {
  answers['/api/tenants'] = () => Response.json({ tenants: [{ id: 'cedar', name: 'cedar' }] });
  const refused = await mount(<Counts />);
  expect(refused.text()).toBe('cedar:NaN');
  await refused.unmount();
  answers['/api/stats'] = () => Response.json({ total: 0 });
  const empty = await mount(<Counts />);
  expect(empty.text()).toBe('cedar:0');
  await empty.unmount();
});
