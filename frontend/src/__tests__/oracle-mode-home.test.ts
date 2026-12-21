/** Oracle mode lands on the Feed (Nat 2026-12-22: Feed first), not on the Overview (an Advanced page that would show the "switch to Advanced" note first). */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

test('the index route sends Oracle mode to the Feed and keeps the Activity home for Advanced', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  expect(app).toContain('<Route index element={<RequireAuth><HomeRoute /></RequireAuth>} />');
  expect(app).toMatch(/mode === 'oracle' \? <Navigate to="feed" replace \/> : <Home \/>/);
});
