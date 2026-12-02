'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { deleteShift, saveShift } from './service'

export async function saveShiftAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await saveShift(db, ctx, input)
    revalidatePath('/hr/schedule')
    revalidatePath('/my-schedule')
    revalidatePath('/hr/attendance')
    revalidatePath('/hr/payroll')
    return result
  })
}
export async function deleteShiftAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteShift(db, ctx, id)
    revalidatePath('/hr/schedule')
    revalidatePath('/my-schedule')
    revalidatePath('/hr/attendance')
    revalidatePath('/hr/payroll')
    return { id }
  })
}
