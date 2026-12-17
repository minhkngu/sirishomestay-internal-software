'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { addFinanceCashEntry, deleteFinanceCashEntry } from './service'

const refresh = () => revalidatePath('/finance-cash')

export async function addFinanceCashEntryAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await addFinanceCashEntry(db, ctx, input)
    refresh()
    return { id: row.id }
  })
}

export async function deleteFinanceCashEntryAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteFinanceCashEntry(db, ctx, id)
    refresh()
  })
}
