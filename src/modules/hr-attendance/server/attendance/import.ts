import { and, asc, eq, gte, isNull, lt, lte, or } from 'drizzle-orm'
import { hrAttendance, hrEmployees, hrShifts } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, type AccessContext } from '@/domain/access'
import { addDays, daysInMonth, formatDateVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { dayBounds, localDateTimeToIso } from '@/domain/hr-schedule'
import { removeDiacritics } from '@/domain/text'
import { MAX_ATTENDANCE_IMPORT_ROWS, type AttendanceImportRow } from '../../domain/attendance-import'
import { saveAttendance } from './service'

export type AttendanceImportItem = {
  row: number
  employee: string
  day: string
  start: string
  end: string
  /** `create` ghi mới, `update` ghi đè giờ thực tế đang có của ca, `error` không nhập được. */
  action: 'create' | 'update' | 'error'
  message?: string
  /** Dòng vẫn nhập được nhưng cần người dùng lưu ý. */
  warning?: string
}

const norm = (value: string) => removeDiacritics(value).toLowerCase().replace(/\s+/g, ' ').trim()
class Rollback extends Error {}

/**
 * Đối chiếu từng dòng với nhân viên và ca đã xếp, rồi ghi bằng đúng service chấm công thủ công
 * (cùng kiểm tra trùng giờ, kỳ lương đã chốt, ngày làm việc). `commit = false` chạy thật rồi hoàn tác để xem trước.
 */
async function processRows(db: DB, ctx: AccessContext, rows: AttendanceImportRow[], commit: boolean) {
  assertCan(ctx, 'hr_attendance')
  if (rows.length === 0) throw new ValidationError('File không có dòng chấm công nào')
  if (rows.length > MAX_ATTENDANCE_IMPORT_ROWS)
    throw new ValidationError(`Tối đa ${MAX_ATTENDANCE_IMPORT_ROWS} dòng mỗi lần nhập`)
  const items: AttendanceImportItem[] = []
  const run = async (tx: DB) => {
    const employees = await tx.select().from(hrEmployees)
    for (const row of rows) {
      const item: AttendanceImportItem = { ...row, action: 'error' }
      items.push(item)
      try {
        const matches = employees.filter((e) => norm(e.fullName) === norm(row.employee))
        if (matches.length === 0) throw new ValidationError(`Không tìm thấy nhân viên "${row.employee}"`)
        if (matches.length > 1) throw new ValidationError(`Có nhiều nhân viên tên "${row.employee}"`)
        const employee = matches[0]
        if (employee.group !== 'customer_service')
          throw new ValidationError('Chỉ nhập công theo ca cho nhân viên chăm sóc khách hàng')
        const [from, to] = dayBounds(row.day)
        const shifts = await tx
          .select()
          .from(hrShifts)
          .where(
            and(
              eq(hrShifts.employeeId, employee.id),
              isNull(hrShifts.deletedAt),
              gte(hrShifts.startsAt, from),
              lt(hrShifts.startsAt, to),
            ),
          )
        if (shifts.length > 1) throw new ValidationError('Ngày có nhiều ca; hãy chấm công từng ca trên màn hình')
        // Giờ ra nhỏ hơn giờ vào nghĩa là ca qua ngày.
        const actualStart = localDateTimeToIso(`${row.day}T${row.start}`)
        const endDay = row.end <= row.start ? addDays(row.day, 1) : row.day
        const actualEnd = localDateTimeToIso(`${endDay}T${row.end}`)
        const shift = shifts[0] ?? null
        const [before] = await tx
          .select()
          .from(hrAttendance)
          .where(
            and(
              eq(hrAttendance.employeeId, employee.id),
              eq(hrAttendance.day, row.day),
              shift ? eq(hrAttendance.shiftId, shift.id) : isNull(hrAttendance.shiftId),
            ),
          )
        if (before && before.kind !== 'shift') throw new ValidationError('Ngày này đã ghi nghỉ; hãy sửa tại Ngày nghỉ')
        await saveAttendance(tx, ctx, {
          id: before?.id,
          employeeId: employee.id,
          day: row.day,
          shiftId: shift?.id ?? null,
          allowNoShift: !shift,
          kind: 'shift',
          actualStart,
          actualEnd,
          unpaidBreaks: before?.unpaidBreaks ?? [],
          note: row.note ?? before?.note ?? '',
        })
        item.action = before ? 'update' : 'create'
        if (!shift) item.warning = 'Chưa có ca trong ngày này; đã ghi giờ vào–ra nhưng chưa tính công, hãy xếp ca'
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error
        item.action = 'error'
        item.message = error.message
      }
    }
    if (!commit) throw new Rollback()
  }
  try {
    await db.transaction((tx) => run(tx as unknown as DB))
  } catch (error) {
    if (!(error instanceof Rollback)) throw error
  }
  return items
}

export async function previewAttendanceImport(db: DB, ctx: AccessContext, rows: AttendanceImportRow[]) {
  return processRows(db, ctx, rows, false)
}

/** Nhập các dòng hợp lệ; dòng lỗi được bỏ qua và trả lại để báo. */
export async function runAttendanceImport(db: DB, ctx: AccessContext, rows: AttendanceImportRow[]) {
  const items = await processRows(db, ctx, rows, true)
  return items
}

/** Dòng điền sẵn của file mẫu: mỗi nhân viên CSKH còn làm việc trong tháng, mỗi ngày một dòng (chưa có giờ). */
export async function attendanceTemplateRows(db: DB, ctx: AccessContext, month: string) {
  assertCan(ctx, 'hr_attendance')
  const last = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`
  const employees = await db
    .select()
    .from(hrEmployees)
    .where(
      and(
        eq(hrEmployees.group, 'customer_service'),
        lte(hrEmployees.startDate, last),
        or(isNull(hrEmployees.endDate), gte(hrEmployees.endDate, `${month}-01`)),
      ),
    )
    .orderBy(asc(hrEmployees.fullName))
  const rows: string[][] = []
  for (const employee of employees) {
    for (let day = 1; day <= daysInMonth(month); day++) {
      rows.push([employee.fullName, formatDateVN(`${month}-${String(day).padStart(2, '0')}`), '', '', ''])
    }
  }
  return rows
}
