/** Can the program run here at all? Null, or the one line that says what is missing and what to type. Asked before anything else is loaded. */
import os from 'node:os';

export function whyNot({ env = process.env, version = Bun.version } = {}): string | null {
  const [major = 0, minor = 0] = version.split('.').map(Number), old = major < 1 || (major === 1 && minor < 2); // `engines` in package.json
  if (old) return `arra needs Bun 1.2 or a newer one, and this is ${version}. Type: bun upgrade`;
  if (env.HOME?.trim() || env.USERPROFILE?.trim()) return null;
  return `HOME is not set here, so I do not know where your files lie. Type: export HOME=${os.userInfo().homedir}`;
}
