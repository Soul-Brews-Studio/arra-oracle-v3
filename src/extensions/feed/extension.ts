// The activity feed: /api/feed. ORACLE_DISABLE_EXTENSION=feed unmounts it (404).
import { defineExtension } from '../define.ts';

export default defineExtension({ name: 'feed', what: 'activity feed of events' });
