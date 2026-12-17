'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { formatExpenseAlertMessage } from '@/lib/telegram/notifications'
import { runAfterSafe } from '@/lib/telegram/run-after'
import { listFacilities } from '@/modules/facilities'
import { dispatchTelegramEvent, getAccessContext } from '@/modules/platform'
import type { ExpenseInput } from './schemas'
import { removePayment, updatePayment, type PaymentRemoval } from '@/modules/leasing'
import { addExpense, deleteExpense, updateExpense } from './service'

const refresh = () => revalidatePath('/cashbook')
export async function addExpenseAction(input: ExpenseInput) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await addExpense(db, ctx, input)
    refresh()
    runAfterSafe(async () => {
      const facilities = await listFacilities(db, ctx)
      const facilityName = facilities.find((f) => f.id === row.facilityId)?.name ?? null
      const msg = formatExpenseAlertMessage({
        facilityName,
        category: row.category,
        amount: row.amount,
        spentOn: row.date,
        actorName: ctx.fullName || ctx.email,
        note: row.note,
      })
      await dispatchTelegramEvent(db, {
        eventType: 'cashbook_expense',
        facilityId: row.facilityId,
        text: msg.text,
        variables: msg.variables,
      })
    })
    return { id: row.id }
  })
}
export async function updateExpenseAction(id: string, input: ExpenseInput) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updateExpense(db, ctx, id, input)
    refresh()
    return {}
  })
}
export async function deleteExpenseAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteExpense(db, ctx, id)
    refresh()
    return {}
  })
}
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
