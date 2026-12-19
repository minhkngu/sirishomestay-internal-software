import { and, asc, eq, gt, inArray, isNull, lt } from 'drizzle-orm'
import { hrAttendance, hrAttendanceRequests, hrEmployees, hrShiftTemplates, hrShifts, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { can, ForbiddenError, NotFoundError, type AccessContext } from '@/domain/access'
import { addDays, todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { getMyEmployee } from '@/modules/hr'
import { lockPayroll } from '@/modules/hr-core'
import {
  listFiles,
  loadAccessContext,
  purgeOwnerFiles,
  readAppSetting,
  recordAudit,
  registerOwnerResolver,
  type StorageAdapter,
  writeAppSetting,
} from '@/modules/platform'
import { clockAt, SELF_PICKED_NOTE, templateShift } from '../../domain/checkin'
import {
  CORRECTION_APPROVERS_KEY,
  correctionApproversSchema,
  type CorrectionApproverIds,
} from '../../domain/correction-approvers'
import {
  canDecideCorrection,
  clockText,
  CORRECTION_MAX_PHOTOS,
  CORRECTION_NOTE,
  CORRECTION_OWNER,
  correctionInput,
  correctionRejectInput,
  shiftLabelOf,
} from '../../domain/correction'
import { deleteAttendance, saveAttendance } from '../attendance/service'
import { assertPayrollOpen, replaceShifts } from '../checkin/service'

export type CorrectionRow = typeof hrAttendanceRequests.$inferSelect

const WORK_KIND = 'shift'

async function myEmployee(db: DB, ctx: AccessContext) {
  const employee = await getMyEmployee(db, ctx)
  if (!employee) throw new ForbiddenError('Tài khoản chưa liên kết hồ sơ nhân sự')
  return employee
}

const shiftText = (name: string | null | undefined, startsAt: Date, endsAt: Date) =>
  shiftLabelOf(name, clockText(startsAt), clockText(endsAt))

/** Ca đã xếp (chưa xoá) bắt đầu trong ngày `day` theo giờ Việt Nam. */
async function shiftsOfDay(db: Pick<DB, 'select'>, employeeId: string, day: string) {
  const from = new Date(`${day}T00:00:00+07:00`)
  const to = new Date(`${addDays(day, 1)}T00:00:00+07:00`)
  const rows = await db
    .select({ shift: hrShifts, name: hrShiftTemplates.name })
    .from(hrShifts)
    .leftJoin(hrShiftTemplates, eq(hrShiftTemplates.id, hrShifts.templateId))
    .where(and(eq(hrShifts.employeeId, employeeId), isNull(hrShifts.deletedAt)))
    .orderBy(asc(hrShifts.startsAt))
  return rows.filter((r) => r.shift.startsAt >= from && r.shift.startsAt < to)
}

/** Dữ liệu cho form của nhân viên: bản ghi đang có và các ca chọn được của một ngày (ca đã phân đứng trước). */
export async function getCorrectionDay(db: DB, ctx: AccessContext, day: string) {
  const employee = await myEmployee(db, ctx)
  const records = await db
    .select()
    .from(hrAttendance)
    .where(and(eq(hrAttendance.employeeId, employee.id), eq(hrAttendance.day, day), eq(hrAttendance.kind, WORK_KIND)))
    .orderBy(asc(hrAttendance.actualStart))
  const shifts = await shiftsOfDay(db, employee.id, day)
  const templates = await db
    .select()
    .from(hrShiftTemplates)
    .where(eq(hrShiftTemplates.active, true))
    .orderBy(asc(hrShiftTemplates.startTime))
  const assigned = shifts.map(({ shift, name }) => ({
    value: `s:${shift.id}`,
    id: shift.id,
    name: name ?? 'Ca được phân',
    start: clockText(shift.startsAt),
    end: clockText(shift.endsAt),
    assigned: true,
  }))
  const others = templates
    .filter((t) => !assigned.some((s) => s.start === t.startTime && s.end === t.endTime))
    .map((t) => ({
      value: `t:${t.id}`,
      id: t.id,
      name: t.name,
      start: t.startTime,
      end: t.endTime,
      assigned: false,
    }))
  return {
    records: records.map((r) => ({
      id: r.id,
      shiftId: r.shiftId,
      start: r.actualStart ? clockText(r.actualStart) : '',
      end: r.actualEnd ? clockText(r.actualEnd) : '',
    })),
    choices: [...assigned, ...others],
  }
}
export type CorrectionDay = Awaited<ReturnType<typeof getCorrectionDay>>

/** Tạo yêu cầu ở trạng thái nháp; tải ảnh xong gọi `submitCorrection` để gửi duyệt. */
export async function createCorrection(
  db: DB,
  ctx: AccessContext,
  input: unknown,
  now: Date = new Date(),
): Promise<CorrectionRow> {
  const data = parseInput(correctionInput, input)
  const employee = await myEmployee(db, ctx)
  if (data.day < employee.startDate || (employee.endDate && data.day > employee.endDate))
    throw new ValidationError('Ngày này ngoài thời gian làm việc')
  return db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    await assertPayrollOpen(tx, data.day)

    const [old] =
      data.kind === 'wrong' && data.attendanceId
        ? await tx
            .select()
            .from(hrAttendance)
            .where(and(eq(hrAttendance.id, data.attendanceId), eq(hrAttendance.employeeId, employee.id)))
        : []
    if (data.kind === 'wrong') {
      if (!old || old.kind !== WORK_KIND) throw new ValidationError('Bản ghi đang sai không còn')
      await assertPayrollOpen(tx, old.day)
    }

    let shiftLabel: string
    /** Giờ bắt đầu của ca, để đặt giờ ra đúng ngày khi chỉ nhập giờ ra (ca qua đêm). */
    let shiftStart: Date
    if (data.shiftId) {
      const found = (await shiftsOfDay(tx, employee.id, data.day)).find((r) => r.shift.id === data.shiftId)
      if (!found) throw new ValidationError('Ca đã chọn không thuộc ngày này')
      shiftLabel = shiftText(found.name, found.shift.startsAt, found.shift.endsAt)
      shiftStart = found.shift.startsAt
      if (data.kind === 'missing') {
        const [done] = await tx.select().from(hrAttendance).where(eq(hrAttendance.shiftId, data.shiftId))
        if (done?.actualStart && done.actualEnd)
          throw new ValidationError('Ca này đã có chấm công, hãy chọn "Sai ngày, giờ"')
      }
    } else {
      const [template] = await tx
        .select()
        .from(hrShiftTemplates)
        .where(and(eq(hrShiftTemplates.id, data.templateId!), eq(hrShiftTemplates.active, true)))
      if (!template) throw new ValidationError('Mẫu ca không còn được dùng')
      // Người duyệt thấy rõ khi nhân viên khai khác ca được phân.
      const differs = (await shiftsOfDay(tx, employee.id, data.day)).length > 0
      shiftLabel = shiftLabelOf(template.name, template.startTime, template.endTime)
      shiftStart = templateShift(template, data.day).startsAt
      if (differs) shiftLabel += ' (khác ca đã phân)'
    }

    // Chỉ nhập một mốc giờ thì mốc kia giữ nguyên ở bản ghi cũ, nên phải là cùng ngày và cùng ca.
    if (
      data.kind === 'wrong' &&
      old &&
      (!data.startTime || !data.endTime) &&
      (old.day !== data.day || (old.shiftId ?? null) !== (data.shiftId ?? null))
    )
      throw new ValidationError('Đổi ngày hoặc ca thì nhập đủ giờ vào và giờ ra')

    const startsAt = data.startTime ? clockAt(data.day, data.startTime) : null
    let endsAt = data.endTime ? clockAt(data.day, data.endTime) : null
    // Giờ ra không sau giờ vào (hoặc giờ bắt đầu ca khi chỉ nhập giờ ra) thì ca qua đêm.
    if (data.endTime && endsAt && endsAt <= (startsAt ?? shiftStart))
      endsAt = clockAt(addDays(data.day, 1), data.endTime)
    if (((endsAt ?? startsAt) as Date) > now) throw new ValidationError('Chỉ sửa được thời gian đã qua')

    const open = await tx
      .select()
      .from(hrAttendanceRequests)
      .where(and(eq(hrAttendanceRequests.employeeId, employee.id), inArray(hrAttendanceRequests.status, ['pending'])))
    if (
      open.some(
        (r) =>
          (old && r.attendanceId === old.id) ||
          (r.day === data.day && (r.shiftId ?? r.templateId) === (data.shiftId ?? data.templateId)),
      )
    )
      throw new ValidationError('Đã có yêu cầu đang chờ duyệt cho ca này')

    const [row] = await tx
      .insert(hrAttendanceRequests)
      .values({
        employeeId: employee.id,
        createdBy: ctx.userId,
        kind: data.kind,
        wrongDay: old?.day ?? data.day,
        attendanceId: old?.id ?? null,
        oldStart: old?.actualStart ?? null,
        oldEnd: old?.actualEnd ?? null,
        day: data.day,
        shiftId: data.shiftId,
        templateId: data.shiftId ? null : data.templateId,
        shiftLabel,
        actualStart: startsAt,
        actualEnd: endsAt,
        reason: data.reason,
      })
      .returning()
    return row
  })
}

