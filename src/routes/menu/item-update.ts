import { t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db, menuItems } from '../../db/index.ts';
import { ScopeSchema } from './model.ts';
import { AccessSchema, GroupSchema, toResponse, type MenuRow } from './admin-model.ts';
import { menuOwnedWhere } from '../../menu/tenant.ts';
import { parseMenuIdParam } from './ids.ts';
import { route } from '../route.ts';

export default route('PATCH /api/menu/items/:id', (app, path) => app.patch(
  path,
  ({ params, body, set }) => {
    const id = parseMenuIdParam(params.id);
    if (id == null) {
      set.status = 400;
      return { error: 'invalid id' };
    }
    const now = new Date();
    const patch: Partial<MenuRow> = { updatedAt: now, touchedAt: now };
    if (body.label !== undefined) patch.label = body.label;
    if (body.groupKey !== undefined) patch.groupKey = body.groupKey;
    if (body.parentId !== undefined) patch.parentId = body.parentId;
    if (body.position !== undefined) patch.position = body.position;
    if (body.enabled !== undefined) patch.enabled = body.enabled;
    if (body.access !== undefined) patch.access = body.access;
    if (body.icon !== undefined) patch.icon = body.icon;
    if (body.host !== undefined) patch.host = body.host;
    if (body.hidden !== undefined) patch.hidden = body.hidden;
    if (body.scope !== undefined) patch.scope = body.scope;
    if (body.query !== undefined) patch.query = body.query == null ? null : JSON.stringify(body.query);

    const updated = db
      .update(menuItems)
      .set(patch)
      .where(menuOwnedWhere(eq(menuItems.id, id)))
      .returning()
      .get();
    if (!updated) {
      set.status = 404;
      return { error: 'not found' };
    }
    return toResponse(updated);
  },
  {
    params: t.Object({ id: t.String() }),
    body: t.Object({
      label: t.Optional(t.String({ minLength: 1 })),
      groupKey: t.Optional(GroupSchema),
      parentId: t.Optional(t.Nullable(t.Number())),
      position: t.Optional(t.Number()),
      enabled: t.Optional(t.Boolean()),
      access: t.Optional(AccessSchema),
      icon: t.Optional(t.Nullable(t.String())),
      host: t.Optional(t.Nullable(t.String())),
      hidden: t.Optional(t.Boolean()),
      scope: t.Optional(ScopeSchema),
      query: t.Optional(t.Nullable(t.Record(t.String(), t.String()))),
    }),
    detail: {
      tags: ['menu'],
      menu: { group: 'admin', order: 903 },
      summary: 'Edit a menu item (sets touchedAt=now)',
    },
  },
));
