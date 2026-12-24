/** What an index run says, with only the space left of what its commands take from the environment: the list of private spaces and the paths of the box go. */
export const short = (line: string | undefined): string | undefined => line?.replace(/ORACLE_(?:PRIVATE_SPACES|DATA_DIR|DB_PATH|REPO_ROOT)=(?:'[^']*'|\S*) /g, '');
