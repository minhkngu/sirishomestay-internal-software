'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { saveDisbursement } from './disbursement'

export async function saveDisbursementAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await saveDisbursement(db, ctx, input)
    revalidatePath('/hr/payments')
    revalidatePath('/hr/payroll')
    revalidatePath('/my-payroll')
  })
}
