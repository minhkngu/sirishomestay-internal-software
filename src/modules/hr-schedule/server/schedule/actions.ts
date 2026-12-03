'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { deleteShift, moveShift, saveShift } from './service'

export async function moveShiftAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await moveShift(db, ctx, input)
    for (const path of ['/hr/timesheet', '/my-schedule', '/my-attendance', '/hr/payroll']) revalidatePath(path)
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