async function lockRequest(tx: DB, id: string): Promise<CorrectionRow> {
  const [row] = await tx.select().from(hrAttendanceRequests).where(eq(hrAttendanceRequests.id, id)).for('update')
  if (!row) throw new NotFoundError()
  return row
}

/** Gửi duyệt: chỉ người tạo, và phải có ít nhất một ảnh đã tải xong. */
export async function submitCorrection(db: DB, ctx: AccessContext, id: string): Promise<CorrectionRow> {
  const photos = await listFiles(db, ctx, CORRECTION_OWNER, id)
  if (!photos.length) throw new ValidationError('Đính kèm ít nhất một ảnh')
  if (photos.length > CORRECTION_MAX_PHOTOS) throw new ValidationError(`Tối đa ${CORRECTION_MAX_PHOTOS} ảnh`)
  return db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const row = await lockRequest(tx, id)
    if (row.createdBy !== ctx.userId) throw new ForbiddenError()
    if (row.status !== 'draft') throw new ValidationError('Yêu cầu đã được gửi')
    const [sent] = await tx
      .update(hrAttendanceRequests)
      .set({ status: 'pending', updatedAt: new Date() })
      .where(eq(hrAttendanceRequests.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'hr_attendance_request',
      entityId: id,
      summary: 'Gửi yêu cầu sửa chấm công',
      after: sent,
    })
    return sent
  })
}

