import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, ne } from 'drizzle-orm'
import { hrAttendance, hrEmployees, hrPayrollVersions, hrShiftTemplates, hrShifts } from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, NotFoundError, type AccessContext } from '@/domain/access'
import { addDays, todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { lockPayroll } from '@/modules/hr-core'
import { getMyEmployee } from '@/modules/hr'
import { readAppSetting, recordAudit, writeAppSetting } from '@/modules/platform'
import {
  CHECKIN_DEFAULTS,
  CHECKIN_SOURCE,
  MAX_UNSCHEDULED_HOURS,
  SELF_PICKED_NOTE,
  checkinLocationsSchema,
  checkinPointSchema,
  checkinSettingsSchema,
  checkinTimingSchema,
  checkPlace,
  clockAvailability,
  inClockWindow,
  openShifts,
  resolveClockState,
  selectableTemplates,
  templateShift,
  type CheckinLocation,
  type CheckinSettings,
  type ClockChoice,
  type ClockRecord,
  type ClockShift,
  type ClockState,
  type TemplateChoice,
  type PlaceCheck,
  type SitePoint,
} from '../../domain/checkin'

const SETTINGS_KEY = 'hrCheckin'

/** Chưa lưu lần nào, hoặc dữ liệu cũ không còn hợp lệ, thì dùng mặc định. */
export async function getCheckinSettings(db: Pick<DB, 'select'>): Promise<CheckinSettings> {
  const parsed = checkinSettingsSchema.safeParse(await readAppSetting(db, SETTINGS_KEY))
  return parsed.success ? parsed.data : CHECKIN_DEFAULTS
}

export async function saveCheckinSettings(db: DB, ctx: AccessContext, input: unknown): Promise<CheckinSettings> {
  const existing = await getCheckinSettings(db)
  const hasLocations = typeof input === 'object' && input !== null && 'locations' in input
  const next = hasLocations
    ? parseInput(checkinSettingsSchema, input)
    : { ...parseInput(checkinTimingSchema, input), locations: existing.locations }
  await writeAppSetting(db, ctx, SETTINGS_KEY, next, 'Sửa cài đặt chấm công theo vị trí')
  return next
}

export async function saveCheckinLocations(
  db: DB,
  ctx: AccessContext,
  input: unknown,
): Promise<{ settings: CheckinSettings; locations: CheckinLocation[] }> {
  const locations = parseInput(checkinLocationsSchema, input)
  const existing = await getCheckinSettings(db)
  const next: CheckinSettings = { ...existing, locations }
  await writeAppSetting(db, ctx, SETTINGS_KEY, next, 'Cập nhật danh sách địa điểm chấm công')
  return { settings: next, locations }
}

type Reader = Pick<DB, 'select'>

/** Danh sách địa điểm chấm công trên bản đồ đang bật. */
function listSites(settings: CheckinSettings): SitePoint[] {
  return settings.locations
    .filter((l) => l.active)
    .map((l) => ({ id: l.id, name: l.name, lat: l.lat, lng: l.lng, radiusM: l.radiusM }))
}

/** Bản ghi chấm công không có ca, đã vào chưa ra, còn mới (chưa quá giờ làm tối đa). */
async function findOpenUnscheduled(db: Reader, employeeId: string, now: Date) {
  const [row] = await db
    .select()
    .from(hrAttendance)
    .where(
      and(
        eq(hrAttendance.employeeId, employeeId),
        isNull(hrAttendance.shiftId),
        eq(hrAttendance.kind, 'shift'),
        eq(hrAttendance.source, CHECKIN_SOURCE),
        isNotNull(hrAttendance.actualStart),
        isNull(hrAttendance.actualEnd),
        gt(hrAttendance.actualStart, new Date(now.getTime() - MAX_UNSCHEDULED_HOURS * 3600000)),
      ),
    )
    .orderBy(desc(hrAttendance.actualStart))
    .limit(1)
  return row
}

/** Ca của nhân viên trong hôm nay hoặc trong khung chấm công quanh `now`, kèm bản ghi công gắn với ca. */
async function windowShifts(db: Reader, employeeId: string, now: Date, settings: CheckinSettings) {
  const today = todayVN(now)
  const dayStart = new Date(`${today}T00:00:00+07:00`).getTime()
  const dayEnd = new Date(`${addDays(today, 1)}T00:00:00+07:00`).getTime()
  const rows = await db
    .select({
      id: hrShifts.id,
      startsAt: hrShifts.startsAt,
      endsAt: hrShifts.endsAt,
      note: hrShifts.note,
      name: hrShiftTemplates.name,
    })
    .from(hrShifts)
    .leftJoin(hrShiftTemplates, eq(hrShiftTemplates.id, hrShifts.templateId))
    .where(
      and(
        eq(hrShifts.employeeId, employeeId),
        isNull(hrShifts.deletedAt),
        lt(hrShifts.startsAt, new Date(Math.max(now.getTime() + settings.earlyMinutes * 60000 + 1, dayEnd))),
        gt(hrShifts.endsAt, new Date(Math.min(now.getTime() - settings.lateMinutes * 60000 - 1, dayStart))),
      ),
    )
    .orderBy(asc(hrShifts.startsAt))
  const found = rows.length
    ? await db
        .select({
          shiftId: hrAttendance.shiftId,
          kind: hrAttendance.kind,
          actualStart: hrAttendance.actualStart,
          actualEnd: hrAttendance.actualEnd,
        })
        .from(hrAttendance)
        .where(
          inArray(
            hrAttendance.shiftId,
            rows.map((s) => s.id),
          ),
        )
    : []
  const records: ClockRecord[] = found.flatMap((r) => (r.shiftId ? [{ ...r, shiftId: r.shiftId }] : []))
  return { shifts: rows, records }
}

async function clockState(db: Reader, employeeId: string, now: Date, settings: CheckinSettings): Promise<ClockState> {
  const open = await findOpenUnscheduled(db, employeeId, now)
  const openUnscheduled = open?.actualStart ? { id: open.id, actualStart: open.actualStart } : null
  const { shifts, records } = await windowShifts(db, employeeId, now, settings)
  const plain: ClockShift[] = shifts.map(({ id, startsAt, endsAt, note }) => ({ id, startsAt, endsAt, note }))
  return resolveClockState(plain, records, now, settings, openUnscheduled)
}

async function activeTemplates(db: Reader) {
  return db
    .select({
      id: hrShiftTemplates.id,
      name: hrShiftTemplates.name,
      startTime: hrShiftTemplates.startTime,
      endTime: hrShiftTemplates.endTime,
    })
    .from(hrShiftTemplates)
    .where(eq(hrShiftTemplates.active, true))
    .orderBy(asc(hrShiftTemplates.name), asc(hrShiftTemplates.id))
}

/** Mẫu ca đang dùng và đang trong khung chấm công. */
async function listChoices(db: Reader, now: Date, settings: CheckinSettings): Promise<TemplateChoice[]> {
  return selectableTemplates(await activeTemplates(db), now, settings)
}

const sameTime = (a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }) =>
  a.startsAt.getTime() === b.startsAt.getTime() && a.endsAt.getTime() === b.endsAt.getTime()

