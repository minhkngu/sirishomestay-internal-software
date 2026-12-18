'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { z } from 'zod'
import { assertCan } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { buildTemplateWorkbook, parseWorkbook } from '@/lib/excel'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { parseInput } from '@/lib/zod-errors'
import {
  ATTENDANCE_IMPORT_COLUMNS,
  MAX_ATTENDANCE_IMPORT_ROWS,
  parseAttendanceRows,
} from '../../domain/attendance-import'
import { notifyLeaveChanged, snapshotLeave } from './leave-notify'
import { attendanceTemplateRows, previewAttendanceImport, runAttendanceImport } from './import'
import {
  deleteAttendance,
  deleteEmploymentTerms,
  deleteHoliday,
  generateHousekeepingShifts,
  saveAttendance,
  saveEmploymentTerms,
  saveHoliday,
  saveMonthlyTimesheet,
} from './service'

export async function saveMonthlyTimesheetAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await saveMonthlyTimesheet(db, ctx, input)
    for (const path of [
      '/hr/timesheet',
      '/my-schedule',
      '/my-attendance',
      '/my-leaves',
      '/my-overtime',
      '/my-payroll',
      '/hr/payroll',
    ])
      revalidatePath(path)
  })
}

export async function saveTermsAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await saveEmploymentTerms(db, ctx, input)
    revalidatePath(`/hr/${result.employeeId}`)
    revalidatePath('/hr/payroll')
    revalidatePath('/hr/leaves')
    return result
  })
}
export async function saveHolidayAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await saveHoliday(db, ctx, input)
    revalidatePath('/settings')
    revalidatePath('/hr/timesheet')
    revalidatePath('/hr/payroll')
    return result
  })
}
export async function saveAttendanceAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const isNew = !(input as { id?: unknown } | null)?.id
    const result = await saveAttendance(db, ctx, input)
    // Chỉ báo khi thêm mới ngày nghỉ; sửa bản ghi cũ không báo.
    if (isNew && (result.kind === 'paid_leave' || result.kind === 'unpaid_leave'))
      runAfterSafe(async () => {
        const leave = await snapshotLeave(db, result.id)
        if (leave) await notifyLeaveChanged(db, ctx, 'created', leave)
      })
    revalidatePath('/hr/timesheet')
    revalidatePath('/hr/overtime')
    revalidatePath('/hr/leaves')
    revalidatePath('/my-schedule')
    revalidatePath('/my-attendance')
    revalidatePath('/my-leaves')
    revalidatePath('/my-overtime')
    revalidatePath('/hr/payroll')
    return result
  })
}
export async function deleteAttendanceAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    // Chụp thông tin trước khi xoá để báo được nội dung ngày nghỉ.
    const leave = await snapshotLeave(db, id).catch(() => null)
    await deleteAttendance(db, ctx, id)
    if (leave) runAfterSafe(() => notifyLeaveChanged(db, ctx, 'deleted', leave))
    for (const path of [
      '/hr/timesheet',
      '/hr/overtime',
      '/hr/leaves',
      '/my-schedule',
      '/my-attendance',
      '/my-leaves',
      '/my-overtime',
      '/my-payroll',
      '/hr/payroll',
    ])
      revalidatePath(path)
  })
}
export async function generateShiftsAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await generateHousekeepingShifts(db, ctx, input)
    revalidatePath('/hr/timesheet')
    revalidatePath('/my-schedule')
    revalidatePath('/hr/payroll')
    return result
  })
}
export async function deleteHolidayAction(day: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteHoliday(db, ctx, day)
    for (const path of ['/settings', '/hr/timesheet', '/hr/payroll']) revalidatePath(path)
  })
}
export async function deleteTermsAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const { employeeId } = await deleteEmploymentTerms(db, ctx, id)
    revalidatePath(`/hr/${employeeId}`)
    revalidatePath('/hr/payroll')
  })
}

const MAX_IMPORT_BYTES = 5 * 1024 * 1024
const importRowsSchema = z
  .array(
    z.object({
      row: z.number().int().min(1),
      employee: z.string().trim().min(1).max(200),
      day: z.iso.date(),
      start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      note: z.string().trim().max(2000).nullable(),
    }),
  )
  .max(MAX_ATTENDANCE_IMPORT_ROWS)

/** Tải file mẫu nhập chấm công của một tháng: dòng 1 là tiêu đề, các dòng sau điền sẵn nhân viên và ngày. */
export async function attendanceImportTemplateAction(month: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    assertCan(ctx, 'hr_attendance')
    const parsed = parseInput(z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }), { month })
    const rows = await attendanceTemplateRows(db, ctx, parsed.month)
    const buf = await buildTemplateWorkbook(
      'Chấm công',
      ATTENDANCE_IMPORT_COLUMNS.map((c) => c.title),
      rows.length ? [] : ATTENDANCE_IMPORT_COLUMNS.map((c) => c.example),
      rows,
    )
    return { base64: Buffer.from(buf).toString('base64'), name: `mau-cham-cong-${parsed.month}.xlsx` }
  })
}

/** Đọc file Excel và kiểm tra thử toàn bộ dòng; chưa ghi gì vào dữ liệu. */
export async function previewAttendanceImportAction(formData: FormData) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    assertCan(ctx, 'hr_attendance')
    const file = formData.get('file')
    if (!(file instanceof File)) throw new ValidationError('Chọn một file .xlsx')
    if (file.size > MAX_IMPORT_BYTES) throw new ValidationError('File quá lớn (tối đa 5MB)')
    if (!file.name.toLowerCase().endsWith('.xlsx')) throw new ValidationError('Chỉ nhận file .xlsx')
    let sheet
    try {
      sheet = (await parseWorkbook(await file.arrayBuffer(), { maxRows: MAX_ATTENDANCE_IMPORT_ROWS })).sheets[0]
    } catch {
      throw new ValidationError('Không đọc được file Excel')
    }
    if (!sheet) throw new ValidationError('File không có trang tính nào')
    if (sheet.rows.length > MAX_ATTENDANCE_IMPORT_ROWS)
      throw new ValidationError(`File có quá ${MAX_ATTENDANCE_IMPORT_ROWS} dòng`)
    const { items, issues } = parseAttendanceRows(sheet.headers, sheet.rows)
    const preview = items.length ? await previewAttendanceImport(db, ctx, items) : []
    return { rows: items, preview, issues }
  })
}

/** Nhập các dòng đã xác nhận; kiểm tra lại từ đầu vì dữ liệu có thể đã đổi từ lúc xem trước. */
export async function runAttendanceImportAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const rows = parseInput(importRowsSchema, input)
    const items = await runAttendanceImport(db, ctx, rows)
    for (const path of ['/hr/timesheet', '/my-schedule', '/my-payroll', '/hr/payroll']) revalidatePath(path)
    return items
  })
}