/** Người gửi rút yêu cầu chưa duyệt (quản trị viên xoá được mọi yêu cầu chưa duyệt). */
export async function cancelCorrection(
  db: DB,
  ctx: AccessContext,
  storage: StorageAdapter,
  id: string,
): Promise<CorrectionRow> {
  const removed = await db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const row = await lockRequest(tx, id)
    if (row.createdBy !== ctx.userId && !ctx.isAdmin) throw new ForbiddenError()
    if (row.status === 'approved') throw new ValidationError('Yêu cầu đã duyệt, không rút được')
    await tx.delete(hrAttendanceRequests).where(eq(hrAttendanceRequests.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'hr_attendance_request',
      entityId: id,
      summary: 'Rút yêu cầu sửa chấm công',
      before: row,
    })
    return row
  })
  await purgeOwnerFiles(db, ctx, storage, CORRECTION_OWNER, id)
  return removed
}

/** Ca sẽ ghi công: ca đã chọn, ca đã xếp đúng giờ mẫu, hoặc ca tạo mới từ mẫu (thay ca đã phân trùng giờ). */
async function targetShift(tx: DB, ctx: AccessContext, request: CorrectionRow) {
  if (request.shiftId) {
    const [shift] = await tx
      .select()
      .from(hrShifts)
      .where(and(eq(hrShifts.id, request.shiftId), isNull(hrShifts.deletedAt)))
    if (!shift) throw new ValidationError('Ca trong yêu cầu đã bị xoá, hãy từ chối để nhân viên gửi lại')
    return shift
  }
  const [template] = await tx.select().from(hrShiftTemplates).where(eq(hrShiftTemplates.id, request.templateId!))
  if (!template) throw new ValidationError('Mẫu ca trong yêu cầu không còn')
  const { startsAt, endsAt } = templateShift(template, request.day)
  const overlapping = await tx
    .select()
    .from(hrShifts)
    .where(
      and(
        eq(hrShifts.employeeId, request.employeeId),
        isNull(hrShifts.deletedAt),
        lt(hrShifts.startsAt, endsAt),
        gt(hrShifts.endsAt, startsAt),
      ),
    )
  const same = overlapping.find(
    (s) => s.startsAt.getTime() === startsAt.getTime() && s.endsAt.getTime() === endsAt.getTime(),
  )
  if (same) return same
  if (overlapping.some((s) => todayVN(s.startsAt) !== request.day))
    throw new ValidationError('Ca này chồng lấn với ca đã xếp của ngày khác')
  // Bản ghi đang sai nằm trên chính ca bị thay thì gỡ trước.
  if (request.attendanceId) {
    const [old] = await tx.select().from(hrAttendance).where(eq(hrAttendance.id, request.attendanceId))
    if (old && overlapping.some((s) => s.id === old.shiftId)) await deleteAttendance(tx, ctx, old.id)
  }
  await replaceShifts(tx, ctx, overlapping)
  const [created] = await tx
    .insert(hrShifts)
    .values({
      employeeId: request.employeeId,
      templateId: template.id,
      startsAt,
      endsAt,
      note: CORRECTION_NOTE,
    })
    .returning()
  await recordAudit(tx, ctx, {
    action: 'create',
    entity: 'hr_shift',
    entityId: created.id,
    summary: `Tạo ca ${template.name} từ yêu cầu sửa chấm công`,
    after: created,
  })
  return created
}

