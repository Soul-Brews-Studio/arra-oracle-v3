import { describe, expect, test } from 'bun:test';
import '../../content-types/__tests__/kit';
import { renderToStaticMarkup } from 'react-dom/server';
import { t as translate } from '@ui-oracle/shared-ui';
import type { Tier, TiersClient } from '../../../api/tiers';
import { applyDraft, patchRow, toPayload, toRows, type Row } from '../editorModel';
import { LockedRows } from '../LockedRows';
import { TierDrawer } from '../TierDrawer';
import { TierList } from '../TierList';
import { TierSimpleRow } from '../TierSimpleRow';
import { summaryLine } from '../tierSummary';

const tier = (key: string, over: Partial<Tier> = {}): Tier => ({ key, label: key[0].toUpperCase() + key.slice(1), color: '#C084FC', order: 1, enabled: true, search: 'normal', fade: 'normal', from: [], ...over });
const t = (key: string, params?: Record<string, string | number>) => translate(key, params);
const noDrag = { start() {}, over() {}, drop() {}, end() {}, target: false };
const row = (r: Tier): Row => ({ id: r.key, saved: true, tier: r });
const renderRow = (r: Row) => <TierSimpleRow key={r.id} tier={r.tier} count={7} onEdit={() => {}} onEnabled={() => {}} onNudge={() => {}} drag={noDrag} />;

describe('the one plain line under a tier name', () => {
  test('boosted, never fades, from a folder', () => {
    expect(summaryLine(tier('resonance', { search: 'boost', fade: 'never', from: ['ψ/memory/resonance/'] }), t)).toBe('Boosted in search · never fades · from ψ/memory/resonance/');
  });
  test('normal search, agents only, learning takes everything else', () => {
    expect(summaryLine(tier('learning', { agents_only: true }), t)).toBe('Normal · written by agents only · from everything else');
  });
  test('only when asked for, agents only', () => {
    expect(summaryLine(tier('dream', { search: 'ask', agents_only: true }), t)).toBe('Only when asked for · written by agents only');
  });
  test('fast, slow, no fading, shared and several folders', () => {
    expect(summaryLine(tier('a', { fade: 'fast' }), t)).toBe('Normal · fades fast');
    expect(summaryLine(tier('a', { fade: 'slow', search: 'hidden' }), t)).toBe('Hidden from search · fades slowly');
    expect(summaryLine(tier('a', { fade: 'none', shared: true, from: ['x/', 'y/'] }), t)).toBe('Normal · no fading · shared with other oracles · from x/, y/');
  });
  test('the row shows name, line, count, Edit and a switch', () => {
    const html = renderToStaticMarkup(renderRow(row(tier('retro', { search: 'boost' }))));
    expect(html).toContain('Retro');
    expect(html).toContain('Boosted in search');
    expect(html).toContain('>7<');
    expect(html).toContain('>Edit<');
    expect(html).toContain('role="switch"');
    expect(html).toContain('checked=""');
  });
});

describe('off tiers', () => {
  const rows = [row(tier('learning')), row(tier('bible', { enabled: false })), row(tier('religion', { enabled: false }))];
  test('are one dashed line, collapsed behind Show', () => {
    const html = renderToStaticMarkup(<TierList rows={rows} showOff={false} onToggleOff={() => {}} renderRow={renderRow} />);
    expect(html).toContain('2 tiers off: Bible · Religion. Their notes are kept.');
    expect(html).toContain('>Show<');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('>Religion</span>');
    expect(html.match(/<li/g)?.length).toBe(1);
  });
  test('Show opens them as the same rows, switch off', () => {
    const html = renderToStaticMarkup(<TierList rows={rows} showOff onToggleOff={() => {}} renderRow={renderRow} />);
    expect(html).toContain('>Hide<');
    expect(html.match(/<li/g)?.length).toBe(3);
    expect(html).toContain('opacity-50');
  });
  test('no off tiers, no dashed line', () => {
    const html = renderToStaticMarkup(<TierList rows={[row(tier('learning'))]} showOff={false} onToggleOff={() => {}} renderRow={renderRow} />);
    expect(html).not.toContain('dashed');
  });
});

describe('the edit drawer', () => {
  const props = { isNew: false, problem: null, busy: false, onChange() {}, onSave() {}, onDelete() {}, onClose() {} };
  test('opens with the tier values', () => {
    const html = renderToStaticMarkup(<TierDrawer {...props} tier={tier('resonance', { label: 'Resonance', search: 'boost', fade: 'never', from: ['a/', 'b/'], agents_only: true, shared: true })} />);
    expect(html).toContain('value="Resonance"');
    expect(html).toContain('tier: resonance');
    expect(html).toContain('readOnly=""');
    expect(html).toContain('value="a/, b/"');
    expect(html).toMatch(/aria-checked="true"[^>]*>Boosted</);
    expect(html).toMatch(/aria-checked="true"[^>]*>Never</);
    expect(html).toContain('>Delete tier<');
    expect(html).toContain('>Save<');
    expect(html.match(/checked=""/g)?.length).toBe(2);
  });
  test('a new tier has an editable key and no Delete', () => {
    const html = renderToStaticMarkup(<TierDrawer {...props} isNew tier={tier('tier-1', { label: '' })} />);
    expect(html).not.toContain('readOnly');
    expect(html).not.toContain('Delete tier');
  });
  test('a locked tier has no Delete', () => {
    expect(renderToStaticMarkup(<TierDrawer {...props} tier={tier('archive', { locked: true })} />)).not.toContain('Delete tier');
  });
  test('No fading shows only for a tier that has it', () => {
    expect(renderToStaticMarkup(<TierDrawer {...props} tier={tier('a')} />)).not.toContain('No fading');
    expect(renderToStaticMarkup(<TierDrawer {...props} tier={tier('a', { fade: 'none' })} />)).toContain('No fading');
  });
  test('Save sends the same PUT /api/tiers body the old page did', async () => {
    let sent: { tiers: Tier[]; humanMove: boolean; superseded: boolean } | null = null;
    const client = { saveTiers: async (tiers, views, humanMove) => { sent = { tiers, humanMove, superseded: views.superseded.enabled }; } } as TiersClient;
    const rows = toRows([tier('learning'), tier('retro', { order: 2 })]);
    const edited = patchRow([rows[1]], 'retro', { search: 'boost', agents_only: true })[0];
    await client.saveTiers(toPayload(applyDraft(rows, edited), [tier('archive', { locked: true })]), { superseded: { enabled: true } }, false);
    expect(sent!.tiers.map((x) => x.key)).toEqual(['learning', 'retro', 'archive']);
    expect(sent!.tiers[1]).toMatchObject({ search: 'boost', agents_only: true, order: 2 });
    expect(sent!.tiers.map((x) => x.order)).toEqual([1, 2, 3]);
  });
  test('a new tier from the drawer joins the bottom of the ladder', () => {
    const rows = toRows([tier('learning')]);
    expect(applyDraft(rows, { id: 'new-1', saved: false, tier: tier('client') }).map((r) => r.tier.key)).toEqual(['learning', 'client']);
  });
});

describe('Superseded and Archive', () => {
  test('have a switch and no Edit', () => {
    const html = renderToStaticMarkup(<LockedRows locked={[tier('archive', { locked: true, label: 'Archive' })]} supersededOn onSuperseded={() => {}} onEnabled={() => {}} />);
    expect(html).toContain('Superseded');
    expect(html).toContain('Archive');
    expect(html.match(/role="switch"/g)?.length).toBe(2);
    expect(html).not.toContain('Edit');
    expect(html).not.toContain('Delete');
  });
});
