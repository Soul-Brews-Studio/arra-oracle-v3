/** Oracle mode lands on Search, not on the Overview (an Advanced page that would show the "switch to Advanced" note first). */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

test('the index route sends Oracle mode to Search and keeps the Overview for Advanced', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  expect(app).toContain('<Route index element={<RequireAuth><Home /></RequireAuth>} />');
  expect(app).toMatch(/mode === 'oracle' \? <Navigate to="search" replace \/> : <Overview \/>/);
});
