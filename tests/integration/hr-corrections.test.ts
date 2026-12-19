import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { files, hrAttendance, hrShiftTemplates, hrShifts, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { saveEmployee } from '@/modules/hr'
import {
  approveCorrection,
  createCorrection,
  getCorrection,
  listPendingCorrections,
  rejectCorrection,
  submitCorrection,
} from '@/modules/hr-attendance/server/corrections/service'
import { createTestDb } from '../helpers/db'

const person = (fullName: string, permissions: Permission[] = [], isAdmin = false): AccessContext => ({
  userId: crypto.randomUUID(),
  email: `${crypto.randomUUID()}@example.com`,
  fullName,
  permissions: new Set(permissions),
  facilityIds: new Set(),
  isAdmin,
})
const staff = person('Nhân viên')
const manager = person('Quản lý', ['hr_attendance'])
const boss = person('Quản trị', ['hr', 'hr_attendance'], true)
const now = new Date('2026-12-11T12:00:00+07:00')
const iso = (day: string, time: string) => new Date(`${day}T${time}:00+07:00`).toISOString()

describe('yêu cầu sửa, bổ sung chấm công', () => {
  let db: DB, employeeId: string, templateId: string

  beforeEach(async () => {
    db = await createTestDb()
    await db
      .insert(userProfiles)
      .values([staff, manager, boss].map((p) => ({ id: p.userId, email: p.email, fullName: p.fullName })))
    employeeId = (
      await saveEmployee(db, boss, {
        fullName: 'Nhân viên',
        group: 'customer_service',
        startDate: '2026-01-01',
        userProfileId: staff.userId,
      })
    ).id
    templateId = (
      await db.insert(hrShiftTemplates).values({ name: 'Sáng', startTime: '08:00', endTime: '16:00' }).returning()
    )[0].id
  })

  const missing = (day = '2026-12-08') => ({
    kind: 'missing',
    day,
    templateId,
    startTime: '08:00',
    endTime: '16:00',
    reason: 'Quên chấm công',
  })
  const attachPhoto = (ownerId: string) =>
    db.insert(files).values({
      storageKey: `test/${ownerId}`,
      contentType: 'image/webp',
      ownerType: 'attendance_request',
      ownerId,
      uploadedBy: staff.userId,
      confirmedAt: new Date(),
    })
  const send = async (input: object) => {
    const { id } = await createCorrection(db, staff, input, now)
    await attachPhoto(id)
    await submitCorrection(db, staff, id)
    return id
  }
  const records = () => db.select().from(hrAttendance).where(eq(hrAttendance.employeeId, employeeId))

  it('mở xem một yêu cầu: người gửi và người có quyền Chấm công thấy, người ngoài thì không; bản nháp chỉ người gửi', async () => {
    const outsider = person('Người ngoài')
    await db.insert(userProfiles).values({ id: outsider.userId, email: outsider.email, fullName: outsider.fullName })
    const draft = await createCorrection(db, staff, missing(), now)
    await expect(getCorrection(db, manager, draft.id)).rejects.toThrow()
    expect((await getCorrection(db, staff, draft.id)).id).toBe(draft.id)

    const id = await send(missing('2026-12-09'))
    expect(await getCorrection(db, manager, id)).toMatchObject({ id, status: 'pending', canDecide: true })
    expect(await getCorrection(db, staff, id)).toMatchObject({ id, canDecide: false })
    await expect(getCorrection(db, outsider, id)).rejects.toThrow()
  })

  it('phải có ảnh mới gửi được; chưa duyệt thì bảng công không đổi', async () => {
    const { id } = await createCorrection(db, staff, missing(), now)
    await expect(submitCorrection(db, staff, id)).rejects.toThrow('ít nhất một ảnh')
    await attachPhoto(id)
    await submitCorrection(db, staff, id)
    expect(await listPendingCorrections(db, manager)).toHaveLength(1)
    expect(await records()).toHaveLength(0)
  })

  it('duyệt bổ sung: tạo ca từ mẫu và ghi giờ vào bảng công', async () => {
    const id = await send(missing())
    await approveCorrection(db, manager, id)
    const [row] = await records()
    expect(row).toMatchObject({ day: '2026-12-08', kind: 'shift' })
    expect(row.actualStart?.toISOString()).toBe(iso('2026-12-08', '08:00'))
    expect(row.actualEnd?.toISOString()).toBe(iso('2026-12-08', '16:00'))
    expect(await db.select().from(hrShifts)).toHaveLength(1)
    await expect(approveCorrection(db, manager, id)).rejects.toThrow('đã được xử lý')
  })

  it('duyệt sửa sai ngày: bản ghi ngày sai bị gỡ, ngày đúng được ghi', async () => {
    await approveCorrection(db, manager, await send(missing('2026-12-07')))
    const [wrong] = await records()
    const id = await send({ ...missing('2026-12-08'), kind: 'wrong', attendanceId: wrong.id })
    await approveCorrection(db, manager, id)
    const rows = await records()
    expect(rows).toHaveLength(1)
    expect(rows[0].day).toBe('2026-12-08')
  })

  it('khai ca khác ca được phân: người duyệt thấy rõ, duyệt thì ca trùng giờ bị thay', async () => {
    await db.insert(hrShifts).values({
      employeeId,
      startsAt: new Date(iso('2026-12-08', '09:00')),
      endsAt: new Date(iso('2026-12-08', '18:00')),
    })
    const id = await send(missing())
    expect((await listPendingCorrections(db, manager))[0].shiftLabel).toContain('khác ca đã phân')
    await approveCorrection(db, manager, id)
    expect((await db.select().from(hrShifts)).filter((s) => !s.deletedAt)).toMatchObject([{ templateId }])
  })

  it('sai giờ chỉ nhập giờ vào: giờ ra giữ nguyên; người xử lý được ghi lại', async () => {
    await approveCorrection(db, manager, await send(missing()))
    const [wrong] = await records()
    const id = await send({
      kind: 'wrong',
      attendanceId: wrong.id,
      day: wrong.day,
      shiftId: wrong.shiftId,
      startTime: '07:45',
      endTime: '',
      reason: 'Vào sớm hơn',
    })
    const pending = await getCorrection(db, staff, id)
    expect(pending).toMatchObject({ actualEnd: null, decidedByName: null })
    await approveCorrection(db, manager, id)
    const [row] = await records()
    expect(row.actualStart?.toISOString()).toBe(iso('2026-12-08', '07:45'))
    expect(row.actualEnd?.toISOString()).toBe(iso('2026-12-08', '16:00'))
    expect(await getCorrection(db, staff, id)).toMatchObject({ decidedByName: 'Quản lý' })
  })

  it('thiếu chấm công chỉ nhập giờ ra, và giờ ra chọn được 24:00', async () => {
    const id = await send({ ...missing(), startTime: '', endTime: '24:00' })
    await approveCorrection(db, manager, id)
    const [row] = await records()
    expect(row.actualStart).toBeNull()
    expect(row.actualEnd?.toISOString()).toBe(iso('2026-12-09', '00:00'))
  })

  it('phải có ít nhất một mốc giờ; đổi ngày thì phải nhập đủ hai mốc', async () => {
    await expect(createCorrection(db, staff, { ...missing(), startTime: '', endTime: '' }, now)).rejects.toThrow(
      'giờ vào hoặc giờ ra',
    )
    await approveCorrection(db, manager, await send(missing('2026-12-07')))
    const [wrong] = await records()
    await expect(
      createCorrection(
        db,
        staff,
        { ...missing('2026-12-08'), kind: 'wrong', attendanceId: wrong.id, endTime: '' },
        now,
      ),
    ).rejects.toThrow('đủ giờ vào và giờ ra')
  })

  it('không tự duyệt; người không có quyền Chấm công không duyệt được; từ chối không đổi bảng công', async () => {
    const id = await send(missing())
    await expect(approveCorrection(db, staff, id)).rejects.toThrow(ForbiddenError)
    await expect(approveCorrection(db, person('Khác', ['hr']), id)).rejects.toThrow(ForbiddenError)
    await rejectCorrection(db, manager, { id, reason: 'Sai giờ' })
    expect(await records()).toHaveLength(0)
  })

  it('không nhận thời gian chưa tới hoặc yêu cầu trùng đang chờ', async () => {
    await expect(createCorrection(db, staff, missing('2026-12-12'), now)).rejects.toThrow(ValidationError)
    await send(missing())
    await expect(createCorrection(db, staff, missing(), now)).rejects.toThrow('đang chờ duyệt')
  })
})
