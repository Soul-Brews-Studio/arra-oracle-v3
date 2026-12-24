import type { ReactNode } from 'react';

/** The title block of a tier page: colour dot, title, one subtitle line, and the controls on the right. A long subtitle wraps in its own column, so the tabs below stay where they are. */
export function TierHeader({ title, color, subtitle, children }: { title: string; color: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4" data-page-title>
      <div className="min-w-0 flex-1 basis-64">
        <h1 className="flex items-center gap-3 text-[26px] font-bold leading-tight text-text-primary md:text-[32px]">
          <span aria-hidden="true" className="inline-block size-3 rounded-full" style={{ background: color }} />
          {title}
        </h1>
        {subtitle && <p className="mt-2 text-sm text-text-secondary">{subtitle}</p>}
      </div>
      {children && <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">{children}</div>}
    </header>
  );
}
