'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import {
  applyGuestCredit,
  createGuestCredit,
  updateGuestCredit,
  deleteGuestCredit,
  deleteGuestCreditUsage,
} from './guest-credits'
import {
  collectBoxCash,
  createCashCategory,
  createCashTransaction,
  deleteCashTransaction,
  reimburseStaffAdvance,
  reimburseStaffAdvances,
  returnCashChange,
  undoReimburseStaffAdvance,
  undoReturnCashChange,
  updateCashCategory,
  updateCashTransaction,
} from './service'

export async function createCashCategoryAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await createCashCategory(db, ctx, input)
    revalidatePath('/settings')
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function updateCashCategoryAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await updateCashCategory(db, ctx, id, input)
    revalidatePath('/settings')
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function createCashTransactionAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await createCashTransaction(db, ctx, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function updateCashTransactionAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await updateCashTransaction(db, ctx, id, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function reimburseStaffAdvancesAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await reimburseStaffAdvances(db, ctx, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function reimburseStaffAdvanceAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await reimburseStaffAdvance(db, ctx, id, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function undoReimburseStaffAdvanceAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await undoReimburseStaffAdvance(db, ctx, id)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function deleteCashTransactionAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteCashTransaction(db, ctx, id)
    revalidatePath('/short-term-cash')
  })
}

export async function collectBoxCashAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await collectBoxCash(db, ctx, id, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function returnCashChangeAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await returnCashChange(db, ctx, id, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function undoReturnCashChangeAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await undoReturnCashChange(db, ctx, id)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function createGuestCreditAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await createGuestCredit(db, ctx, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function applyGuestCreditAction(creditId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await applyGuestCredit(db, ctx, creditId, input)
    revalidatePath('/short-term-cash')
    return res
  })
}

export async function deleteGuestCreditUsageAction(usageId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteGuestCreditUsage(db, ctx, usageId)
    revalidatePath('/short-term-cash')
  })
}

export async function deleteGuestCreditAction(creditId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteGuestCredit(db, ctx, creditId)
    revalidatePath('/short-term-cash')
  })
}

export async function updateGuestCreditAction(creditId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await updateGuestCredit(db, ctx, creditId, input)
    revalidatePath('/short-term-cash')
    return res
  })
}
