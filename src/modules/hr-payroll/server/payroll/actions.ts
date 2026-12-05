'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { saveDisbursement } from './disbursement'

export async function finalizePayrollAction(month: string) {
  void month
  return { ok: false as const, error: 'Không còn sử dụng thao tác chốt kỳ lương' }
}
export async function reopenPayrollAction(input: unknown) {
  void input
  return { ok: false as const, error: 'Không còn sử dụng thao tác mở lại kỳ lương' }
}

export async function saveDisbursementAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await saveDisbursement(db, ctx, input)
    revalidatePath('/hr/payments')
    revalidatePath('/hr/payroll')
    revalidatePath('/my-payroll')
  })
}
