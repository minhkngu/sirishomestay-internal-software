'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { finalizePayroll, reopenPayroll } from './service'

export async function finalizePayrollAction(month: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const result = await finalizePayroll(db, ctx, month)
    revalidatePath('/hr/payroll')
    revalidatePath('/hr/leaves')
    revalidatePath('/my-payroll')
    return { month: result.month, version: result.version }
  })
}
export async function reopenPayrollAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await reopenPayroll(db, ctx, input)
    revalidatePath('/hr/payroll')
    revalidatePath('/hr/leaves')
    revalidatePath('/my-payroll')
    return null
  })
}
