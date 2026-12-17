import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, rooms, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, type AccessContext, type Permission } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { createContact, listContactLinks, listLinksOfContact } from '@/modules/contacts'
import {
  createJob,
  deleteJob,
  deleteLog,
  getJobDetail,
  listDueMaintenance,
  listJobs,
  listMaintenanceForAsset,
  logJobDone,
  setJobActive,
} from '@/modules/maintenance'
import { createAsset } from '@/modules/assets'
import { createTestDb } from '../helpers/db'

const USER = '00000000-0000-4000-8000-000000000031'
const ctxOf = (perms: Permission[], facilityIds: string[]): AccessContext => ({
  userId: USER,
  email: 'u@siris.vn',
  fullName: 'Lan',
  permissions: new Set(perms),
  facilityIds: new Set(facilityIds),
  isAdmin: false,
})

describe('việc bảo trì, vệ sinh định kỳ', () => {
  let db: DB
  let fa: string
  let fb: string
  let room: string
  let roomB: string

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: USER, email: 'u@siris.vn', fullName: 'Lan' })
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'B' }).returning())[0].id
    room = (await db.insert(rooms).values({ facilityId: fa, code: '201' }).returning())[0].id
    roomB = (await db.insert(rooms).values({ facilityId: fb, code: '101' }).returning())[0].id
  })

  const job = (extra: Record<string, unknown> = {}) => ({
    name: 'Vệ sinh máy lạnh',
    facilityId: fa,
    intervalValue: 3,
    intervalUnit: 'month',
    scheduleMode: 'from_completion',
    anchorDate: '2026-12-05',
    ...extra,
  })

  it('tạo việc cả toà và việc theo phòng; phòng sai toà bị từ chối', async () => {
    const ctx = ctxOf(['maintenance'], [fa])
    const whole = await createJob(db, ctx, job())
    const inRoom = await createJob(db, ctx, job({ name: 'Cọ bồn cầu', roomId: room }))
    expect(whole.roomId).toBeNull()
    expect(inRoom.roomId).toBe(room)
    expect(whole.nextDueOn).toBe('2026-12-05')
    await expect(createJob(db, ctx, job({ roomId: roomB }))).rejects.toThrow(ValidationError)
  })

  it('tính từ ngày làm xong: hạn mới là ngày làm cộng chu kỳ', async () => {
    const ctx = ctxOf(['maintenance'], [fa])
    const j = await createJob(db, ctx, job())
    const r = await logJobDone(db, ctx, { jobId: j.id, doneOn: '2026-09-02' })
    expect(r.nextDueOn).toBe('2026-12-02')
  })

  it('lịch cố định giữ lưới khi làm trễ', async () => {
    const ctx = ctxOf(['maintenance'], [fa])
    const j = await createJob(db, ctx, job({ scheduleMode: 'fixed', anchorDate: '2026-03-02' }))
    expect((await logJobDone(db, ctx, { jobId: j.id, doneOn: '2026-03-10' })).nextDueOn).toBe('2026-06-02')
  })

  it('xoá lần ghi cuối đưa hạn về giá trị trước đó', async () => {
    const ctx = ctxOf(['maintenance'], [fa])
    const j = await createJob(db, ctx, job())
    const a = await logJobDone(db, ctx, { jobId: j.id, doneOn: '2026-09-02' })
    const b = await logJobDone(db, ctx, { jobId: j.id, doneOn: '2026-12-02' })
    expect(b.nextDueOn).toBe('2027-03-02')
    await deleteLog(db, ctx, b.logId)
    expect((await listJobs(db, ctx, { tab: 'all' }))[0].nextDueOn).toBe(a.nextDueOn)
  })

  it('người làm bên ngoài hiện ở hồ sơ liên hệ', async () => {
    const ctx = ctxOf(['maintenance', 'contacts'], [fa])
    const tu = await createContact(db, ctx, { name: 'Anh Tư', phone: '0903112233', group: 'aircon' })
    const j = await createJob(db, ctx, job())
    const r = await logJobDone(db, ctx, { jobId: j.id, doneOn: '2026-09-02', contactIds: [tu.id], cost: 350_000 })
    expect((await listContactLinks(db, 'maintenance_log', [r.logId])).get(r.logId)?.[0].id).toBe(tu.id)
    const history = await listLinksOfContact(db, ctx, tu.id)
    expect(history).toHaveLength(1)
    expect(history[0].info?.title).toBe('Vệ sinh máy lạnh')
    const detail = await getJobDetail(db, ctx, j.id)
    expect(detail.logs[0].cost).toBe(350_000)
  })

  it('giá âm bị từ chối', async () => {
    const ctx = ctxOf(['maintenance'], [fa])
    const j = await createJob(db, ctx, job())
    await expect(logJobDone(db, ctx, { jobId: j.id, doneOn: '2026-09-02', cost: -1 })).rejects.toThrow(ValidationError)
  })

  it('việc đến hạn: chỉ quá hạn hoặc trong 7 ngày, bỏ việc đã tắt và cơ sở ngoài quyền', async () => {
    const admin = { ...ctxOf(['maintenance'], []), isAdmin: true }
    const ctx = ctxOf(['maintenance'], [fa])
    await createJob(db, admin, job({ name: 'Quá hạn', anchorDate: '2026-11-20' }))
    await createJob(db, admin, job({ name: 'Sắp tới', anchorDate: '2026-12-03' }))
    await createJob(db, admin, job({ name: 'Còn xa', anchorDate: '2027-03-01' }))
    const off = await createJob(db, admin, job({ name: 'Đã tắt', anchorDate: '2026-11-01' }))
    await setJobActive(db, admin, off.id, false)
    await createJob(db, admin, job({ name: 'Cơ sở khác', facilityId: fb, anchorDate: '2026-11-01' }))
    const due = await listDueMaintenance(db, ctx, { withinDays: 7, today: '2026-11-29' })
    expect(due.map((d) => [d.name, d.status])).toEqual([
      ['Quá hạn', 'overdue'],
      ['Sắp tới', 'soon'],
    ])
  })

  it('thiếu quyền bị chặn; xoá việc cần quyền Xoá', async () => {
    await expect(createJob(db, ctxOf([], [fa]), job())).rejects.toThrow(ForbiddenError)
    const ctx = ctxOf(['maintenance'], [fa])
    const j = await createJob(db, ctx, job())
    await expect(deleteJob(db, ctx, j.id)).rejects.toThrow(ForbiddenError)
    await deleteJob(db, ctxOf(['maintenance', 'maintenance_delete'], [fa]), j.id)
    expect(await listJobs(db, ctx, { tab: 'all' })).toHaveLength(0)
  })

  it('việc định kỳ có người liên hệ phụ trách: gắn khi tạo, sửa lại, hiện ở danh sách và gỡ khi xoá việc', async () => {
    const ctx = ctxOf(['maintenance', 'contacts', 'contacts_delete', 'maintenance_delete'], [fa])
    const tu = await createContact(db, ctx, { name: 'Anh Tư', phone: '0903112233', group: 'electrician' })
    const nam = await createContact(db, ctx, { name: 'Anh Năm', phone: '0903555666', group: 'plumber' })
    const j = await createJob(db, ctx, job({ contactIds: [tu.id] }))
    expect((await listJobs(db, ctx)).find((x) => x.id === j.id)?.contacts.map((c) => c.id)).toEqual([tu.id])
    const { updateJob } = await import('@/modules/maintenance')
    await updateJob(db, ctx, j.id, job({ contactIds: [nam.id] }))
    expect((await getJobDetail(db, ctx, j.id)).job.contacts.map((c) => c.id)).toEqual([nam.id])
    // Không gửi contactIds thì giữ nguyên người liên hệ
    await updateJob(db, ctx, j.id, job({ name: 'Đổi tên' }))
    expect((await getJobDetail(db, ctx, j.id)).job.contacts.map((c) => c.id)).toEqual([nam.id])
    expect((await listLinksOfContact(db, ctx, nam.id)).map((h) => h.info?.title)).toEqual(['Đổi tên'])
    await deleteJob(db, ctx, j.id)
    expect(await listLinksOfContact(db, ctx, nam.id)).toHaveLength(0)
  })

  it('gắn việc bảo trì với thiết bị hạ tầng cùng toà; từ chối thiết bị toà khác', async () => {
    const admin = { ...ctxOf(['maintenance', 'assets'], [fa, fb]), isAdmin: true }
    const elevatorA = await createAsset(db, admin, {
      code: 'TM-01',
      name: 'Thang máy Schindler',
      facilityId: fa,
      location: { kind: 'common', id: fa },
    })
    const elevatorB = await createAsset(db, admin, {
      code: 'TM-02',
      name: 'Thang máy toà B',
      facilityId: fb,
      location: { kind: 'common', id: fb },
    })

    const ctx = ctxOf(['maintenance'], [fa])
    await expect(createJob(db, ctx, job({ name: 'Bảo trì thang máy', assetId: elevatorB.id }))).rejects.toThrow(
      ValidationError,
    )

    const j = await createJob(db, ctx, job({ name: 'Bảo trì thang máy', assetId: elevatorA.id }))
    expect(j.assetId).toBe(elevatorA.id)
    await logJobDone(db, ctx, { jobId: j.id, doneOn: '2026-10-01', cost: 1_200_000 })

    const all = await listJobs(db, ctx, { tab: 'all' })
    expect(all[0].assetLabel).toBe('TM-01 · Thang máy Schindler')

    const forAsset = await listMaintenanceForAsset(db, ctx, elevatorA.id)
    expect(forAsset).toHaveLength(1)
    expect(forAsset[0].id).toBe(j.id)
    expect(forAsset[0].logs).toHaveLength(1)
    expect(forAsset[0].logs[0].cost).toBe(1_200_000)
  })

  it('việc nhiều phòng: phải tích phòng đã làm, lịch sử ghi lại phòng', async () => {
    const ctx = ctxOf(['maintenance'], [fa])
    const room2 = (await db.insert(rooms).values({ facilityId: fa, code: '202' }).returning())[0].id
    const j = await createJob(db, ctx, job({ roomIds: [room, room2] }))
    expect(j.roomId).toBeNull()
    expect(j.roomIds).toEqual([room, room2])
    await expect(logJobDone(db, ctx, { jobId: j.id, doneOn: '2026-09-02' })).rejects.toThrow(ValidationError)
    await logJobDone(db, ctx, { jobId: j.id, doneOn: '2026-09-02', roomIds: [room2, roomB] })
    const { job: item, logs } = await getJobDetail(db, ctx, j.id)
    expect(item.jobRooms.map((r) => r.code)).toEqual(['201', '202'])
    expect(item.doneRoomIds).toEqual([room2])
    expect(item.nextDueOn).toBe('2026-12-05')
    expect(logs[0].roomCodes).toEqual(['202'])
    expect(await listJobs(db, ctx, { tab: 'all', roomId: room2 })).toHaveLength(1)
    const full = await logJobDone(db, ctx, { jobId: j.id, doneOn: '2026-09-10', roomIds: [room] })
    expect(full.nextDueOn).toBe('2026-12-10')
    expect((await getJobDetail(db, ctx, j.id)).job.doneRoomIds).toEqual([])
  })
})
