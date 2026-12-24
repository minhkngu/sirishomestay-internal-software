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
  p.startsWith('finance_') ||
  [
    'contacts',
    'maintenance',
    'assets_delete',
    'purchasing',
    'purchasing_delete',
    'catalog',
    'catalog_delete',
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
        // Mốc 0053: quyền ngắn hạn còn tên cũ, được gộp vào tenants ở 0116 (kiểm ở permission-guests-merge)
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
    // Mốc 0053 còn ba quyền ngắn hạn tên cũ; từ 0116 chúng đã gộp vào tenants*
    const legacy = ['short_term_guests', 'short_term_guests_delete']
    expect(roles).toHaveLength(1)
    expect(roles[0]).toMatchObject({ name: 'Admin', is_system: true })
    expect([...roles[0].permissions].sort()).toEqual(
      [...PERMISSIONS.filter((p) => !AFTER_MIGRATION(p)), ...legacy].sort(),
    )
  } finally {
    await db.close()
  }
})

it('tách Mua hàng khỏi Tài sản: người và vai trò đang có quyền tài sản được cấp quyền mua hàng tương ứng', async () => {
  const db = new PGlite()
  try {
    await migrateUntil(db, '0102_cuddly_ricochet')

    const full = randomUUID()
    const viewer = randomUUID()
    const other = randomUUID()
    for (const id of [full, viewer, other]) {
      await db.query('insert into user_profiles (id, email, full_name) values ($1, $2, $3)', [
        id,
        `${id}@example.com`,
        'Nhân viên',
      ])
    }
    const grant = (id: string, permission: string) =>
      db.query('insert into user_permissions (user_id, permission) values ($1, $2)', [id, permission])
    for (const permission of ['assets', 'assets_delete', 'meters']) await grant(full, permission)
    await grant(viewer, 'assets_view')
    await grant(other, 'meters')
    await db.query('insert into roles (name, permissions) values ($1, $2), ($3, $4), ($5, $6)', [
      'Kỹ thuật',
      ['assets', 'assets_view', 'incidents'],
      'Chỉ xem',
      ['assets_view'],
      'Khác',
      ['meters'],
    ])

    await migrateUntil(db, '0103_cap_quyen_mua_hang')

    const permissionsOf = async (id: string) =>
      (await db.query<{ permission: string }>('select permission from user_permissions where user_id = $1', [id])).rows
        .map((r) => r.permission)
        .sort()
    expect(await permissionsOf(full)).toEqual(
      ['assets', 'assets_delete', 'meters', 'purchasing', 'purchasing_delete'].sort(),
    )
    expect(await permissionsOf(viewer)).toEqual(['assets_view', 'purchasing_view'])
    expect(await permissionsOf(other)).toEqual(['meters'])

    const { rows: roles } = await db.query<{ name: string; permissions: string[] }>(
      "select name, permissions from roles where name <> 'Admin'",
    )
    const byName = new Map(roles.map((r) => [r.name, [...r.permissions].sort()]))
    expect(byName.get('Kỹ thuật')).toEqual(
      ['assets', 'assets_view', 'incidents', 'purchasing', 'purchasing_view'].sort(),
    )
    expect(byName.get('Chỉ xem')).toEqual(['assets_view', 'purchasing_view'])
    expect(byName.get('Khác')).toEqual(['meters'])
  } finally {
    await db.close()
  }
})

