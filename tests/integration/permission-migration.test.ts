import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { PERMISSIONS } from '@/domain/access'
import { migrateUntil } from '../helpers/db'

/** Quyền thêm sau migration này (Liên hệ, Bảo trì, Xoá tài sản, Cơ sở, Phòng, các quyền xem…): vai trò Admin được tạo lúc đó chưa có. */
const AFTER_MIGRATION = (p: string) =>
  p.endsWith('_view') ||
  p === 'hr' ||
  p.startsWith('hr_') ||
  p.startsWith('payments') ||
  [
    'contacts',
    'maintenance',
    'assets_delete',
    'contacts_delete',
    'maintenance_delete',
    'tasks',
    'facilities',
    'rooms',
    'rooms_delete',
  ].includes(p)

it('chuyển đủ quyền cũ sang quyền theo menu và tạo vai trò Admin', async () => {
  const db = new PGlite()
  try {
    await migrateUntil(db, '0050_wakeful_grey_gargoyle')

    const cases = [
      {
        old: ['tenants_contracts', 'delete_contracts'],
        next: ['tenants', 'contracts', 'contracts_delete'],
      },
      { old: ['tenants_contracts'], next: ['tenants', 'contracts'] },
      { old: ['delete_contracts'], next: ['contracts', 'contracts_delete'] },
      { old: ['billing'], next: ['invoices', 'cashbook'] },
      { old: ['settings'], next: ['users', 'templates', 'import', 'settings', 'audit'] },
      {
        old: ['meters', 'assets', 'incidents', 'short_term_guests', 'housekeeping', 'short_term_cash'],
        next: ['meters', 'assets', 'incidents', 'short_term_guests', 'housekeeping', 'short_term_cash'],
      },
    ].map((entry) => ({ ...entry, id: randomUUID() }))

    for (const { id, old } of cases) {
      await db.query('insert into user_profiles (id, email, full_name) values ($1, $2, $3)', [
        id,
        `${id}@example.com`,
        'Nhân viên',
      ])
      for (const permission of old) {
        await db.query('insert into user_permissions (user_id, permission) values ($1, $2)', [id, permission])
      }
    }

    await migrateUntil(db, '0053_brave_living_mummy')

    for (const { id, old, next } of cases) {
      const { rows: permissions } = await db.query<{ permission: string }>(
        'select permission from user_permissions where user_id = $1',
        [id],
      )
      expect(permissions.map(({ permission }) => permission).sort()).toEqual([...next].sort())
      const { rows: profiles } = await db.query<{ is_admin: boolean }>(
        'select is_admin from user_profiles where id = $1',
        [id],
      )
      expect(profiles).toEqual([{ is_admin: old.includes('settings') }])
    }

    const { rows: roles } = await db.query<{
      name: string
      is_system: boolean
      permissions: string[]
    }>('select name, is_system, permissions from roles')
    expect(roles).toEqual([
      { name: 'Admin', is_system: true, permissions: PERMISSIONS.filter((p) => !AFTER_MIGRATION(p)) },
    ])
  } finally {
    await db.close()
  }
})
