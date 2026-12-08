/** Where the plugin index URLs come from. */
export const DEFAULT_PLUGIN_INDEX = 'https://raw.githubusercontent.com/Soul-Brews-Studio/arra-plugins/main/index.json';

export function indexUrl(): string { return process.env.ORACLE_PLUGIN_INDEX?.trim() || DEFAULT_PLUGIN_INDEX; }
