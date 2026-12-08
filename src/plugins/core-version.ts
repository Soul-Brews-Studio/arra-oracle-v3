import pkg from '../../package.json' with { type: 'json' };

/** arra's own version (package.json): what a core built-in plugin such as `viz-data` counts as in a `depends` range. */
export const CORE_VERSION: string = pkg.version;