/** Duyệt: ghi giờ đúng vào bảng công; bản ghi sai ở ngày hoặc ca khác thì gỡ. */
export async function approveCorrection(db: DB, ctx: AccessContext, id: string): Promise<CorrectionRow> {
  return db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    await lockPayroll(trx)
    const request = await lockRequest(tx, id)
    if (!canDecideCorrection(ctx, request, await loadCorrectionApproverIds(tx)))
      throw new ForbiddenError('Bạn không được duyệt yêu cầu này')
    if (request.status !== 'pending') throw new ValidationError('Yêu cầu đã được xử lý')
    await assertPayrollOpen(tx, request.day)
    await assertPayrollOpen(tx, request.wrongDay)

    const shift = await targetShift(tx, ctx, request)
    const [target] = await tx.select().from(hrAttendance).where(eq(hrAttendance.shiftId, shift.id)).for('update')
    const [old] = request.attendanceId
      ? await tx.select().from(hrAttendance).where(eq(hrAttendance.id, request.attendanceId))
      : []
    if (target && target.kind !== WORK_KIND) throw new ValidationError('Ca này đang ghi nghỉ, hãy sửa bảng công trước')
    if (target && target.id !== old?.id && target.actualStart && target.actualEnd)
      throw new ValidationError('Ca đúng đã có chấm công khác, hãy kiểm tra bảng công')

    if (old && old.id !== target?.id) {
      await deleteAttendance(tx, ctx, old.id)
      // Ca do chính nhân viên chọn lúc chấm nhầm thì bỏ luôn, không để lịch thừa một ca trống.
      if (old.shiftId && old.shiftId !== shift.id)
        await tx
          .update(hrShifts)
          .set({ deletedAt: new Date(), updatedAt: new Date() })
          .where(and(eq(hrShifts.id, old.shiftId), eq(hrShifts.note, SELF_PICKED_NOTE)))
    }
    // Mốc giờ nhân viên không nhập thì giữ nguyên ở bản ghi trên chính ca này.
    const start = request.actualStart ?? target?.actualStart ?? null
    const end = request.actualEnd ?? target?.actualEnd ?? null
    if (!start && !end) throw new ValidationError('Bản ghi đã đổi, không còn giờ nào để ghi')
    const note = target?.note.includes(CORRECTION_NOTE)
      ? target.note
      : [target?.note, CORRECTION_NOTE].filter(Boolean).join(' · ')
    await saveAttendance(tx, ctx, {
      id: target?.id,
      employeeId: request.employeeId,
      shiftId: shift.id,
      day: target?.day ?? todayVN(shift.startsAt),
      kind: WORK_KIND,
      actualStart: start?.toISOString() ?? null,
      actualEnd: end?.toISOString() ?? null,
      unpaidBreaks: target?.unpaidBreaks ?? [],
      paidMinutes: target?.paidMinutes ?? null,
      note,
    })
    const [done] = await tx
      .update(hrAttendanceRequests)
      .set({ status: 'approved', decidedBy: ctx.userId, decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(hrAttendanceRequests.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_attendance_request',
      entityId: id,
      summary: 'Duyệt yêu cầu sửa chấm công',
      before: request,
      after: done,
    })
    return done
  })
}

