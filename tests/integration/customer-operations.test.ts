import '@/modules/registrations'
import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { facilities, housekeepingTasks, rooms, shortTermGuestCredits, tenants, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { createGuestCredit } from '@/modules/short-term/server/cash-fund/guest-credits'
import {
  createManualHousekeepingTask,
  generateAutoHousekeepingTasks,
  listCustomerCleaningVisits,
  listHousekeepingMonth,
} from '@/modules/short-term/server/housekeeping/service'
import { mergeCustomers, revertMerge } from '@/modules/tenants/server/customers/review'
import { deleteTenants } from '@/modules/tenants/server/tenants/service'
import { createTestDb } from '../helpers/db'

const admin: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'a@x.com',
  fullName: 'A',
  permissions: new Set(['settings']),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('P09C.3 · dọn phòng và tiền dư nối thẳng vào mã khách', () => {
  let db: DB
  let facilityId: string
  let roomId: string
  let tenant: typeof tenants.$inferSelect

  const newTenant = async (fullName: string, home = facilityId) =>
    (
      await db
        .insert(tenants)
        .values({
          kind: 'foreign',
          profileStatus: 'needs_info',
          homeFacilityId: home,
          fullName,
          contactChannel: 'zalo',
          contactHandle: `@${fullName}`,
        })
        .returning()
    )[0]

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: admin.userId, email: admin.email, fullName: admin.fullName })
    facilityId = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    roomId = (await db.insert(rooms).values({ facilityId, code: '204' }).returning())[0].id
    tenant = await newTenant('Kim')
  })

  const auto = (over: Record<string, unknown> = {}) =>
    generateAutoHousekeepingTasks(db, admin, {
      facilityId,
      roomId,
      tenantId: tenant.id,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-15',
      ...over,
    })

  it('lịch tự động gắn mã khách, hiện tên và Zalo của khách; chạy lại không tạo trùng ngày', async () => {
    const first = await auto()
    expect(first.every((t) => t.tenantId === tenant.id && t.stayId === null)).toBe(true)
    const month = await listHousekeepingMonth(db, admin, { month: '2026-11', today: '2026-11-01' })
    expect(month.tasks[0]).toMatchObject({
      tenantId: tenant.id,
      guestName: 'Kim',
      contactChannel: 'zalo',
      contactHandle: '@Kim',
    })
    await expect(auto()).rejects.toThrow(ValidationError)
    const more = await auto({ checkOutDate: '2026-11-25' })
    const dates = (await db.select().from(housekeepingTasks)).map((t) => t.scheduledDate)
    expect(new Set(dates).size).toBe(dates.length)
    expect(more.length).toBeGreaterThan(0)
  })

  it('lượt thêm tay gắn mã khách; khách ngoài phạm vi người nhập thì báo lỗi ở ô khách', async () => {
    const task = await createManualHousekeepingTask(db, admin, {
      facilityId,
      roomId,
      tenantId: tenant.id,
      scheduledDate: '2026-11-03',
    })
    expect(task.tenantId).toBe(tenant.id)
    const [other] = await db.insert(facilities).values({ code: 'B', name: 'B' }).returning()
    const outside = await newTenant('Lee', other.id)
    const staff: AccessContext = {
      ...admin,
      isAdmin: false,
      permissions: new Set(['housekeeping', 'tenants']),
      facilityIds: new Set([facilityId]),
    }
    await expect(
      createManualHousekeepingTask(db, staff, {
        facilityId,
        roomId,
        tenantId: outside.id,
        scheduledDate: '2026-11-04',
      }),
    ).rejects.toMatchObject({ fieldErrors: { tenantId: expect.any(String) } })
  })

  it('hồ sơ khách thấy các buổi dọn gắn tên khách, mới nhất trước, chỉ cơ sở mình được xem', async () => {
    await auto()
    const visits = await listCustomerCleaningVisits(db, admin, tenant.id)
    expect(visits.map((v) => v.scheduledDate)).toEqual(['2026-11-13', '2026-11-09', '2026-11-05'])
    expect(visits[0]).toMatchObject({ roomCode: '204', facilityName: 'A' })
    const elsewhere: AccessContext = {
      ...admin,
      isAdmin: false,
      permissions: new Set(['housekeeping']),
      facilityIds: new Set([crypto.randomUUID()]),
    }
    expect(await listCustomerCleaningVisits(db, elsewhere, tenant.id)).toEqual([])
    expect(await listCustomerCleaningVisits(db, { ...elsewhere, permissions: new Set() }, tenant.id)).toEqual([])
  })

  const credit = () =>
    createGuestCredit(db, admin, {
      tenantId: tenant.id,
      guestName: 'Kim',
      source: 'bank_transfer',
      originalAmount: 300_000,
      occurredOn: '2026-11-02',
    })

  it('tiền dư ghi theo mã khách; không xoá được hồ sơ đang giữ tiền dư hoặc lịch dọn', async () => {
    expect((await credit()).tenantId).toBe(tenant.id)
    await expect(deleteTenants(db, admin, [tenant.id])).rejects.toThrow(ValidationError)
    const second = await newTenant('Park')
    await createManualHousekeepingTask(db, admin, {
      facilityId,
      roomId,
      tenantId: second.id,
      scheduledDate: '2026-11-05',
    })
    await expect(deleteTenants(db, admin, [second.id])).rejects.toThrow(ValidationError)
  })

  it('gộp hồ sơ chuyển lịch dọn và tiền dư sang hồ sơ giữ lại, hoàn tác trả lại', async () => {
    const c = await credit()
    const [task] = await auto({ checkOutDate: '2026-11-08' })
    const keep = await newTenant('Kim Minji')
    const merge = await mergeCustomers(db, admin, { fromTenantId: tenant.id, toTenantId: keep.id, note: 'một người' })
    const owner = async () => ({
      credit: (await db.select().from(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, c.id)))[0].tenantId,
      task: (await db.select().from(housekeepingTasks).where(eq(housekeepingTasks.id, task.id)))[0].tenantId,
    })
    expect(await owner()).toEqual({ credit: keep.id, task: keep.id })
    await revertMerge(db, admin, merge.id)
    expect(await owner()).toEqual({ credit: tenant.id, task: tenant.id })
  })
})
