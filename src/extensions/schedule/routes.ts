// The schedule extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import scheduleApi from '../../routes/schedule/routes.gen.ts';

export default () => [scheduleApi];