/**
 * Ca đã phân chưa chấm đứng trước, rồi mọi mẫu ca đang dùng (không lặp lại giờ của ca đã phân). Ca ngoài khung chấm
 * công vẫn liệt kê để nhân viên biết, nhưng chưa chọn được.
 */
async function clockChoices(
  db: Reader,
  employeeId: string,
  now: Date,
  settings: CheckinSettings,
): Promise<ClockChoice[]> {
  const today = todayVN(now)
  const { shifts, records } = await windowShifts(db, employeeId, now, settings)
  const open = new Set(openShifts(shifts, records, now, settings).map((s) => s.id))
  const punched = new Set(records.filter((r) => r.actualStart || r.kind !== 'shift').map((r) => r.shiftId))
  const assigned = shifts
    .filter(
      (s) =>
        open.has(s.id) || (!punched.has(s.id) && !inClockWindow(s, now, settings) && todayVN(s.startsAt) === today),
    )
    .map((s) => ({
      id: s.id,
      name: s.name ?? 'Ca được phân',
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      assigned: true,
      ...clockAvailability(s, now, settings),
    }))
  const templates = await activeTemplates(db)
  const inWindow = new Map(selectableTemplates(templates, now, settings).map((t) => [t.id, t]))
  const others = templates
    .map((t) => inWindow.get(t.id) ?? { ...t, ...templateShift(t, today) })
    .filter((t) => !shifts.some((s) => sameTime(s, t)))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map((t) => ({
      id: t.id,
      name: t.name,
      startsAt: t.startsAt,
      endsAt: t.endsAt,
      assigned: false,
      ...clockAvailability(t, now, settings),
    }))
  return [...assigned, ...others]
}

