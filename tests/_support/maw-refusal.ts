/**
 * maw's own refusal of a folder that is not a git repository root, as its whole message. "git clone failed" alone is how maw
 * wraps every failure of its clone step (a full disk, no permission, a broken git): none of those may skip a test.
 */
export const folderRefusal = (folder: string) => `maw: git clone failed: fatal: repository '${folder}' does not exist`;
export const isFolderRefusal = (stderr: string, folder: string): boolean => stderr.trim() === folderRefusal(folder);
