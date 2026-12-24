import { describe, it, expect, beforeEach } from 'vitest'
import { facilities, leases, meterReadings, meters, rooms } from '@/db'
import { createTenant } from '@/modules/tenants/server/tenants/service'
import { updateSettings } from '@/modules/platform/server/settings/service'
import { getDashboard, getExpiringVisas } from '@/modules/dashboard/server/dashboard/service'
import type { AccessContext, Permission } from '@/domain/access'
import { createTestDb } from '../helpers/db'
import type { DB } from '@/db/client'

function ctxOf(perms: Permission[], facilityIds: string[] = [], isAdmin = false): AccessContext {
  return {
    userId: crypto.randomUUID(),
    email: 'a@x.com',
    fullName: 'A',
    permissions: new Set(perms),
    facilityIds: new Set(facilityIds),
    isAdmin,
  }
}
const TODAY = '2026-11-16'

describe('getExpiringVisas', () => {
  let db: DB
  let fa: string
  let fb: string
  let admin: AccessContext
  let n = 0
  const add = async (
    visaExpiry: string | null,
    over: Record<string, unknown> = {},
    opts: { withLease?: boolean; facilityId?: string } = {},
  ) => {
    n++
    const fid = opts.facilityId ?? (over.homeFacilityId as string | undefined) ?? fa
    const tenant = await createTenant(db, admin, {
      kind: 'foreign',
      homeFacilityId: fid,
      fullName: `Khách ${visaExpiry}`,
      phone: `+1415555${String(n).padStart(4, '0')}`,
      passportNumber: `P${n}`,
      visaExpiry,
      ...over,
    })
    if (opts.withLease !== false) {
      const [room] = await db
        .insert(rooms)
        .values({ facilityId: fid, code: `R${n}` })
        .returning()
      await db.insert(leases).values({
        code: `HD-${n}`,
        roomId: room.id,
        tenantId: tenant.id,
        startDate: '2026-01-01',
        endDate: '2027-01-01',
        monthlyRent: 100,
        depositAmount: 0,
      })
    }
    return tenant
  }
  beforeEach(async () => {
    db = await createTestDb()
    n = 0
    fa = (await db.insert(facilities).values({ code: 'A', name: 'Cơ sở A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'Cơ sở B' }).returning())[0].id
    admin = ctxOf([], [], true)
  })

  it('gồm hôm nay, đã hết hạn và đúng ngày thứ 30; loại ngày thứ 31; sắp xếp tăng dần', async () => {
    await add('2026-12-17')
    await add('2026-12-16')
    await add('2026-11-16')
    await add('2026-11-10')
    const r = await getExpiringVisas(db, admin, TODAY)
    expect(r.map((x) => [x.visaExpiry, x.daysLeft])).toEqual([
      ['2026-11-10', -6],
      ['2026-11-16', 0],
      ['2026-12-16', 30],
    ])
    expect(r[0]).toMatchObject({ facilityName: 'Cơ sở A', name: 'Khách 2026-11-10' })
  })

  it('bỏ qua khách không có visa hoặc không phải khách nước ngoài', async () => {
    await add(null)
    await createTenant(db, admin, {
      kind: 'vietnamese',
      homeFacilityId: fa,
      fullName: 'VN',
      phone: '0901234567',
      idNumber: '012345678901',
    })
    expect(await getExpiringVisas(db, admin, TODAY)).toEqual([])
  })

  it('người không có tenants_contracts → []', async () => {
    await add('2026-11-16')
    expect(await getExpiringVisas(db, ctxOf(['invoices'], [fa]), TODAY)).toEqual([])
  })

  it('người chỉ cơ sở A không thấy khách cơ sở B', async () => {
    await add('2026-11-16')
    await add('2026-11-17', { homeFacilityId: fb })
    const r = await getExpiringVisas(db, ctxOf(['tenants', 'contracts'], [fa]), TODAY)
    expect(r.map((x) => x.visaExpiry)).toEqual(['2026-11-16'])
  })

  it('đổi ngưỡng thành 60 ngày thì 2027-01-10 xuất hiện', async () => {
    await add('2027-01-10')
    expect(await getExpiringVisas(db, admin, TODAY)).toEqual([])
    await updateSettings(db, admin, { visaWarningDays: 60 })
    expect((await getExpiringVisas(db, admin, TODAY)).map((x) => x.visaExpiry)).toEqual(['2027-01-10'])
  })

  it('mặc định "hôm nay" tính theo giờ Việt Nam', async () => {
    // 2026-11-15T23:30Z = 06:30 ngày 2026-11-16 giờ VN
    const r = await getExpiringVisas(db, admin, undefined, new Date('2026-11-15T23:30:00Z'))
    expect(r).toEqual([])
    await add('2026-11-16')
    expect((await getExpiringVisas(db, admin, undefined, new Date('2026-11-15T23:30:00Z')))[0].daysLeft).toBe(0)
  })

  it('bỏ qua khách không có hợp đồng thuê hiệu lực (chưa ở hoặc đã trả phòng)', async () => {
    await add('2026-11-16', {}, { withLease: false })
    expect(await getExpiringVisas(db, admin, TODAY)).toEqual([])
  })
})

describe('getDashboard', () => {
  it('gom nhắc việc theo quyền và cơ sở; số liệu phòng và công nợ quá hạn', async () => {
    const { rooms, tenants, leases, invoices, invoiceLines, payments, incidentMembers, incidents } =
      await import('@/db')
    const { getDashboard } = await import('@/modules/dashboard/server/dashboard/service')
    const db = await createTestDb()
    const [fa, fb] = await db
      .insert(facilities)
      .values([
        { code: 'A', name: 'A' },
        { code: 'B', name: 'B' },
      ])
      .returning()
    const [ra, rb] = await db
      .insert(rooms)
      .values([
        { facilityId: fa.id, code: '1' },
        { facilityId: fa.id, code: '2' },
      ])
      .returning()
    const [t] = await db
      .insert(tenants)
      .values({
        kind: 'vietnamese',
        homeFacilityId: fa.id,
        fullName: 'K',
        phone: '+84901234567',
        idNumber: '012345678901',
      })
      .returning()
    const [l] = await db
      .insert(leases)
      .values({
        code: 'HD',
        roomId: ra.id,
        tenantId: t.id,
        startDate: '2026-01-01',
        endDate: '2027-01-01',
        monthlyRent: 100,
        depositAmount: 0,
      })
      .returning()
    const [inv] = await db
      .insert(invoices)
      .values({
        code: 'A-HD-1',
        leaseId: l.id,
        facilityId: fa.id,
        kind: 'monthly',
        periodStart: '2026-10-01',
        periodEnd: '2026-10-31',
        issueDate: '2026-10-01',
        dueDate: '2026-11-05',
        status: 'approved',
      })
      .returning()
    await db
      .insert(invoiceLines)
      .values({ invoiceId: inv.id, type: 'rent', description: 'r', quantity: 1, unitPrice: 100, amount: 100 })
    await db
      .insert(payments)
      .values({ invoiceId: inv.id, paidOn: '2026-11-06', amount: 30, method: 'cash', receivedBy: crypto.randomUUID() })
    const [incident] = await db
      .insert(incidents)
      .values({ facilityId: fb.id, title: 'x', reportedBy: crypto.randomUUID() })
      .returning()
    void rb
    // Sự cố mở chỉ tính cho người có tên.
    const adminCtx = ctxOf([], [], true)
    await db.insert(incidentMembers).values({ incidentId: incident.id, userId: adminCtx.userId, role: 'assignee' })
    const admin = await getDashboard(db, adminCtx, TODAY)
    expect(admin.stats).toMatchObject({ occupied: 1, vacant: 1, overdueDebt: 70 })
    expect(admin.reminders.map((r) => r.kind)).toEqual(
      expect.arrayContaining(['overdue_invoices', 'open_incidents', 'invoices_not_created']),
    )
    const tech = await getDashboard(db, ctxOf(['incidents'], [fa.id]), TODAY)
    expect(tech.reminders).toEqual([])
  })
})

describe('thẻ Chưa ghi điện nước', () => {
  it('4 phòng đang thuê thiếu chỉ số, xử lý 1 phòng thì thẻ còn 3 và số thẻ bằng số dòng trong danh sách', async () => {
    const db = await createTestDb()
    const admin = ctxOf([], [], true)
    const fid = (await db.insert(facilities).values({ code: 'A', name: 'Cơ sở A' }).returning())[0].id
    const meterIds: string[] = []
    for (let i = 1; i <= 4; i++) {
      const tenant = await createTenant(db, admin, {
        kind: 'foreign',
        homeFacilityId: fid,
        fullName: `Khách ${i}`,
        phone: `+1415777${String(i).padStart(4, '0')}`,
        passportNumber: `M${i}`,
      })
      const [room] = await db
        .insert(rooms)
        .values({ facilityId: fid, code: `M${i}` })
        .returning()
      await db.insert(leases).values({
        code: `HD-M${i}`,
        roomId: room.id,
        tenantId: tenant.id,
        startDate: '2026-01-01',
        endDate: '2027-01-01',
        monthlyRent: 100,
        depositAmount: 0,
      })
      const [meter] = await db
        .insert(meters)
        .values({ roomId: room.id, utility: 'electric', name: 'Điện', installedOn: '2026-01-01' })
        .returning()
      meterIds.push(meter.id)
    }
    const card = async () =>
      (await getDashboard(db, admin, '2026-11-16')).reminders.find((r) => r.kind === 'meters_missing')
    const before = await card()
    expect(before?.count).toBe(4)
    expect(before?.items).toHaveLength(4)

    await db
      .insert(meterReadings)
      .values({ meterId: meterIds[0], period: '2026-11', kind: 'monthly', readOn: '2026-11-15', value: 10 })
    const after = await card()
    expect(after?.count).toBe(3)
    expect(after?.items).toHaveLength(3)
  })
})