export type MyClock = { state: ClockState | { kind: 'no_profile' }; choices: ClockChoice[] }

/** Thẻ chấm công của chính người đăng nhập, chỉ suy từ phiên. */
export async function getMyClock(db: DB, ctx: AccessContext, now: Date = new Date()): Promise<MyClock> {
  const employee = await getMyEmployee(db, ctx)
  if (!employee) return { state: { kind: 'no_profile' }, choices: [] }
  const settings = await getCheckinSettings(db)
  const state = await clockState(db, employee.id, now, settings)
  const picking = state.kind === 'ready' || state.kind === 'no_shift'
  return { state, choices: picking ? await clockChoices(db, employee.id, now, settings) : [] }
}

/**
 * Nhân viên làm khác ca được phân mà hai ca trùng giờ: bỏ ca được phân. Ca đã có dữ liệu công thì không bỏ.
 */
export async function replaceShifts(
  tx: Pick<DB, 'select' | 'update' | 'insert'>,
  ctx: AccessContext,
  shifts: (typeof hrShifts.$inferSelect)[],
) {
  if (!shifts.length) return
  const [used] = await tx
    .select({ id: hrAttendance.id })
    .from(hrAttendance)
    .where(
      inArray(
        hrAttendance.shiftId,
        shifts.map((s) => s.id),
      ),
    )
    .limit(1)
  if (used) throw new ValidationError('Ca được phân đã có dữ liệu chấm công, hãy báo quản trị viên đổi ca')
  for (const shift of shifts) {
    await tx.update(hrShifts).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(hrShifts.id, shift.id))
    await recordAudit(tx as DB, ctx, {
      action: 'delete',
      entity: 'hr_shift',
      entityId: shift.id,
      summary: 'Bỏ ca được phân vì nhân viên làm ca khác trùng giờ',
      before: shift,
    })
  }
}

function assertWorking(employee: { startDate: string; endDate: string | null }, day: string) {
  if (day < employee.startDate || (employee.endDate && day > employee.endDate))
    throw new ValidationError('Ngày chấm công ngoài thời gian làm việc')
}

function verifyPlace(point: unknown, settings: CheckinSettings) {
  const parsed = checkinPointSchema.safeParse(point)
  if (!parsed.success) throw new ValidationError('Không đọc được vị trí, hãy cho phép truy cập vị trí và thử lại')
  const result: PlaceCheck = checkPlace(parsed.data, listSites(settings), settings.defaultRadiusM)
  if (!result.ok) throw new ValidationError(result.error)
  return {
    lat: parsed.data.lat,
    lng: parsed.data.lng,
    accuracy: Math.round(parsed.data.accuracy),
    facilityId: result.facilityId,
    locationName: result.facilityName,
    distanceM: result.distanceM,
  }
}

