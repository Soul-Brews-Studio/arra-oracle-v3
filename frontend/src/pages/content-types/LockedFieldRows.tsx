import { useT } from '@ui-oracle/shared-ui';
import type { Field } from '../../api/content-types';
import { kindText } from './model';
import { COLS } from './FieldEditRow';

/** The fields a type gets from memory: read-only compact rows (name, kind, required or auto, index). */
export function LockedFieldRows({ names, fields }: { names: string[]; fields: Record<string, Field> }) {
  const t = useT();
  return (
    <>
      <div className="flex items-center justify-between border-t border-border bg-text-primary/[3%] px-4 py-2 font-mono text-[11px] uppercase tracking-wider text-text-muted">
        <span>{t('ctypes.editor.groupInherited')}</span>
        <span>{t('ctypes.editor.locked')}</span>
      </div>
      <ul data-locked="true">
        {names.map((name) => {
          const field = fields[name] ?? { kind: 'text' };
          return (
            <li key={name} className={`grid ${COLS} items-center gap-x-3 border-t border-border px-4 py-1.5 text-text-secondary`}>
              <span aria-hidden="true" />
              <span className="font-mono text-xs">{name}</span>
              <span className="font-mono text-xs">{kindText(field)}</span>
              <span className="font-mono text-xs">{field.required ? t('ctypes.editor.yes') : field.auto ? 'auto' : '—'}</span>
              <span className="font-mono text-xs">{field.many ? t('ctypes.editor.yes') : '—'}</span>
              <span className="font-mono text-xs">{field.index?.length ? field.index.join(', ') : '—'}</span>
              <span aria-hidden="true" />
            </li>
          );
        })}
      </ul>
    </>
  );
}
