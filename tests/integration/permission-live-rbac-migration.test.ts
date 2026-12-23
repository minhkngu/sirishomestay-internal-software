import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { drizzle } from 'drizzle-orm/pglite'
import { expect, it } from 'vitest'
import * as schema from '@/db'
import { loadAccessContext } from '@/modules/platform/server/load-context'
import { migrateUntil } from '../helpers/db'

type Row = Record<string, unknown>

async function addUser(db: PGlite, perms: string[], roleId: string | null = null): Promise<string> {
  const id = randomUUID()
  await db.query('insert into user_profiles (id, email, full_name, role_id) values ($1, $2, $3, $4)', [
    id,
    `${id}@example.com`,
    'Nhân viên',
    roleId,
  ])
  for (const permission of perms) {
    await db.query('insert into user_permissions (user_id, permission) values ($1, $2)', [id, permission])
  }
  return id
}

const permsOf = async (db: PGlite, id: string) =>
  (await db.query<{ permission: string }>('select permission from user_permissions where user_id = $1', [id])).rows
    .map((r) => r.permission)
    .sort()

async function addRole(db: PGlite, name: string, permissions: string[]): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    'insert into roles (name, permissions) values ($1, $2) returning id',
    [name, permissions],
  )
  return rows[0].id
}

const setApprovers = (db: PGlite, key: string, userIds: string[]) =>
  db.query('insert into app_settings (key, value) values ($1, $2)', [key, JSON.stringify({ userIds })])

it('chuyển vai trò sống chỉ khi đủ quyền, giữ nguyên quyền lẻ và chụp ảnh trước chuyển', async () => {
  const db = new PGlite()
  try {
    await migrateUntil(db, '0108_quyen_tai_chinh_noi_bo')
    const letan = await addRole(db, 'Lễ tân', ['tenants', 'contracts', 'meters'])
    const full = await addUser(db, ['tenants', 'contracts', 'meters'], letan)
    const extra = await addUser(db, ['tenants', 'contracts', 'meters', 'invoices'], letan)
    const trimmed = await addUser(db, ['tenants', 'contracts'], letan) // đã bị rút Chỉ số
    const noRole = await addUser(db, ['tenants'])
    const before = Object.fromEntries(
      await Promise.all([full, extra, trimmed, noRole].map(async (id) => [id, await permsOf(db, id)] as const)),
    )

    await migrateUntil(db, '0110_chuyen_quyen_vai_tro_song')

    const linked = (await db.query<{ user_id: string }>('select user_id from user_roles')).rows.map((r) => r.user_id)
    expect(linked.sort()).toEqual([full, extra].sort())
    expect(linked).not.toContain(trimmed)
    for (const id of [full, extra, trimmed, noRole]) expect(await permsOf(db, id)).toEqual(before[id])
    const { rows: flags } = await db.query<Row>('select all_facilities from user_profiles')
    expect(flags.every((r) => r.all_facilities === false)).toBe(true)

    const { rows: snaps } = await db.query<{ label: string; data: { profiles: Row[]; permissions: Row[] } }>(
      'select label, data from permission_migration_snapshots',
    )
    expect(snaps).toHaveLength(1)
    expect(snaps[0].label).toBe('0110_truoc_chuyen_quyen')
    expect(snaps[0].data.profiles).toHaveLength(4)
    expect(snaps[0].data.permissions).toHaveLength(3 + 4 + 2 + 1)
  } finally {
    await db.close()
  }
})

it('đã chọn người duyệt thì chỉ người được chọn và đủ quyền nền nhận quyền duyệt mới', async () => {
  const db = new PGlite()
  try {
    await migrateUntil(db, '0108_quyen_tai_chinh_noi_bo')
    const chosenCorrection = await addUser(db, ['hr_attendance'])
    const otherCorrection = await addUser(db, ['hr_attendance'])
    const chosenNoBase = await addUser(db, ['tenants']) // được chọn nhưng thiếu Chấm công thì không duyệt được trước đây
    const chosenAdvance = await addUser(db, ['payments_approve'])
    const otherAdvance = await addUser(db, ['payments_approve'])
    const roleAtt = await addRole(db, 'Chấm công', ['hr_attendance'])
    await setApprovers(db, 'attendanceCorrectionApprovers', [chosenCorrection, chosenNoBase])
    await setApprovers(db, 'salaryAdvanceApprovers', [chosenAdvance])

    await migrateUntil(db, '0110_chuyen_quyen_vai_tro_song')

    expect(await permsOf(db, chosenCorrection)).toEqual(['hr_attendance', 'hr_attendance_approve'])
    expect(await permsOf(db, otherCorrection)).toEqual(['hr_attendance'])
    expect(await permsOf(db, chosenNoBase)).toEqual(['tenants'])
    expect(await permsOf(db, chosenAdvance)).toEqual(['hr_advance_approve', 'payments_approve'])
    expect(await permsOf(db, otherAdvance)).toEqual(['payments_approve'])
    const { rows } = await db.query<{ permissions: string[] }>('select permissions from roles where id = $1', [roleAtt])
    expect(rows[0].permissions).toEqual(['hr_attendance'])
  } finally {
    await db.close()
  }
})

