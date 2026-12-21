// /activity keeps working after Activity became the home: its own title, then the same Activity block.
import '../../components/__tests__/mode-kit';
import { createElement } from 'react';
import { expect, test } from 'bun:test';
import { draw } from '../../components/__tests__/mode-kit';
import { Activity } from '../Activity';

test('/activity draws its title and the Activity block, without the home\'s search box or totals', () => {
  const markup = draw(createElement(Activity), '/activity');
  expect(markup).toContain('Search logs and learning history');
  expect(markup).toContain('data-activity');
  expect(markup).not.toContain('data-search-box');
  expect(markup).not.toContain('data-totals');
});
