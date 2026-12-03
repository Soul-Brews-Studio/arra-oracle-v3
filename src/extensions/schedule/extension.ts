// Schedule entries: /api/schedule/*. ORACLE_DISABLE_EXTENSION=schedule unmounts them (404).
import { defineExtension } from '../define.ts';
import { scheduleApi } from '../../routes/schedule/index.ts';

export default defineExtension({ name: 'schedule', what: 'schedule entries and the schedule markdown', routes: () => [scheduleApi] });
