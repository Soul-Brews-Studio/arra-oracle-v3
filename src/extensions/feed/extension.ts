// The activity feed: /api/feed. ORACLE_DISABLE_EXTENSION=feed unmounts it (404).
import { defineExtension } from '../define.ts';
import { feedRoutes } from '../../routes/feed/index.ts';

export default defineExtension({ name: 'feed', what: 'activity feed of events', routes: () => [feedRoutes] });