export async function rejectCorrection(db: DB, ctx: AccessContext, input: unknown): Promise<CorrectionRow> {
  const data = parseInput(correctionRejectInput, input)
  return db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const request = await lockRequest(tx, data.id)
    if (!canDecideCorrection(ctx, request, await loadCorrectionApproverIds(tx)))
      throw new ForbiddenError('Bạn không được duyệt yêu cầu này')
    if (request.status !== 'pending') throw new ValidationError('Yêu cầu đã được xử lý')
    const [done] = await tx
      .update(hrAttendanceRequests)
      .set({
        status: 'rejected',
        rejectReason: data.reason,
        decidedBy: ctx.userId,
        decidedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(hrAttendanceRequests.id, data.id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_attendance_request',
      entityId: data.id,
      summary: 'Từ chối yêu cầu sửa chấm công',
      before: request,
      after: done,
    })
    return done
  })
}

async function withDetails(db: DB, ctx: AccessContext, rows: CorrectionRow[]) {
  const employees = rows.length
    ? await db
        .select({ id: hrEmployees.id, name: hrEmployees.fullName })
        .from(hrEmployees)
        .where(
          inArray(
            hrEmployees.id,
            rows.map((r) => r.employeeId),
          ),
        )
    : []
  const deciderIds = [...new Set(rows.flatMap((r) => (r.decidedBy ? [r.decidedBy] : [])))]
  const deciders = deciderIds.length
    ? await db
        .select({ id: userProfiles.id, name: userProfiles.fullName })
        .from(userProfiles)
        .where(inArray(userProfiles.id, deciderIds))
    : []
  const names = new Map(deciders.map((d) => [d.id, d.name]))
  const approverIds = await loadCorrectionApproverIds(db)
  return Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      kind: r.kind,
      status: r.status,
      employeeName: employees.find((e) => e.id === r.employeeId)?.name ?? '',
      wrongDay: r.wrongDay,
      oldStart: r.oldStart?.toISOString() ?? null,
      oldEnd: r.oldEnd?.toISOString() ?? null,
      day: r.day,
      shiftLabel: r.shiftLabel,
      actualStart: r.actualStart?.toISOString() ?? null,
      actualEnd: r.actualEnd?.toISOString() ?? null,
      decidedByName: names.get(r.decidedBy ?? '') ?? null,
      decidedAt: r.decidedAt?.toISOString() ?? null,
      reason: r.reason,
      rejectReason: r.rejectReason,
      canDecide: r.status === 'pending' && canDecideCorrection(ctx, r, approverIds),
      canCancel: r.status === 'pending' && (r.createdBy === ctx.userId || ctx.isAdmin),
      photoIds: (await listFiles(db, ctx, CORRECTION_OWNER, r.id)).map((f) => f.id),
    })),
  )
}
export type CorrectionItem = Awaited<ReturnType<typeof withDetails>>[number]

