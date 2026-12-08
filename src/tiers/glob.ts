/** Tiny glob for the `from` folder rules: `**` any depth, `*` within a segment, `?` one char. Anchored at a path-segment boundary. */

const cache = new Map<string, RegExp>();

export function globToRegExp(glob: string): RegExp {
  const hit = cache.get(glob);
  if (hit) return hit;
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') { out += '.*'; i++; if (glob[i + 1] === '/') i++; }
      else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  const re = new RegExp(`(?:^|/)${out}$`);
  cache.set(glob, re);
  return re;
}

export function matchesGlob(sourceFile: string, glob: string): boolean {
  return globToRegExp(glob).test(sourceFile.replace(/\\/g, '/'));
}