it('chưa chọn ai thì mọi người và vai trò có quyền nền đều nhận quyền duyệt mới như trước', async () => {
  const db = new PGlite()
  try {
    await migrateUntil(db, '0108_quyen_tai_chinh_noi_bo')
    const att = await addUser(db, ['hr_attendance'])
    const pay = await addUser(db, ['payments_approve', 'payments_pay'])
    const none = await addUser(db, ['tenants'])
    const roleAtt = await addRole(db, 'Chấm công', ['hr_attendance'])
    const rolePay = await addRole(db, 'Duyệt chi', ['payments_approve'])
    const roleOther = await addRole(db, 'Khác', ['tenants'])
    // Danh sách rỗng cũng là chưa chọn ai.
    await setApprovers(db, 'attendanceCorrectionApprovers', [])

    await migrateUntil(db, '0110_chuyen_quyen_vai_tro_song')

    expect(await permsOf(db, att)).toEqual(['hr_attendance', 'hr_attendance_approve'])
    expect(await permsOf(db, pay)).toEqual(['hr_advance_approve', 'payments_approve', 'payments_pay'])
    expect(await permsOf(db, none)).toEqual(['tenants'])
    const rolePerms = async (id: string) =>
      (await db.query<{ permissions: string[] }>('select permissions from roles where id = $1', [id])).rows[0]
        .permissions
    expect(await rolePerms(roleAtt)).toEqual(['hr_attendance', 'hr_attendance_approve'])
    expect(await rolePerms(rolePay)).toEqual(['payments_approve', 'hr_advance_approve'])
    expect(await rolePerms(roleOther)).toEqual(['tenants'])
  } finally {
    await db.close()
  }
})

it('sau khi bỏ bản sao quyền, quyền hiệu lực không đổi và sửa vai trò tác động đúng người đang mang vai trò', async () => {
  const db = new PGlite()
  try {
    await migrateUntil(db, '0108_quyen_tai_chinh_noi_bo')
    const letan = await addRole(db, 'Lễ tân', ['tenants', 'contracts', 'meters'])
    const full = await addUser(db, ['tenants', 'contracts', 'meters'], letan)
    const extra = await addUser(db, ['tenants', 'contracts', 'meters', 'invoices'], letan)
    const trimmed = await addUser(db, ['tenants', 'contracts'], letan)
    const noRole = await addUser(db, ['tenants'])
    const users = [full, extra, trimmed, noRole]
    const before = Object.fromEntries(await Promise.all(users.map(async (id) => [id, await permsOf(db, id)] as const)))

    await migrateUntil(db, '0111_bo_ban_sao_quyen_cua_vai_tro')
    const orm = drizzle(db, { schema })
    const effective = async (id: string) => [...((await loadAccessContext(orm as never, id))?.permissions ?? [])].sort()

    for (const id of users) expect(await effective(id)).toEqual(before[id])
    // Người gắn vai trò chỉ còn quyền riêng ngoài vai trò; người không gắn giữ nguyên.
    expect(await permsOf(db, full)).toEqual([])
    expect(await permsOf(db, extra)).toEqual(['invoices'])
    expect(await permsOf(db, trimmed)).toEqual(['contracts', 'tenants'])
    expect(await permsOf(db, noRole)).toEqual(['tenants'])
    const sources = (await loadAccessContext(orm as never, extra))?.permissionSources
    expect(sources?.get('meters')).toEqual(['Vai trò Lễ tân'])
    expect(sources?.get('invoices')).toEqual(['Cấp riêng'])

    // Sửa vai trò bỏ Chỉ số: người đang mang vai trò mất Chỉ số, người đã bị rút quyền không bị ảnh hưởng.
    await db.query('update roles set permissions = $1 where id = $2', [['tenants', 'contracts'], letan])
    expect(await effective(full)).toEqual(['contracts', 'tenants'])
    expect(await effective(extra)).toEqual(['contracts', 'invoices', 'tenants'])
    expect(await effective(trimmed)).toEqual(['contracts', 'tenants'])
  } finally {
    await db.close()
  }
})

it('hai vai trò cùng cấp một quyền: gỡ vai trò này vẫn còn nguồn từ vai trò kia', async () => {
  const db = new PGlite()
  try {
    await migrateUntil(db, '0111_bo_ban_sao_quyen_cua_vai_tro')
    const orm = drizzle(db, { schema })
    const a = await addRole(db, 'A', ['tenants', 'meters'])
    const b = await addRole(db, 'B', ['meters', 'invoices'])
    const user = await addUser(db, [])
    await db.query('insert into user_roles (user_id, role_id) values ($1, $2), ($1, $3)', [user, a, b])
    const ctx = await loadAccessContext(orm as never, user)
    expect([...(ctx?.permissions ?? [])].sort()).toEqual(['invoices', 'meters', 'tenants'])
    expect(ctx?.permissionSources?.get('meters')).toEqual(['Vai trò A', 'Vai trò B'])
    await db.query('delete from user_roles where user_id = $1 and role_id = $2', [user, a])
    const after = await loadAccessContext(orm as never, user)
    expect([...(after?.permissions ?? [])].sort()).toEqual(['invoices', 'meters'])
    expect(after?.permissionSources?.get('meters')).toEqual(['Vai trò B'])
  } finally {
    await db.close()
  }
})

it('tất cả cơ sở lấy luôn toà mở sau khi đã gán', async () => {
  const db = new PGlite()
  try {
    await migrateUntil(db, '0111_bo_ban_sao_quyen_cua_vai_tro')
    const orm = drizzle(db, { schema })
    const user = await addUser(db, ['tenants'])
    await db.query("insert into facilities (code, name) values ('TD', 'Thảo Điền')")
    const ctxOf = async () => loadAccessContext(orm as never, user)
    expect([...((await ctxOf())?.facilityIds ?? [])]).toEqual([])
    await db.query('update user_profiles set all_facilities = true where id = $1', [user])
    expect((await ctxOf())?.facilityIds.size).toBe(1)
    await db.query("insert into facilities (code, name) values ('BT', 'Bình Thạnh')")
    const later = await ctxOf()
    expect(later?.facilityIds.size).toBe(2)
    expect(later?.allFacilities).toBe(true)
  } finally {
    await db.close()
  }
})
