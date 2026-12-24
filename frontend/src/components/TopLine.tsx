import type { ReactNode } from 'react';
import { UI } from '@ui-oracle/shared-ui';

/** One line above the pages, which stay: what the server says, and one thing to press. */
export function TopLine({ button, onPress, children, ...rest }: { button: string; onPress: () => void; children: ReactNode; role: 'status' | 'alert' } & Record<`data-${string}`, string | number>) {
  return (
    <div {...rest} className="sticky top-0 z-50 flex items-center justify-center gap-3 border-b border-warning/35 bg-bg-card px-4 py-2 text-[13px] text-warning">
      <span className="inline-block h-2 w-2 shrink-0 animate-pulse rounded-full bg-warning" />
      <span className="min-w-0 break-words">{children}</span>
      <button type="button" onClick={onPress} className={`${UI.btnXs} shrink-0 border-warning/50 text-warning hover:bg-warning/15`}>{button}</button>
    </div>
  );
}
