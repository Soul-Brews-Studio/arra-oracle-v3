// Fixture scan for the ψ Vaults page tests: four vaults, one mostly clones, one clean, one not indexed yet.
import { createElement } from 'react';
import { draw } from '../../../components/__tests__/mode-kit';
import type { Vault, VaultScan } from '../../../api/vaults';
import { VaultsView, type VaultsViewProps } from '../VaultsView';
import { DEFAULT_SORT, chipCounts, sortVaults } from '../model';

const vault = (repo: string, o: Partial<Vault>): Vault => ({
  project: `github.com/acme/${repo}`, root: '/r', psiDir: `/r/${repo}/ψ`, files: 0, bytes: 0, newest: null,
  areas: [], clones: 0, links: 0, indexed: 0, noiseIndexed: 0, truncated: false, ...o,
});

export const VAULTS: Vault[] = [
  vault('noisy-oracle', { files: 100, indexed: 1000, noiseIndexed: 900, clones: 4, links: 2, areas: [{ area: 'memory/learnings', files: 60, bytes: 1 }, { area: 'lab', files: 30, bytes: 1 }, { area: 'writing', files: 10, bytes: 1 }, { area: 'inbox', files: 1, bytes: 1 }] }),
  vault('clean-oracle', { files: 40, indexed: 40, noiseIndexed: 0, areas: [{ area: 'learn', files: 23, bytes: 1 }] }),
  vault('fresh-oracle', { files: 12, indexed: 0, areas: [{ area: 'writing', files: 12, bytes: 1 }] }),
  vault('mixed-oracle', { files: 8, indexed: 100, noiseIndexed: 20, clones: 1 }),
];

export const SCAN: VaultScan = {
  roots: ['/opt/Code', '/data/all-vaults'], vaults: VAULTS, tookMs: 5,
  totals: { vaults: 4, files: 160, bytes: 1, clones: 5, links: 2, indexed: 1140, noiseIndexed: 920 },
};

export function drawVaults(over: Partial<VaultsViewProps> = {}): string {
  const props: VaultsViewProps = {
    scan: SCAN, status: 'ready', agoSec: 7, rows: sortVaults(VAULTS, DEFAULT_SORT), counts: chipCounts(VAULTS), chip: 'all', sort: DEFAULT_SORT,
    shown: 100, picked: new Set(), bar: { count: 0, files: 0, spaces: [{ id: 'clinic', name: 'Clinic' }], space: 'default', busy: false, message: null, onSpace() {}, onIngest() {} },
    onChip() {}, onSort() {}, onToggle() {}, onToggleAll() {}, onMore() {}, onScan() {}, ...over,
  };
  return draw(createElement(VaultsView, props), '/vaults');
}
