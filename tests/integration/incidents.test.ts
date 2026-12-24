import '@/modules/registrations'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  assets,
  facilities,
  incidentPlaces,
  incidents,
  leases,
  oneOffCharges,
  rooms,
  tenants,
  userFacilities,
  userPermissions,
  userProfiles,
} from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { addDays, dayVN, todayVN } from '@/domain/dates'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { assetHistory } from '@/modules/assets/server/assets/service'
import {
  createIncident,
  deleteIncident,
  incidentsForAsset,
  listIncidents,
  listIncidentLinks,
  listIncidentPlaces,
  setIncidentPlaceDone,
  getIncidentPeek,
  setIncidentStatus,
  updateIncident,
} from '@/modules/leasing/server/incidents/service'
import { createTestDb } from '../helpers/db'

// Chỉ người có tên trong sự cố mới xem, sửa được: mặc định mọi ca đóng vai người thực hiện này.
const workerId = crypto.randomUUID()
const mine = () => ({ assigneeIds: [workerId] })

const context = (permissions: Permission[], facilityId: string, userId: string = workerId): AccessContext => ({
  userId,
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
    await db.insert(userProfiles).values({ id: workerId, email: 'w@example.com', fullName: 'Kỹ thuật' })
    await db.insert(userFacilities).values({ userId: workerId, facilityId })
    await db.insert(userPermissions).values({ userId: workerId, permission: 'incidents' })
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
    const inc = await createIncident(db, context(['incidents'], facilityId), { ...mine(), roomId, title: 'Hỏng đèn' })
    const viewer = context(['incidents_view'], facilityId)
    await expect(listIncidentLinks(db, viewer, inc.id)).resolves.toEqual([])
    await expect(getIncidentPeek(db, viewer, inc.id)).resolves.toMatchObject({ canEdit: false, canDelete: false })
    await expect(listIncidentLinks(db, context(['incidents_view'], crypto.randomUUID()), inc.id)).rejects.toThrow(
      NotFoundError,
    )
  })

  it('xong có chi phí không tự tạo phí phạt cho khách; vẫn bổ sung được chi phí', async () => {
    const ctx = context(['incidents'], facilityId)
    const inc = await createIncident(db, ctx, { ...mine(), roomId, title: 'Hỏng khoá', cost: 350000 })
    await setIncidentStatus(db, ctx, inc.id, 'in_progress')
    const done = await setIncidentStatus(db, ctx, inc.id, 'done')
    const charges = await db.select().from(oneOffCharges).where(eq(oneOffCharges.leaseId, leaseId))
    expect(charges).toHaveLength(0)
    expect(done.chargedOneOffId).toBeNull()
    await expect(updateIncident(db, ctx, inc.id, { cost: 400000 })).resolves.toMatchObject({ cost: 400000 })
  })
  it('đã tính phí cho khách thì không sửa chi phí', async () => {
    const ctx = context(['incidents'], facilityId)
    const inc = await createIncident(db, ctx, { ...mine(), roomId, title: 'Vỡ kính', cost: 200000 })
    await db.update(incidents).set({ chargedOneOffId: crypto.randomUUID() }).where(eq(incidents.id, inc.id))
    await expect(updateIncident(db, ctx, inc.id, { cost: 1 })).rejects.toThrow('đã tính phí cho khách')
  })
  it('sự cố mới ở ngay đang xử lý, hoàn tất được luôn', async () => {
    const ctx = context(['incidents'], facilityId)
    const inc = await createIncident(db, ctx, { ...mine(), roomId, title: 'Sửa ngay' })
    expect(inc.status).toBe('in_progress')
    const done = await setIncidentStatus(db, ctx, inc.id, 'done')
    expect(done.status).toBe('done')
  })

  it('ngày báo: bỏ trống là hôm nay, chọn ngày cũ thì lưu ngày đó và sửa lại được', async () => {
    const ctx = context(['incidents'], facilityId)
    const today = todayVN()
    const added = await createIncident(db, ctx, { ...mine(), roomId, title: 'Hôm nay' })
    expect(todayVN(added.createdAt)).toBe(today)

    const past = addDays(today, -5)
    const old = await createIncident(db, ctx, { ...mine(), roomId, title: 'Báo bù', reportedOn: past })
    expect(dayVN(old.createdAt)).toBe(past)

    const earlier = addDays(today, -9)
    const edited = await updateIncident(db, ctx, old.id, { reportedOn: earlier })
    expect(todayVN(edited.createdAt)).toBe(earlier)
    // Không gửi ngày thì giữ nguyên
    const kept = await updateIncident(db, ctx, old.id, { title: 'Báo bù 2' })
    expect(todayVN(kept.createdAt)).toBe(earlier)
  })

  it('một sự cố nhiều vị trí trong cùng toà, tick xong từng vị trí', async () => {
    const ctx = context(['incidents'], facilityId)
    const [r2] = await db.insert(rooms).values({ facilityId, code: '302' }).returning()
    const inc = await createIncident(db, ctx, {
      ...mine(),
      title: 'Dột trần',
      facilityId,
      places: [{ roomId }, { roomId: r2.id }, { area: 'Hành lang' }, { roomId }, { area: '  ' }],
    })
    // Vị trí đầu chép sang cột cũ; trùng và trống bị bỏ
    expect(inc.roomId).toBe(roomId)
    const places = (await listIncidentPlaces(db, [inc.id])).get(inc.id) ?? []
    expect(places.map((p) => p.label)).toEqual(['Phòng 301', 'Phòng 302', 'Hành lang'])
    expect(places.every((p) => !p.done)).toBe(true)
    // Lọc theo phòng thấy cả phòng không phải vị trí đầu
    expect((await listIncidents(db, ctx, { roomId: r2.id })).map((i) => i.id)).toEqual([inc.id])

    const ticked = await setIncidentPlaceDone(db, ctx, { placeId: places[1].id, done: true })
    expect(ticked).toMatchObject({ label: 'Phòng 302', done: true })
    const after = (await listIncidentPlaces(db, [inc.id])).get(inc.id) ?? []
    expect(after.map((p) => p.done)).toEqual([false, true, false])
    // Sửa danh sách vị trí giữ nguyên trạng thái xong của vị trí còn lại
    await updateIncident(db, ctx, inc.id, { places: [{ roomId: r2.id }, { area: 'Sân thượng' }] })
    const edited = (await listIncidentPlaces(db, [inc.id])).get(inc.id) ?? []
    expect(edited.map((p) => [p.label, p.done])).toEqual([
      ['Phòng 302', true],
      ['Sân thượng', false],
    ])
    expect((await db.select().from(incidents).where(eq(incidents.id, inc.id)))[0].roomId).toBe(r2.id)
    await setIncidentPlaceDone(db, ctx, { placeId: edited[1].id, done: true })
    await setIncidentPlaceDone(db, ctx, { placeId: edited[1].id, done: false })
    expect((await listIncidentPlaces(db, [inc.id])).get(inc.id)?.[1].done).toBe(false)
  })

  it('hoàn thành sự cố thì mọi vị trí chưa tick tự xong, mở lại thì giữ tick', async () => {
    const ctx = context(['incidents'], facilityId)
    const [r2] = await db.insert(rooms).values({ facilityId, code: '302' }).returning()
    const inc = await createIncident(db, ctx, {
      ...mine(),
      title: 'Nhiều phòng',
      facilityId,
      places: [{ roomId }, { roomId: r2.id }],
    })
    const [first] = (await listIncidentPlaces(db, [inc.id])).get(inc.id) ?? []
    await setIncidentPlaceDone(db, ctx, { placeId: first.id, done: true })
    await setIncidentStatus(db, ctx, inc.id, 'done')
    expect(((await listIncidentPlaces(db, [inc.id])).get(inc.id) ?? []).map((p) => p.done)).toEqual([true, true])
    await setIncidentStatus(db, ctx, inc.id, 'in_progress')
    expect(((await listIncidentPlaces(db, [inc.id])).get(inc.id) ?? []).map((p) => p.done)).toEqual([true, true])
  })

  it('vị trí phải thuộc toà của sự cố và người không đủ quyền không tick được', async () => {
    const ctx = context(['incidents'], facilityId)
    const [other] = await db.insert(facilities).values({ code: 'Q7', name: 'Quận 7' }).returning()
    const [far] = await db.insert(rooms).values({ facilityId: other.id, code: '901' }).returning()
    await expect(
      createIncident(db, ctx, { ...mine(), title: 'X', facilityId, places: [{ roomId: far.id }] }),
    ).rejects.toThrow(ValidationError)
    const inc = await createIncident(db, ctx, { ...mine(), title: 'Y', facilityId, places: [{ roomId }] })
    const [p] = (await listIncidentPlaces(db, [inc.id])).get(inc.id) ?? []
    await expect(
      setIncidentPlaceDone(db, context(['incidents_view'], facilityId), { placeId: p.id, done: true }),
    ).rejects.toThrow(ForbiddenError)
    await expect(
      setIncidentPlaceDone(db, context(['incidents'], crypto.randomUUID()), { placeId: p.id, done: true }),
    ).rejects.toThrow(NotFoundError)
  })

  it('sự cố cũ gắn một phòng hoặc khu chung vẫn có một vị trí, đổi phòng thì vị trí đổi theo', async () => {
    const ctx = context(['incidents'], facilityId)
    const inc = await createIncident(db, ctx, { ...mine(), roomId, title: 'Hỏng đèn' })
    expect((await listIncidentPlaces(db, [inc.id])).get(inc.id)?.map((p) => p.label)).toEqual(['Phòng 301'])
    await updateIncident(db, ctx, inc.id, { roomId: null, locationArea: 'Hầm xe' })
    expect((await listIncidentPlaces(db, [inc.id])).get(inc.id)?.map((p) => p.label)).toEqual(['Hầm xe'])
    await db.delete(incidents).where(eq(incidents.id, inc.id))
    expect(await db.select().from(incidentPlaces).where(eq(incidentPlaces.incidentId, inc.id))).toEqual([])
  })

  it('ngày báo ở tương lai hoặc không có thật bị từ chối', async () => {
    const ctx = context(['incidents'], facilityId)
    await expect(
      createIncident(db, ctx, { ...mine(), roomId, title: 'X', reportedOn: addDays(todayVN(), 1) }),
    ).rejects.toThrow(ValidationError)
    await expect(createIncident(db, ctx, { ...mine(), roomId, title: 'X', reportedOn: '2026-02-31' })).rejects.toThrow(
      ValidationError,
    )
    const inc = await createIncident(db, ctx, { ...mine(), roomId, title: 'Y' })
    await expect(updateIncident(db, ctx, inc.id, { reportedOn: addDays(todayVN(), 2) })).rejects.toThrow(
      ValidationError,
    )
  })

  it('không có tên thì không thấy, kể cả người báo và quản trị viên', async () => {
    const reporter = context(['incidents'], facilityId, crypto.randomUUID())
    const inc = await createIncident(db, reporter, { ...mine(), roomId, title: 'Kín' })
    const admin = { ...context(['incidents'], facilityId, crypto.randomUUID()), isAdmin: true }
    for (const other of [reporter, admin]) {
      expect(await listIncidents(db, other, {})).toHaveLength(0)
      await expect(getIncidentPeek(db, other, inc.id)).rejects.toThrow(NotFoundError)
      await expect(updateIncident(db, other, inc.id, { title: 'Đổi' })).rejects.toThrow(NotFoundError)
    }
  })

  it('người theo dõi chỉ xem; phải có người thực hiện và người được chọn phải có quyền Sự cố', async () => {
    const followerId = crypto.randomUUID()
    await db.insert(userProfiles).values({ id: followerId, email: 'f@example.com', fullName: 'Theo dõi' })
    await db.insert(userFacilities).values({ userId: followerId, facilityId })
    await db.insert(userPermissions).values({ userId: followerId, permission: 'incidents' })
    const inc = await createIncident(db, context(['incidents'], facilityId), {
      ...mine(),
      followerIds: [followerId],
      roomId,
      title: 'Theo dõi',
    })
    const follower = context(['incidents'], facilityId, followerId)
    await expect(getIncidentPeek(db, follower, inc.id)).resolves.toMatchObject({ canEdit: false, canDelete: false })
    await expect(setIncidentStatus(db, follower, inc.id, 'done')).rejects.toThrow(ForbiddenError)
    const ctx = context(['incidents'], facilityId)
    await expect(createIncident(db, ctx, { roomId, title: 'Không ai', assigneeIds: [] })).rejects.toThrow(
      ValidationError,
    )
    await expect(
      createIncident(db, ctx, { roomId, title: 'Người lạ', assigneeIds: [crypto.randomUUID()] }),
    ).rejects.toThrow('chưa có quyền Sự cố')
  })

  it('đã tính phí cho khách thì chỉ quản trị viên có tên trong sự cố xoá được', async () => {
    const ctx = context(['incidents'], facilityId)
    const inc = await createIncident(db, ctx, { ...mine(), roomId, title: 'Đã tính phí' })
    await db.update(incidents).set({ chargedOneOffId: crypto.randomUUID() }).where(eq(incidents.id, inc.id))
    await expect(deleteIncident(db, ctx, inc.id)).rejects.toThrow('chỉ quản trị viên xoá được')
    await deleteIncident(db, { ...ctx, isAdmin: true }, inc.id)
    expect(await db.select().from(incidents).where(eq(incidents.id, inc.id))).toHaveLength(0)
  })

  it('lọc sự cố theo phòng', async () => {
    const ctx = context(['incidents'], facilityId)
    const [other] = await db.insert(rooms).values({ facilityId, code: '302' }).returning()
    await createIncident(db, ctx, { ...mine(), roomId, title: 'Hỏng khoá' })
    await createIncident(db, ctx, { ...mine(), roomId: other.id, title: 'Bóng đèn' })
    const list = await listIncidents(db, ctx, { roomId })
    expect(list.map((i) => i.title)).toEqual(['Hỏng khoá'])
  })
  it('sự cố không do khách thì không sinh phí', async () => {
    const ctx = context(['incidents'], facilityId)
    const inc = await createIncident(db, ctx, { ...mine(), roomId, title: 'Bóng đèn', cost: 50000 })
    await setIncidentStatus(db, ctx, inc.id, 'done')
    expect(await db.select().from(oneOffCharges)).toHaveLength(0)
  })
  it('incidentsForAsset của tài sản gắn sự cố có sự cố này, assetHistory không còn trả sự cố', async () => {
    const ctx = context(['incidents', 'assets'], facilityId)
    const inc = await createIncident(db, ctx, { ...mine(), assetId, title: 'Máy lạnh không mát' })
    expect(inc.roomId).toBe(roomId)
    expect(await incidentsForAsset(db, ctx, assetId)).toEqual([expect.objectContaining({ id: inc.id })])
    expect(Object.keys(await assetHistory(db, ctx, assetId)).sort()).toEqual(['handovers', 'moves'])
  })
  it('cơ sở khác → NotFoundError; thiếu quyền incidents → ForbiddenError', async () => {
    const inc = await createIncident(db, context(['incidents'], facilityId), { ...mine(), roomId, title: 'x' })
    const [other] = await db.insert(facilities).values({ code: 'BT', name: 'B' }).returning()
    await expect(setIncidentStatus(db, context(['incidents'], other.id), inc.id, 'done')).rejects.toThrow(NotFoundError)
    await expect(listIncidents(db, context(['meters'], facilityId))).rejects.toThrow(ForbiddenError)
    expect(await listIncidents(db, context(['incidents'], other.id))).toHaveLength(0)
  })

  it('lưu vị trí khu chung, bỏ khi gắn phòng', async () => {
    const ctx = context(['incidents'], facilityId)
    const row = await createIncident(db, ctx, { ...mine(), facilityId, title: 'Đèn hỏng', locationArea: 'Tầng 3' })
    expect(row.locationArea).toBe('Tầng 3')
    expect((await getIncidentPeek(db, ctx, row.id)).locationArea).toBe('Tầng 3')
    // Sửa trường khác không làm mất vị trí.
    expect((await updateIncident(db, ctx, row.id, { title: 'Đèn hành lang hỏng' })).locationArea).toBe('Tầng 3')
    expect((await updateIncident(db, ctx, row.id, { roomId })).locationArea).toBe('')
  })
})
