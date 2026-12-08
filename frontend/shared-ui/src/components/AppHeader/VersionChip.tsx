import { useT } from '../../i18n';

interface VersionChipProps {
  /** Backend version string, if known. When present, renders as " · <version>". */
  backendVersion?: string | null;
}

/** `v26.12.5-alpha.1042+6ea96af8` -> `26.12.5-alpha.1042`, to compare with the API's version. */
export function calverOf(build: string): string {
  return build.replace(/^v/, '').split('+')[0];
}

/**
 * Compact version chip. Both halves use the repo's CalVer (scripts/calver.ts): the UI's is stamped at build
 * time by vite (`v<calver>+<gitHash>`), the API's comes from GET /api/health. When they are the same release
 * the chip shows one version; the `api` half appears only when the backend runs a different one.
 */
export function VersionChip({ backendVersion }: VersionChipProps) {
  const t = useT();
  const same = backendVersion != null && calverOf(backendVersion) === calverOf(__APP_VERSION__);
  if (same) backendVersion = null;
  const title = backendVersion
    ? t('version.both', { frontend: __APP_VERSION__, backend: backendVersion })
    : t('version.frontend', { frontend: __APP_VERSION__ });
  return (
    <span
      className="text-[10px] font-medium text-text-muted bg-bg-card px-1.5 py-0.5 rounded"
      title={title}
    >
      {__APP_VERSION__}
      {backendVersion && <span> · {t('version.api')} </span>}
      {backendVersion && <span className="text-accent/80">{backendVersion}</span>}
    </span>
  );
}