it('tách Danh mục khỏi Tài sản: người và vai trò đang có quyền tài sản được cấp quyền danh mục tương ứng', async () => {
  const db = new PGlite()
  try {
    await migrateUntil(db, '0104_careful_rocket_racer')

    const full = randomUUID()
    const viewer = randomUUID()
    const other = randomUUID()
    for (const id of [full, viewer, other]) {
      await db.query('insert into user_profiles (id, email, full_name) values ($1, $2, $3)', [
        id,
        `${id}@example.com`,
        'Nhân viên',
      ])
    }
    const grant = (id: string, permission: string) =>
      db.query('insert into user_permissions (user_id, permission) values ($1, $2)', [id, permission])
    for (const permission of ['assets', 'assets_delete', 'meters']) await grant(full, permission)
    await grant(viewer, 'assets_view')
    await grant(other, 'purchasing')
    await db.query('insert into roles (name, permissions) values ($1, $2), ($3, $4)', [
      'Kỹ thuật',
      ['assets', 'assets_view', 'incidents'],
      'Khác',
      ['meters'],
    ])

    await migrateUntil(db, '0105_cap_quyen_danh_muc')

    const permissionsOf = async (id: string) =>
      (await db.query<{ permission: string }>('select permission from user_permissions where user_id = $1', [id])).rows
        .map((r) => r.permission)
        .sort()
    expect(await permissionsOf(full)).toEqual(['assets', 'assets_delete', 'catalog', 'catalog_delete', 'meters'].sort())
    expect(await permissionsOf(viewer)).toEqual(['assets_view', 'catalog_view'])
    expect(await permissionsOf(other)).toEqual(['purchasing'])

    const { rows: roles } = await db.query<{ name: string; permissions: string[] }>(
      "select name, permissions from roles where name <> 'Admin'",
    )
    const byName = new Map(roles.map((r) => [r.name, [...r.permissions].sort()]))
    expect(byName.get('Kỹ thuật')).toEqual(['assets', 'assets_view', 'catalog', 'catalog_view', 'incidents'].sort())
    expect(byName.get('Khác')).toEqual(['meters'])
  } finally {
    await db.close()
  }
})

it('gộp Lượt ở ngắn hạn vào Khách hàng (0116): quy đổi 1–1, bỏ trùng, không ai mất quyền', async () => {
  const db = new PGlite()
  try {
    await migrateUntil(db, '0115_dong_trung_cung_luot_khoa_ngoai')

    const [onlyStay, viewer, both, other] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
    for (const id of [onlyStay, viewer, both, other]) {
      await db.query('insert into user_profiles (id, email, full_name) values ($1, $2, $3)', [
        id,
        `${id}@example.com`,
        'Nhân viên',
      ])
    }
    const grant = (id: string, permission: string) =>
      db.query('insert into user_permissions (user_id, permission) values ($1, $2)', [id, permission])
    for (const p of ['short_term_guests', 'short_term_guests_delete', 'housekeeping']) await grant(onlyStay, p)
    await grant(viewer, 'short_term_guests_view')
    for (const p of ['tenants', 'short_term_guests', 'short_term_guests_delete', 'contracts']) await grant(both, p)
    await grant(other, 'meters')
    await db.query('insert into roles (name, permissions) values ($1, $2), ($3, $4)', [
      'Lễ tân ngắn hạn',
      ['short_term_guests', 'short_term_guests_delete', 'housekeeping', 'short_term_cash'],
      'Lễ tân kép',
      ['tenants', 'short_term_guests', 'short_term_guests_view'],
    ])

    await migrateUntil(db, '0116_gop_quyen_luot_o_vao_khach_hang')

    const permissionsOf = async (id: string) =>
      (await db.query<{ permission: string }>('select permission from user_permissions where user_id = $1', [id])).rows
        .map((r) => r.permission)
        .sort()
    expect(await permissionsOf(onlyStay)).toEqual(['housekeeping', 'tenants', 'tenants_delete'])
    expect(await permissionsOf(viewer)).toEqual(['tenants_view'])
    expect(await permissionsOf(both)).toEqual(['contracts', 'tenants', 'tenants_delete'])
    expect(await permissionsOf(other)).toEqual(['meters'])

    const { rows: roles } = await db.query<{ name: string; permissions: string[] }>(
      "select name, permissions from roles where name <> 'Admin'",
    )
    const byName = new Map(roles.map((r) => [r.name, [...r.permissions].sort()]))
    expect(byName.get('Lễ tân ngắn hạn')).toEqual(['housekeeping', 'short_term_cash', 'tenants', 'tenants_delete'])
    expect(byName.get('Lễ tân kép')).toEqual(['tenants', 'tenants_view'])
    const { rows: admin } = await db.query<{ permissions: string[] }>(
      "select permissions from roles where name = 'Admin'",
    )
    expect(admin.flatMap((r) => r.permissions).some((p) => p.startsWith('short_term_guests'))).toBe(false)

    // ràng buộc mới không còn nhận tên cũ
    await expect(grant(other, 'short_term_guests')).rejects.toThrow()
  } finally {
    await db.close()
  }
})
