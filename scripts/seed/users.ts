import { eq } from 'drizzle-orm'
import { roles, userFacilities, userPermissions, userProfiles } from '@/db'
import type { Permission } from '@/domain/access'
import type { SeedModule } from './types'

const USERS: { email: string; name: string; facilities: string[] | 'none'; perms: Permission[]; isAdmin?: boolean }[] =
  [
    {
      email: 'admin@siris.demo',
      name: 'Admin',
      facilities: 'none',
      isAdmin: true,
      perms: ['users', 'templates', 'import', 'settings', 'audit'],
    },
    {
      email: 'lan@siris.demo',
      name: 'Lan — Quản lý Thảo Điền',
      facilities: ['TD'],
      perms: ['tenants', 'contracts', 'invoices', 'cashbook'],
    },
    { email: 'minh@siris.demo', name: 'Minh — Kế toán', facilities: ['TD', 'BT'], perms: ['invoices', 'cashbook'] },
    {
      email: 'hung@siris.demo',
      name: 'Hùng — Kỹ thuật Bình Thạnh',
      facilities: ['BT'],
      perms: ['meters', 'assets', 'incidents', 'contacts', 'maintenance'],
    },
    {
      email: 'vy@siris.demo',
      name: 'Vy — Lễ tân Thảo Điền',
      facilities: ['TD'],
      perms: ['tenants', 'contracts', 'meters'],
    },
  ]

export const userSeed: SeedModule = {
  name: 'users',
  async isSeeded({ db }) {
    return (
      (await db.select({ id: userProfiles.id }).from(userProfiles).where(eq(userProfiles.isDemo, true)).limit(1))
        .length > 0
    )
  },
  async run({ db, auth, password, state }) {
    // Vai trò mẫu; chạy lại không tạo trùng
    await db
      .insert(roles)
      .values([
        { name: 'Kế toán', permissions: ['invoices', 'cashbook', 'meters'] },
        { name: 'Lễ tân ngắn hạn', permissions: ['short_term_guests', 'housekeeping', 'short_term_cash'] },
      ])
      .onConflictDoNothing({ target: roles.name })
    for (const u of USERS) {
      const id = await auth.createUser(u.email, password)
      state.userIds[u.email] = id
      await db
        .insert(userProfiles)
        .values({ id, email: u.email, fullName: u.name, isDemo: true, isAdmin: u.isAdmin ?? false })
      await db.insert(userPermissions).values(u.perms.map((permission) => ({ userId: id, permission })))
      if (u.facilities !== 'none') {
        await db
          .insert(userFacilities)
          .values(u.facilities.map((code) => ({ userId: id, facilityId: state.facilityIds[code] })))
      }
    }
  },
}
