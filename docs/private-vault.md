# The vault and other ways out

Part of [private spaces](./private-spaces.md): what the vault, `okf` and Huginn do with a private space's files.

- An old copy of a moved file that comes back into a shared folder stays hidden, by its bytes or its old name. It is never
  removed by a command: the dry run counts it. A new note written by hand under exactly the old name is hidden too: rename it.
- `oracle-vault`, `okf` and `backfill-orphans` need `ORACLE_PRIVATE_SPACES` in their shell when the database or ψ shows other
  spaces.
- `vault-rsync.sh` always needs it, also on a machine without a private space: a nightly job stops copying from the update on (exit 1, and only its log says so) until
  `ORACLE_PRIVATE_SPACES=''` stands in front of it, which says that none is private. Where one is, the script is always refused: use `oracle-vault sync`.
- `scripts/psi-ane-index.ts` imports nothing while a space is private: its own data folder does not know whose a note is.
- A vault repo that holds a private file, or a commit not pushed yet that does (its text is read, under any file name), blocks sync, pull, migrate, share, retire and
  `vault-rsync.sh`: exit 1 and the list of files (over HTTP only the number). Nothing is deleted for you. Deleting the files does
  not take them out of the git history of the vault: it still holds them.
- A sync never removes a note or handoff a tool wrote into the vault, so an outdated one stays there.
- `tier-overrides.json` names notes, so it is not in the vault while a space is private: back it up another way.
- `vault-rsync.sh` with the rsync of macOS no longer deletes outdated files; replaced ones are kept in the vault's `.git` folder.
- Huginn captures only into a named private space while there is one, else the hook and the sweep end with exit 1 and store nothing, which is easily missed in a hook: see
  [huginn-capture.md](./huginn-capture.md).
