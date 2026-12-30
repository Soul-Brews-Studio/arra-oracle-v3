// Activity could not be read: the reason and a way to try again, not "0 searches" and "No knowledge gaps!".
import { answers, mount } from './trouble-kit';
import { expect, test } from 'bun:test';
import { ActivityBody } from '../../components/activity/ActivityBody';

test('the reason, then the numbers when it answers', async () => {
  const page = await mount(<ActivityBody />, '/activity');
  expect(page.text()).toContain('Could not load "Activity"');
  expect(page.text()).toContain('/api/dashboard/summary returned 503: made-up trouble');
  expect(page.text()).toContain('30 days'); // the period can still be picked
  for (const wrong of ['No knowledge gaps', 'Searches', 'Learnings', 'AnswerError']) expect(page.text()).not.toContain(wrong);
  answers['/api/dashboard/summary'] = () => Response.json({ documents: { total: 9, by_type: {} }, concepts: { total: 0, top: [] }, activity: { searches_7d: 4242, learnings_7d: 3 }, health: { fts_status: 'ok', last_indexed: null } });
  answers['/api/dashboard/activity'] = () => Response.json({ searches: [], learnings: [], days: 7 });
  answers['/api/dashboard/growth'] = () => Response.json({ period: 'week', days: 7, data: [] });
  await page.press('Load it again');
  expect(page.text()).toContain('4242');
  expect(page.text()).not.toContain('made-up trouble');
  await page.unmount();
});
