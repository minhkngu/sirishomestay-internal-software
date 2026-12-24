'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { removePayment, updatePayment, type PaymentRemoval } from '@/modules/leasing'

const refresh = () => revalidatePath('/cashbook')
export async function deletePaymentAction(id: string, removal?: PaymentRemoval) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await removePayment(db, ctx, id, removal)
    refresh()
    revalidatePath('/invoices', 'layout')
    return {}
  })
}
export async function updatePaymentAction(
  id: string,
  input: { paidOn: string; amount: number; method: 'cash' | 'transfer' | 'other'; note?: string },
) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updatePayment(db, ctx, id, input)
    refresh()
    revalidatePath('/invoices', 'layout')
    return {}
  })
}
