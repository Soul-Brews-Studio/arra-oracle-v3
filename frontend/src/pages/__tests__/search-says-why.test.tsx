// A search that failed or was refused: the reason and a way to try again. "No results found" is for a search that found nothing.
import { answers, mount } from './trouble-kit';
import { expect, test } from 'bun:test';
import { act } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from '../Search';

const WRONG = ['No results found', '0 results', 'Searching...'];

test('the reason, then the answer when it comes', async () => {
  const page = await mount(<Search />, '/search?q=made-up+tea');
  expect(page.text()).toContain('The search for "made-up tea" failed');
  expect(page.text()).toContain('made-up trouble');
  for (const wrong of WRONG) expect(page.text()).not.toContain(wrong);
  answers['/api/search'] = () => Response.json({ results: [], total: 0 });
  await page.press('Load it again');
  expect(page.text()).toContain('0 results for "made-up tea"');
  expect(page.text()).not.toContain('made-up trouble');
  await page.unmount();
});

test('while it is asked again the reason stays, and it does not stand under the name of the next search', async () => {
  const page = await mount(<Search />, '/search?q=made-up+rice');
  answers['/api/search'] = () => new Promise<Response>(() => {}); // on its way
  await page.press('Load it again');
  expect(page.text()).toContain('The search for "made-up rice" failed');
  expect(page.text()).not.toContain('Searching...');
  await page.send('made-up salt');
  expect(page.text()).toContain('Searching...');
  expect(page.text()).not.toContain('failed');
  await page.unmount();
});

function Studio() {
  const go = useNavigate();
  return <><button type="button" onClick={() => go('/search')}>Menu</button><Search /></>;
}

test('the page without a question is the start again, also for an answer that comes late', async () => {
  const good = () => Response.json({ results: [], total: 0 }), bad = () => Response.json({ error: 'made-up trouble' }, { status: 503 });
  for (const [question, seen, late] of [['bread', 'made-up trouble', null], ['oil', 'Searching...', good], ['honey', 'Searching...', bad]] as const) {
    let arrive = (_: Response) => {};
    answers['/api/search'] = late ? () => new Promise<Response>((done) => { arrive = done; }) : bad;
    const page = await mount(<Studio />, `/search?q=${question}`);
    expect(page.text()).toContain(seen);
    await page.press('Menu');
    if (late) await act(async () => { arrive(late()); });
    for (const wrong of [...WRONG, 'made-up trouble', 'failed']) expect(page.text()).not.toContain(wrong);
    expect(page.text()).toContain('Try searching for');
    await page.unmount();
  }
});