/** Mở một giao dịch đã khoá kỳ lương và dòng nhân viên, rồi tính lại trạng thái trong đó. */
async function inClockTransaction<T>(
  db: DB,
  ctx: AccessContext,
  now: Date,
  run: (
    tx: Parameters<Parameters<DB['transaction']>[0]>[0],
    employee: NonNullable<Awaited<ReturnType<typeof getMyEmployee>>>,
    state: ClockState,
    settings: CheckinSettings,
  ) => Promise<T>,
): Promise<T> {
  const employee = await getMyEmployee(db, ctx)
  if (!employee) throw new ForbiddenError('Tài khoản chưa liên kết hồ sơ nhân sự')
  const settings = await getCheckinSettings(db)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    await tx.select().from(hrEmployees).where(eq(hrEmployees.id, employee.id)).for('update')
    return run(tx, employee, await clockState(tx, employee.id, now, settings), settings)
  })
}

export async function assertPayrollOpen(tx: Pick<DB, 'select'>, day: string) {
  const month = day.slice(0, 7)
  const [finalized] = await tx
    .select({ id: hrPayrollVersions.id })
    .from(hrPayrollVersions)
    .where(and(eq(hrPayrollVersions.month, month), eq(hrPayrollVersions.status, 'finalized')))
    .limit(1)
  if (finalized) throw new ValidationError(`Bảng lương tháng ${month} đã chốt, không thể chấm công`)
}

/**
 * Bấm Vào ca: ghi giờ vào và vị trí vào bảng công. Mặc định chấm theo ca đã phân gần giờ nhất; nhân viên chọn được
 * ca đã phân khác hoặc một mẫu ca (hệ thống tạo ca từ mẫu, thay ca đã phân nếu trùng giờ). Chưa được phân ca thì
 * bắt buộc chọn. Ca đã chốt chỉ quản trị viên sửa được.
 */
export async function clockIn(db: DB, ctx: AccessContext, input: unknown, now: Date = new Date()) {
  return inClockTransaction(db, ctx, now, async (tx, employee, state, settings) => {
    if (state.kind === 'working') throw new ValidationError('Bạn đã vào ca, hãy bấm Ra ca')
    if (state.kind === 'done') throw new ValidationError('Ca này đã chấm công xong')
    const place = verifyPlace(input, settings)
    let shift: { id: string; startsAt: Date; endsAt: Date } | null = state.kind === 'ready' ? state.shift : null
    const { templateId, shiftId } = checkinPointSchema.safeParse(input).data ?? {}
    if (shiftId) {
      const { shifts, records } = await windowShifts(tx, employee.id, now, settings)
      shift = openShifts(shifts, records, now, settings).find((s) => s.id === shiftId) ?? null
      if (!shift) throw new ValidationError('Ca này không còn để chấm công, hãy tải lại trang')
    } else if (templateId) {
      const choice = (await listChoices(tx, now, settings)).find((c) => c.id === templateId)
      if (!choice) throw new ValidationError('Ca này chưa tới giờ chấm công hoặc không còn được dùng')
      const choiceDay = todayVN(choice.startsAt)
      await assertPayrollOpen(tx, choiceDay)
      const [leave] = await tx
        .select({ id: hrAttendance.id })
        .from(hrAttendance)
        .where(
          and(
            eq(hrAttendance.employeeId, employee.id),
            eq(hrAttendance.day, choiceDay),
            inArray(hrAttendance.kind, ['paid_leave', 'unpaid_leave']),
          ),
        )
        .limit(1)
      if (leave) throw new ValidationError('Ngày này đã ghi nghỉ phép, không thể tự chọn ca chấm công')
      const overlapping = await tx
        .select()
        .from(hrShifts)
        .where(
          and(
            eq(hrShifts.employeeId, employee.id),
            isNull(hrShifts.deletedAt),
            lt(hrShifts.startsAt, choice.endsAt),
            gt(hrShifts.endsAt, choice.startsAt),
          ),
        )
      const same = overlapping.find((s) => sameTime(s, choice))
      if (same) shift = same
      else {
        await replaceShifts(tx, ctx, overlapping)
        const [created] = await tx
          .insert(hrShifts)
          .values({
            employeeId: employee.id,
            templateId: choice.id,
            startsAt: choice.startsAt,
            endsAt: choice.endsAt,
            note: SELF_PICKED_NOTE,
          })
          .returning()
        await recordAudit(tx, ctx, {
          action: 'create',
          entity: 'hr_shift',
          entityId: created.id,
          summary: `Nhân viên tự chọn ca ${choice.name} khi chấm công`,
          after: created,
        })
        shift = created
      }
    }
    if (!shift) throw new ValidationError('Hãy chọn ca bạn đang làm rồi bấm Vào ca')
    const day = todayVN(shift.startsAt)
    assertWorking(employee, day)
    await assertPayrollOpen(tx, day)
    const [existing] = await tx.select().from(hrAttendance).where(eq(hrAttendance.shiftId, shift.id)).for('update')
    if (existing && (existing.kind !== 'shift' || existing.actualStart || existing.actualEnd))
      throw new ValidationError('Ca này đã có dữ liệu chấm công')
    const values = {
      actualStart: now,
      checkinPlace: place,
      source: CHECKIN_SOURCE,
      updatedAt: now,
    }
    const [row] = existing
      ? await tx.update(hrAttendance).set(values).where(eq(hrAttendance.id, existing.id)).returning()
      : await tx
          .insert(hrAttendance)
          .values({
            employeeId: employee.id,
            shiftId: shift.id,
            day,
            kind: 'shift',
            plannedStart: shift.startsAt,
            plannedEnd: shift.endsAt,
            note: '',
            createdBy: ctx.userId,
            ...values,
          })
          .returning()
    await recordAudit(tx, ctx, {
      action: existing ? 'update' : 'create',
      entity: 'hr_attendance',
      entityId: row.id,
      summary: 'Nhân viên bấm Vào ca',
      before: existing,
      after: row,
    })
    return row
  })
}

