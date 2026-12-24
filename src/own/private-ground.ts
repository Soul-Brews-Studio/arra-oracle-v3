/**
 * What lies on the ground of a private space, told by its place alone: that space's folder, or a project that has its name (middleware/private-ground.ts).
 * The shell names those spaces in ORACLE_PRIVATE_SPACES. Where it does not, their own folders say it: ψ/tenants/<space> holds a `.gitignore` of `*`
 * (vault/private-setting.ts). So one such folder also closes the projects of that name, wherever they lie in the folder that is looked at.
 */
import fs from 'node:fs';
import path from 'node:path';
import { privateOwnersOf } from '@/middleware/private-ground.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { hostProjectsOfPath } from '@/middleware/tenant-project.ts';

/** The spaces in this ψ whose folders say that they are private. */
function markedIn(psi: string): string[] {
  const tenants = path.join(psi, 'tenants');
  return fs.readdirSync(tenants).filter((space) => {
    try { return fs.readFileSync(path.join(tenants, space, '.gitignore'), 'utf8').trim() === '*'; } catch { return false; }
  });
}

export class PrivateGround {
  private readonly names = privateSpaces();
  private readonly real: string;
  /** A folder named a space that the shell does not: what was let through before may be that space's. */
  grew = false;

  /** `unsure`: this arra was told before which spaces are private, and this shell does not say it. */
  constructor(private readonly root: string, private readonly unsure: boolean) {
    try { this.real = fs.realpathSync(root); } catch { this.real = root; }
  }

  learnFrom(psi: string): void {
    for (const space of markedIn(psi)) this.names.add(space.toLowerCase());
    this.grew = true;
  }

  isPrivate(place: string): boolean {
    if (!this.names.size) return false;
    const real = this.reallyAt(place), folded = `${real.normalize('NFC').toLowerCase()}/`;
    return [...this.names].some((name) => folded.includes(`/${name}/`) && privateOwnersOf(real, name).length > 0);
  }

  /** Notes of a project, and nobody says whose. */
  cannotTell(dir: string): boolean {
    return this.unsure && (path.basename(dir) === 'ψ' || hostProjectsOfPath(this.reallyAt(dir)).length > 0);
  }

  /** No link is followed below the root, but the root itself may be one. */
  private reallyAt(place: string): string { return place.startsWith(this.root) ? this.real + place.slice(this.root.length) : place; }
}
