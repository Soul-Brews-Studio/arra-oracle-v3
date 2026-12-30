import { BUILTIN_PLUGINS } from './builtin.ts';
import { MOVED } from './moved.ts';

/**
 * A plugin repo may not take a built-in's name, except a built-in whose server half moved to that repo (src/catalog/moved.ts):
 * oracle-dig's Studio page is built in and its tools and route are the plugin Soul-Brews-Studio/arra-oracle-dig, under the same
 * name so resolve.ts merges them (`builtin+installed`). Refusing that name made the plugin impossible to install, and the
 * Dig page could only ever show its fixture.
 */
export function builtinOwnsName(name: string): boolean {
  return BUILTIN_PLUGINS.some((p) => p.name === name) && !(name in MOVED);
}