/** Một yêu cầu để mở xem: chỉ người gửi và người có quyền Chấm công thấy; bản nháp chỉ người gửi thấy. */
export async function getCorrection(db: DB, ctx: AccessContext, id: string): Promise<CorrectionItem> {
  const [row] = await db.select().from(hrAttendanceRequests).where(eq(hrAttendanceRequests.id, id))
  const mine = row?.createdBy === ctx.userId
  if (!row || !(mine || (can(ctx, 'hr_attendance') && row.status !== 'draft'))) throw new NotFoundError()
  return (await withDetails(db, ctx, [row]))[0]
}

export async function listPendingCorrections(db: DB, ctx: AccessContext): Promise<CorrectionItem[]> {
  if (!can(ctx, 'hr_attendance')) return []
  const rows = await db
    .select()
    .from(hrAttendanceRequests)
    .where(eq(hrAttendanceRequests.status, 'pending'))
    .orderBy(asc(hrAttendanceRequests.createdAt))
  return withDetails(db, ctx, rows)
}

/** Người được chọn duyệt; `null` khi chưa chọn ai (mọi người có quyền Chấm công đều duyệt được). */
export async function loadCorrectionApproverIds(db: Pick<DB, 'select'>): Promise<CorrectionApproverIds> {
  const parsed = correctionApproversSchema.safeParse(await readAppSetting(db, CORRECTION_APPROVERS_KEY))
  return parsed.success && parsed.data.userIds.length > 0 ? new Set(parsed.data.userIds) : null
}

export type CorrectionApproverRow = {
  id: string
  name: string
  telegramId: string | null
  isAdmin: boolean
  /** Được chọn làm người duyệt. */
  selected: boolean
  /** Đang duyệt được thật: người được chọn, hoặc mọi người có quyền khi chưa chọn ai. */
  active: boolean
}

/**
 * Những người có thể duyệt yêu cầu sửa chấm công (quản trị viên và người có quyền Chấm công),
 * kèm việc họ có được chọn và có đang duyệt được hay không.
 */
export async function listCorrectionApprovers(db: DB): Promise<CorrectionApproverRow[]> {
  const chosen = await loadCorrectionApproverIds(db)
  const users = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName, telegramId: userProfiles.telegramUserId })
    .from(userProfiles)
    .where(eq(userProfiles.isActive, true))
    .orderBy(asc(userProfiles.fullName))
  const found: CorrectionApproverRow[] = []
  for (const user of users) {
    const ctx = await loadAccessContext(db, user.id)
    if (!ctx || !can(ctx, 'hr_attendance')) continue
    const selected = chosen?.has(user.id) ?? false
    found.push({ ...user, isAdmin: ctx.isAdmin, selected, active: chosen === null || selected })
  }
  return found
}

/** Chọn người duyệt (quản trị, cài đặt chung). Chỉ chọn được người đang hoạt động và có quyền Chấm công; rỗng là bỏ chọn hết. */
export async function saveCorrectionApprovers(db: DB, ctx: AccessContext, input: unknown): Promise<string[]> {
  const { userIds } = parseInput(correctionApproversSchema, input)
  const ids = [...new Set(userIds)]
  // Chỉ kiểm những người được chọn, không quét cả danh sách người dùng.
  for (const id of ids) {
    const ctx = await loadAccessContext(db, id)
    if (!ctx || !can(ctx, 'hr_attendance')) {
      throw new ValidationError('Chỉ chọn được người có quyền Chấm công và đang hoạt động')
    }
  }
  await writeAppSetting(db, ctx, CORRECTION_APPROVERS_KEY, { userIds: ids }, 'Chọn người duyệt sửa chấm công')
  return ids
}

registerOwnerResolver(CORRECTION_OWNER, async (db, id) => {
  const [row] = await db.select().from(hrAttendanceRequests).where(eq(hrAttendanceRequests.id, id))
  if (!row) throw new NotFoundError()
  return {
    facilityId: null,
    allows: (ctx, write) =>
      write
        ? row.createdBy === ctx.userId && row.status === 'draft'
        : row.createdBy === ctx.userId || can(ctx, 'hr_attendance'),
  }
})
