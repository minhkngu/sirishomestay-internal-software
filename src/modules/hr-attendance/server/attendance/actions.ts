'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import {
  deleteAttendance,
  generateHousekeepingShifts,
  saveAttendance,
  saveEmploymentTerms,
  saveHoliday,
} from './service'

export async function saveTermsAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await saveEmploymentTerms(db, ctx, input)
    revalidatePath(`/hr/${result.employeeId}`)
    revalidatePath('/hr/payroll')
    return result
  })
}
export async function saveHolidayAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await saveHoliday(db, ctx, input)
    revalidatePath('/settings')
    revalidatePath('/hr/attendance')
    revalidatePath('/hr/payroll')
    return result
  })
}
export async function saveAttendanceAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await saveAttendance(db, ctx, input)
    revalidatePath('/hr/attendance')
    revalidatePath('/hr/schedule')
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
    for (const path of ['/hr/attendance', '/hr/schedule', '/my-schedule', '/my-attendance', '/hr/payroll'])
      revalidatePath(path)
  })
}
export async function generateShiftsAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await generateHousekeepingShifts(db, ctx, input)
    revalidatePath('/hr/schedule')
    revalidatePath('/my-schedule')
    revalidatePath('/hr/attendance')
    revalidatePath('/hr/payroll')
    return result
  })
}
