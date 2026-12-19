import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { migrateUntil } from '../helpers/db'

/** Migration 0090 giữ nguyên việc mỗi người làm được: ai cũng xem được Cơ sở, Phòng; ai đang có Cài đặt thì được sửa và xoá phòng. */
it('cấp quyền Cơ sở, Phòng cho vai trò và người dùng hiện có theo quyền Cài đặt', async () => {
  const db = new PGlite()
  try {
    await migrateUntil(db, '0088_open_randall')

    const withSettings = randomUUID()
    const staff = randomUUID()
    for (const id of [withSettings, staff]) {
      await db.query('insert into user_profiles (id, email, full_name) values ($1, $2, $3)', [
        id,
        `${id}@example.com`,
        'Nhân viên',
      ])
    }
    await db.query("insert into user_permissions (user_id, permission) values ($1, 'settings'), ($2, 'tenants')", [
      withSettings,
      staff,
    ])
    await db.query(
      "insert into roles (name, permissions) values ('Quản lý', array['settings','tenants']), ('Lễ tân', array['tenants'])",
    )

    await migrateUntil(db, '0090_cap_quyen_co_so_phong')

    const permissionsOf = async (id: string) =>
      (await db.query<{ permission: string }>('select permission from user_permissions where user_id = $1', [id])).rows
        .map((r) => r.permission)
        .sort()
    expect(await permissionsOf(withSettings)).toEqual(
      ['facilities', 'facilities_view', 'rooms', 'rooms_delete', 'rooms_view', 'settings'].sort(),
    )
    expect(await permissionsOf(staff)).toEqual(['facilities_view', 'rooms_view', 'tenants'])

    const { rows: roles } = await db.query<{ name: string; permissions: string[] }>(
      "select name, permissions from roles where name in ('Quản lý', 'Lễ tân') order by name",
    )
    const byName = Object.fromEntries(roles.map((r) => [r.name, [...r.permissions].sort()]))
    expect(byName['Quản lý']).toEqual(
      ['facilities', 'facilities_view', 'rooms', 'rooms_delete', 'rooms_view', 'settings', 'tenants'].sort(),
    )
    expect(byName['Lễ tân']).toEqual(['facilities_view', 'rooms_view', 'tenants'])
  } finally {
    await db.close()
  }
})