/** Bấm Ra ca: ghi giờ ra và vị trí ra, cùng bản ghi đã mở lúc vào. */
export async function clockOut(db: DB, ctx: AccessContext, input: unknown, now: Date = new Date()) {
  return inClockTransaction(db, ctx, now, async (tx, employee, state, settings) => {
    if (state.kind !== 'working') throw new ValidationError('Bạn chưa vào ca nên chưa ra ca được')
    const place = verifyPlace(input, settings)
    if (now.getTime() <= state.since.getTime()) throw new ValidationError('Giờ ra phải sau giờ vào')
    const found = state.shift
      ? (await tx.select().from(hrAttendance).where(eq(hrAttendance.shiftId, state.shift.id)).for('update'))[0]
      : await findOpenUnscheduled(tx, employee.id, now)
    if (!found) throw new NotFoundError()
    const [before] = await tx.select().from(hrAttendance).where(eq(hrAttendance.id, found.id)).for('update')
    await assertPayrollOpen(tx, before.day)
    const [clash] = await tx
      .select({ id: hrAttendance.id })
      .from(hrAttendance)
      .where(
        and(
          eq(hrAttendance.employeeId, employee.id),
          lt(hrAttendance.actualStart, now),
          gt(hrAttendance.actualEnd, state.since),
          ne(hrAttendance.id, before.id),
        ),
      )
      .limit(1)
    if (clash) throw new ValidationError('Giờ làm trùng với bản ghi công khác, hãy báo quản trị viên kiểm tra')
    const [row] = await tx
      .update(hrAttendance)
      .set({ actualEnd: now, checkoutPlace: place, source: CHECKIN_SOURCE, updatedAt: now })
      .where(eq(hrAttendance.id, before.id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_attendance',
      entityId: row.id,
      summary: 'Nhân viên bấm Ra ca',
      before,
      after: row,
    })
    return row
  })
}
