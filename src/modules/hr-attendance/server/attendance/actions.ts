'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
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
    for (const path of ['/hr/timesheet', '/my-schedule', '/my-attendance', '/hr/payroll']) revalidatePath(path)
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
    const result = await saveAttendance(db, ctx, input)
    revalidatePath('/hr/timesheet')
    revalidatePath('/hr/overtime')
    revalidatePath('/hr/leaves')
    revalidatePath('/my-schedule')
    revalidatePath('/my-attendance')
    revalidatePath('/hr/payroll')
    return result
  })
}
export async function deleteAttendanceAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteAttendance(db, ctx, id)
    for (const path of ['/hr/timesheet', '/hr/overtime', '/hr/leaves', '/my-schedule', '/my-attendance', '/hr/payroll'])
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
