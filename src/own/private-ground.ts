/**
 * What lies on the ground of a private space, told by its place alone: that space's folder, or a project that has its name (middleware/private-ground.ts).
 * The shell names those spaces in ORACLE_PRIVATE_SPACES. Where it does not, their own folders say it: ψ/tenants/<space> holds a `.gitignore` of `*`
 * (vault/private-setting.ts). So one such folder also closes the projects of that name, wherever they lie in the folder that is looked at.
 *
 * The ψ of a project may be a link into a vault that lies elsewhere, `<vault>/github.com/<owner>/<project>/ψ`: then the vault's own ψ is asked.
 */
import fs from 'node:fs';
import path from 'node:path';
import { privateOwnersOf } from '@/middleware/private-ground.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { hostProjectsOfPath } from '@/middleware/tenant-project.ts';

const IN_A_VAULT = /^(.+)\/(?:github\.com|gitlab\.com|bitbucket\.org)\/[^/]+\/[^/]+(?:\/|$)/;
const realOf = (place: string) => { try { return fs.realpathSync.native(place); } catch { return place; } };

/** The spaces in this ψ whose folders say that they are private. */
function markedIn(psi: string): string[] {
  const tenants = path.join(psi, 'tenants');
  let spaces: string[];
  try { spaces = fs.readdirSync(tenants); } catch { return []; }
  return spaces.filter((space) => {
    try { return fs.readFileSync(path.join(tenants, space, '.gitignore'), 'utf8').trim() === '*'; } catch { return false; }
  });
}

export class PrivateGround {
  private readonly names = privateSpaces();
  private readonly real: string;
  private readonly asked = new Set<string>();
  /** A folder named a space that the shell does not: what was let through before may be that space's. */
  grew = false;

  /** `unsure`: this arra was told before which spaces are private, and this shell does not say it. */
  constructor(private readonly root: string, private readonly unsure: boolean) {
    this.real = realOf(root);
    this.learnFromVaultOf(root);
  }

  learnFrom(psi: string): void {
    if (this.asked.has(psi)) return;
    this.asked.add(psi);
    for (const space of markedIn(psi)) this.names.add(space.toLowerCase());
    this.grew = true;
  }
  /** Before a ψ is opened: the vault it really lies in, if it does. */
  learnFromVaultOf(place: string): void {
    const vault = IN_A_VAULT.exec(realOf(place))?.[1];
    if (vault) this.learnFrom(path.join(vault, 'ψ'));
  }

  isPrivate(place: string): boolean {
    if (!this.names.size) return false;
    const real = this.reallyAt(place), folded = `${real.normalize('NFC').toLowerCase()}/`;
    return [...this.names].some((name) => folded.includes(`/${name}/`) && privateOwnersOf(real, name).length > 0);
  }

  /** Private by what a vault says, and this shell does not name that space. */
  isUnnamed(place: string): boolean { return this.isPrivate(place) && !privateOwnersOf(this.reallyAt(place)).length; }

  /** Notes of a project, and nobody says whose. */
  cannotTell(dir: string): boolean {
    return this.unsure && (path.basename(dir) === 'ψ' || hostProjectsOfPath(this.reallyAt(dir)).length > 0);
  }

  /** No link is followed below the root, but the root itself may be one. */
  private reallyAt(place: string): string { return place.startsWith(this.root) ? this.real + place.slice(this.root.length) : place; }
}
