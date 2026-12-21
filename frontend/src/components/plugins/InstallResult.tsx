import { Link } from 'react-router-dom';
import { useT } from '@ui-oracle/shared-ui';
import type { InstallAnswer } from '../../plugins/available';
import { NeedBadge, StatusBadge } from './StatusBadge';

/**
 * What an install did, in the Plugins page's note (#3164): the plugin itself, then the dependencies the server
 * installed first (`added`), the ones that were already there but are off (`off`), and the server's `warning` about
 * those, as it wrote it. Each name links to that plugin's page, where it is turned on.
 */
const NAME = 'font-mono text-text-primary underline-offset-2 hover:text-accent hover:underline';
const LINE = 'flex flex-wrap items-center gap-x-2 gap-y-1';

export function InstallResult({ result }: { result: InstallAnswer }) {
  const t = useT();
  return (
    <div className="space-y-1.5">
      <p>{t(result.enabled ? 'plugins.available.installed' : 'plugins.available.installedOff', { name: result.name })}</p>
      {result.added.length > 0 && (
        <p data-install-added className={LINE}>
          <span>{t('plugins.install.added')}</span>
          {result.added.map((plugin) => (
            <Link key={plugin.name} to={`/plugins/${plugin.name}`} className={NAME}>{plugin.name}{plugin.version ? ` ${plugin.version}` : ''}</Link>
          ))}
        </p>
      )}
      {result.off.length > 0 && (
        <p data-install-off className={LINE}>
          <span>{t('plugins.install.off')}</span>
          {result.off.map((name) => (
            <span key={name} className="inline-flex items-center gap-1.5">
              <Link to={`/plugins/${name}`} className={NAME}>{name}</Link>
              <NeedBadge state="off" />
            </span>
          ))}
        </p>
      )}
      {result.warning && (
        <p data-install-warning className={LINE}>
          <StatusBadge tone="warn">{t('plugins.install.warning')}</StatusBadge>
          <span>{result.warning}</span>
        </p>
      )}
    </div>
  );
}
