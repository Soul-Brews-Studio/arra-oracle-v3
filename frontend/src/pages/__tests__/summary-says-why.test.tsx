// Summary without its counts: the server's reason, and no 0 and no "Healthy" that nobody read.
import { answers, draw, mount } from './trouble-kit';
import { expect, test } from 'bun:test';
import { TotalsStrip } from '../../components/overview/TotalsStrip';
import { Overview } from '../Overview';

test('counts that could not be read', async () => {
  const page = await mount(<Overview />, '/summary');
  expect(page.text()).toContain('/api/stats returned 503: made-up trouble');
  expect(page.text()).toContain('–Documents');
  for (const wrong of ['Healthy', '0Documents', 'bun run server']) expect(page.text()).not.toContain(wrong);
  await page.unmount();
  answers['/api/stats'] = () => Response.json({ total: 12, by_type: { learning: 5 } });
  const again = await mount(<Overview />, '/summary');
  for (const right of ['12Documents', '5Learnings', '0Retros', 'Healthy']) expect(again.text()).toContain(right);
  await again.unmount();
});

test('the home draws the same four cards while it waits', () => {
  expect(draw(<TotalsStrip stats={null} />).match(/>–</g)).toHaveLength(4);
});
