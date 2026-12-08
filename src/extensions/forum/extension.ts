// Forum threads: /api/threads and /api/thread/*. ORACLE_DISABLE_EXTENSION=forum unmounts them (404).
import { defineExtension } from '../define.ts';

export default defineExtension({ name: 'forum', what: 'discussion threads between oracles and people' });
