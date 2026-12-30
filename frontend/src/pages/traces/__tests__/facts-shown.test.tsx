/** #3369: the detail page shows the stored fields it used to ignore: session, duration, agents, scope, space, resonance. */
import { expect, test } from 'bun:test';
import { draw, trace } from './kit';
import { NO_EXTRAS } from '../detail';
import { TraceDetailView } from '../TraceDetailView';

test('sessionId, durationMs, agentCount, scope, tenant and foundResonance are drawn', () => {
  const x = trace('t', { sessionId: 'sess-42', durationMs: 2500, agentCount: 3, scope: 'human', tenant: 'cedar', foundResonance: ['ψ/memory/resonance/me.md'] });
  const html = draw(<TraceDetailView trace={x} status="ready" extras={NO_EXTRAS} onDistill={() => {}} />);
  expect(html).toContain('sess-42');
  expect(html).toContain('2.5 s');
  expect(html).toMatch(/Agents<\/dt><dd[^>]*>3</);
  expect(html).toMatch(/Scope<\/dt><dd[^>]*>human</);
  expect(html).toContain('data-space="cedar"');
  expect(html).toContain('Resonance (1)');
  expect(html).toContain('ψ/memory/resonance/me.md');
});
