/** Which notes do not leave this machine: what is for nobody else, and what seems to hold a key. Asked for each note before it goes into a pack. */
import fs from 'node:fs';
import { headOf } from '@/indexer/note-head.ts';
import { closedToReader, whoseFile } from '@/indexer/whose-file.ts';
import { DEFAULT_TENANT_ID } from '@/middleware/tenant.ts';

/**
 * More kinds than the server's scan knows (indexer/scan.ts): that one only points at a note, this one decides whether it leaves the machine, and what of it
 * an agent is not shown (keys.ts).
 */
export const KEYS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY|\bAGE-SECRET-KEY-1/,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/, // Amazon
  /\bAIza[\w-]{35}/, // Google
  /\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}|\bglpat-[\w-]{20,}/, // GitHub, GitLab
  /\bsk-[\w-]{20,}|\b[rs]k_live_\w{16,}|\bhf_[A-Za-z0-9]{30,}|\bnpm_[A-Za-z0-9]{30,}/, // OpenAI, Anthropic, Stripe, Hugging Face, npm
  /\bxox[a-z]-[\w-]{10,}|\b\d{8,10}:[\w-]{35}\b|\b[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,}/, // Slack, Telegram, Discord
  /\bdop_v1_[0-9a-f]{40,}|\btskey-[a-z]+-[\w-]{10,}|\bEAA[A-Za-z0-9]{40,}/, // DigitalOcean, Tailscale, Facebook
  /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/, // a signed token
  // Their names, also as **password:** or DB_PASSWORD.
  /(?:secret_access_key|api[_-]?key|access[_-]?token)\*{0,2}["'`]?\*{0,2}\s*[:=]\*{0,2}\s*\S{8,}|\bBearer\s+[\w.~+/=-]{20,}/i,
  /(?<![a-z0-9])(?:secret|token|password|passwd)\*{0,2}["'`]?\*{0,2}\s*[:=]\*{0,2}\s*["'`]?[\w./+=-]{16,}/i,
];

/** The lines between the two `---` at the start of a note, all of it when the second one is missing. */
const headLines = (text: string): string[] => (/^---[ \t]*\n([\s\S]*?)(?:^---|(?![\s\S]))/m.exec(text.trimStart())?.[1] ?? '').split('\n');
/**
 * What a person writes there when a note is for nobody else: `private: true`, `visibility: private`, `tags: [private]`. The index does not know
 * these words; a note that says one of them does not travel.
 */
const SAYS_IT = /\b(?:private|confidential)\b|ส่วนตัว|^\s*["']?secret["']?\s*:/i;
const SAYS_NO = /^\s*["']?(?:private|confidential|secret)["']?\s*:\s*["']?(?:false|no|off|0)["']?\s*$/i;
const saysPrivate = (text: string) => text.trimStart().startsWith('---') && headLines(text).some((line) => SAYS_IT.test(line) && !SAYS_NO.test(line));

/** Another space's note, or one that says it is private to a space: by the head that the server writes, and by where the file really lies. */
function isOfAnotherSpace(file: string, text: string): boolean {
  const real = fs.realpathSync(file), head = headOf(text);
  return closedToReader(whoseFile(real, head), DEFAULT_TENANT_ID) || whoseFile(real, head).secret;
}

export function whyItStays(file: string, text: string): 'private' | 'key' | null {
  return saysPrivate(text) || isOfAnotherSpace(file, text) ? 'private' : KEYS.some((key) => key.test(text)) ? 'key' : null;
}
