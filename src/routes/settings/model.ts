import { t } from 'elysia';

export const UpdateSettingsBody = t.Object({
  newPassword: t.Optional(t.String()),
  currentPassword: t.Optional(t.String()),
  removePassword: t.Optional(t.Boolean()),
  authEnabled: t.Optional(t.Boolean()),
  localBypass: t.Optional(t.Boolean()),
  /** The language of the Studio (2 or 3 letters: en, th); '' or null goes back to the browser's. #3161 */
  locale: t.Optional(t.Union([t.String({ maxLength: 8 }), t.Null()])),
});
