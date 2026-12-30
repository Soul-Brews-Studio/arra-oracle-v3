// Oracle mode's Search page is the box and the results (Nat 2026-12-21). The model picker, and any filter a later change adds
// beside it, is Advanced only: draw the controls through this check. A model named in the URL (?model=) still applies.
import type { StudioMode } from '@ui-oracle/shared-ui';

/** True when the model picker is drawn: Advanced, and the server offers at least one collection. */
export function showModelPicker(mode: StudioMode, offered: string[]): boolean {
  return mode === 'advanced' && offered.length > 0;
}
