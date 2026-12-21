'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { notifySchedulePublished } from './notice'
import { deleteShift, listAttendanceMonthShifts, moveShift, saveShift } from './service'

/** Ca của một tháng khác tháng đang xem, cho biểu mẫu chọn ngày bất kỳ. */
export async function attendanceMonthShiftsAction(month: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => listAttendanceMonthShifts(db, ctx, month))
}

export async function moveShiftAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await moveShift(db, ctx, input)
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
    return result
  })
}

export async function saveShiftAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await saveShift(db, ctx, input)
    revalidatePath('/hr/timesheet')
    revalidatePath('/my-schedule')
    revalidatePath('/hr/payroll')
    return result
  })
}
export async function deleteShiftAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteShift(db, ctx, id)
    revalidatePath('/hr/timesheet')
    revalidatePath('/my-schedule')
    revalidatePath('/hr/payroll')
    return { id }
  })
}

/** Nút Báo lịch: báo vào nhóm Telegram đã cấu hình rằng lịch làm việc của tháng đã xếp xong. */
export async function notifySchedulePublishedAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(() => notifySchedulePublished(db, ctx, input))
}
