/** What browser-tabs.ts bundles as one page load of this Studio. */
import * as host from '../host';
import * as space from '../space';

(window as unknown as { studio: unknown }).studio = { ...host, ...space };
