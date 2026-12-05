import { t } from 'elysia';
import { db, menuItems } from '../../db/index.ts';
import { ScopeSchema } from './model.ts';
import { AccessSchema, GroupSchema, toResponse } from './admin-model.ts';
import { menuTenantIdForWrite } from '../../menu/tenant.ts';
import { route } from '../route.ts';

export default route('POST /api/menu/items', (app, path) => app.post(
  path,
  ({ body, set }) => {
    const now = new Date();
    try {
      const inserted = db
        .insert(menuItems)
        .values({
          tenantId: menuTenantIdForWrite(),
          path: body.path,
          label: body.label,
          groupKey: body.groupKey ?? 'main',
          parentId: body.parentId ?? null,
          position: body.position ?? 999,
          enabled: body.enabled ?? true,
          access: body.access ?? 'public',
          source: 'custom',
          icon: body.icon ?? null,
          host: body.host ?? null,
          hidden: body.hidden ?? false,
          scope: body.scope ?? 'main',
          query: body.query ? JSON.stringify(body.query) : null,
          touchedAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();
      set.status = 201;
      return toResponse(inserted);
    } catch (err) {
      set.status = 409;
      return { error: (err as Error).message };
    }
  },
  {
    body: t.Object({
      path: t.String({ minLength: 1 }),
      label: t.String({ minLength: 1 }),
      groupKey: t.Optional(GroupSchema),
      parentId: t.Optional(t.Nullable(t.Number())),
      position: t.Optional(t.Number()),
      enabled: t.Optional(t.Boolean()),
      access: t.Optional(AccessSchema),
      icon: t.Optional(t.String()),
      host: t.Optional(t.Nullable(t.String())),
      hidden: t.Optional(t.Boolean()),
      scope: t.Optional(ScopeSchema),
      query: t.Optional(t.Nullable(t.Record(t.String(), t.String()))),
    }),
    detail: {
      tags: ['menu'],
      menu: { group: 'admin', order: 902 },
      summary: 'Create a custom menu item (source=custom)',
    },
  },
));
