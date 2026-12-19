import '@/modules/registrations'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { assets, facilities, incidents, leases, oneOffCharges, rooms, tenants } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { addDays, todayVN } from '@/domain/dates'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { assetHistory } from '@/modules/assets/server/assets/service'
import {
  createIncident,
  incidentsForAsset,
  listIncidents,
  listIncidentLinks,
  getIncidentPeek,
  setIncidentStatus,
  updateIncident,
} from '@/modules/leasing/server/incidents/service'
import { createTestDb } from '../helpers/db'

const context = (permissions: Permission[], facilityId: string): AccessContext => ({
  userId: crypto.randomUUID(),
  email: 't@example.com',
  fullName: 'T',
  permissions: new Set(permissions),
  facilityIds: new Set([facilityId]),
  isAdmin: false,
})
describe('sự cố và sửa chữa', () => {
  let db: DB, facilityId: string, roomId: string, leaseId: string, assetId: string
  beforeEach(async () => {
    db = await createTestDb()
    const [f] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    facilityId = f.id
    const [r] = await db.insert(rooms).values({ facilityId, code: '301' }).returning()
    roomId = r.id
    const [t] = await db
      .insert(tenants)
      .values({
        kind: 'vietnamese',
        homeFacilityId: facilityId,
        fullName: 'Khách',
        phone: '+84901234567',
        idNumber: '012345678901',
      })
      .returning()
    const [l] = await db
      .insert(leases)
      .values({
        code: 'HD1',
        roomId,
        tenantId: t.id,
        startDate: '2026-01-01',
        endDate: '2027-01-01',
        monthlyRent: 9000000,
        depositAmount: 0,
      })
      .returning()
    leaseId = l.id
    const [a] = await db
      .insert(assets)
      .values({ code: 'AC1', name: 'Máy lạnh', locationKind: 'room', locationId: roomId, facilityId })
      .returning()
    assetId = a.id
  })
  it('người chỉ xem đọc được liên kết và popup sự cố trong phạm vi', async () => {
    const inc = await createIncident(db, context(['incidents'], facilityId), { roomId, title: 'Hỏng đèn' })
    const viewer = context(['incidents_view'], facilityId)
    await expect(listIncidentLinks(db, viewer, inc.id)).resolves.toEqual([])
    await expect(getIncidentPeek(db, viewer, inc.id)).resolves.toMatchObject({ canEdit: false, canDelete: false })
    await expect(listIncidentLinks(db, context(['incidents_view'], crypto.randomUUID()), inc.id)).rejects.toThrow(
      NotFoundError,
    )
  })

  it('xong có chi phí không tự tạo phí phạt cho khách; vẫn bổ sung được chi phí', async () => {
    const ctx = context(['incidents'], facilityId)
    const inc = await createIncident(db, ctx, { roomId, title: 'Hỏng khoá', cost: 350000 })
    await setIncidentStatus(db, ctx, inc.id, 'in_progress')
    const done = await setIncidentStatus(db, ctx, inc.id, 'done')
    const charges = await db.select().from(oneOffCharges).where(eq(oneOffCharges.leaseId, leaseId))
    expect(charges).toHaveLength(0)
    expect(done.chargedOneOffId).toBeNull()
    await expect(updateIncident(db, ctx, inc.id, { cost: 400000 })).resolves.toMatchObject({ cost: 400000 })
  })
  it('đã tính phí cho khách thì không sửa chi phí', async () => {
    const ctx = context(['incidents'], facilityId)
    const inc = await createIncident(db, ctx, { roomId, title: 'Vỡ kính', cost: 200000 })
    await db.update(incidents).set({ chargedOneOffId: crypto.randomUUID() }).where(eq(incidents.id, inc.id))
    await expect(updateIncident(db, ctx, inc.id, { cost: 1 })).rejects.toThrow('đã tính phí cho khách')
  })
  it('ngày báo: bỏ trống là hôm nay, chọn ngày cũ thì lưu ngày đó và sửa lại được', async () => {
    const ctx = context(['incidents'], facilityId)
    const today = todayVN()
    const added = await createIncident(db, ctx, { roomId, title: 'Hôm nay' })
    expect(todayVN(added.createdAt)).toBe(today)

    const past = addDays(today, -5)
    const old = await createIncident(db, ctx, { roomId, title: 'Báo bù', reportedOn: past })
    expect(todayVN(old.createdAt)).toBe(past)

    const earlier = addDays(today, -9)
    const edited = await updateIncident(db, ctx, old.id, { reportedOn: earlier })
    expect(todayVN(edited.createdAt)).toBe(earlier)
    // Không gửi ngày thì giữ nguyên
    const kept = await updateIncident(db, ctx, old.id, { title: 'Báo bù 2' })
    expect(todayVN(kept.createdAt)).toBe(earlier)
  })

  it('ngày báo ở tương lai hoặc không có thật bị từ chối', async () => {
    const ctx = context(['incidents'], facilityId)
    await expect(createIncident(db, ctx, { roomId, title: 'X', reportedOn: addDays(todayVN(), 1) })).rejects.toThrow(
      ValidationError,
    )
    await expect(createIncident(db, ctx, { roomId, title: 'X', reportedOn: '2026-02-31' })).rejects.toThrow(
      ValidationError,
    )
    const inc = await createIncident(db, ctx, { roomId, title: 'Y' })
    await expect(updateIncident(db, ctx, inc.id, { reportedOn: addDays(todayVN(), 2) })).rejects.toThrow(
      ValidationError,
    )
  })

  it('lọc sự cố theo phòng', async () => {
    const ctx = context(['incidents'], facilityId)
    const [other] = await db.insert(rooms).values({ facilityId, code: '302' }).returning()
    await createIncident(db, ctx, { roomId, title: 'Hỏng khoá' })
    await createIncident(db, ctx, { roomId: other.id, title: 'Bóng đèn' })
    const list = await listIncidents(db, ctx, { roomId })
    expect(list.map((i) => i.title)).toEqual(['Hỏng khoá'])
  })
  it('sự cố không do khách thì không sinh phí', async () => {
    const ctx = context(['incidents'], facilityId)
    const inc = await createIncident(db, ctx, { roomId, title: 'Bóng đèn', cost: 50000 })
    await setIncidentStatus(db, ctx, inc.id, 'done')
    expect(await db.select().from(oneOffCharges)).toHaveLength(0)
  })
  it('incidentsForAsset của tài sản gắn sự cố có sự cố này, assetHistory không còn trả sự cố', async () => {
    const ctx = context(['incidents', 'assets'], facilityId)
    const inc = await createIncident(db, ctx, { assetId, title: 'Máy lạnh không mát' })
    expect(inc.roomId).toBe(roomId)
    expect(await incidentsForAsset(db, ctx, assetId)).toEqual([expect.objectContaining({ id: inc.id })])
    expect(Object.keys(await assetHistory(db, ctx, assetId)).sort()).toEqual(['handovers', 'moves'])
  })
  it('cơ sở khác → NotFoundError; thiếu quyền incidents → ForbiddenError', async () => {
    const inc = await createIncident(db, context(['incidents'], facilityId), { roomId, title: 'x' })
    const [other] = await db.insert(facilities).values({ code: 'BT', name: 'B' }).returning()
    await expect(setIncidentStatus(db, context(['incidents'], other.id), inc.id, 'done')).rejects.toThrow(NotFoundError)
    await expect(listIncidents(db, context(['meters'], facilityId))).rejects.toThrow(ForbiddenError)
    expect(await listIncidents(db, context(['incidents'], other.id))).toHaveLength(0)
  })

  it('lưu vị trí khu chung, bỏ khi gắn phòng', async () => {
    const ctx = context(['incidents'], facilityId)
    const row = await createIncident(db, ctx, { facilityId, title: 'Đèn hỏng', locationArea: 'Tầng 3' })
    expect(row.locationArea).toBe('Tầng 3')
    expect((await getIncidentPeek(db, ctx, row.id)).locationArea).toBe('Tầng 3')
    // Sửa trường khác không làm mất vị trí.
    expect((await updateIncident(db, ctx, row.id, { title: 'Đèn hành lang hỏng' })).locationArea).toBe('Tầng 3')
    expect((await updateIncident(db, ctx, row.id, { roomId })).locationArea).toBe('')
  })
})
