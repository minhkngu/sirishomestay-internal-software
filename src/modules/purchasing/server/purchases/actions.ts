'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import {
  allocatePurchase,
  createPurchase,
  deletePurchase,
  deletePurchaseSpend,
  getPurchaseDetail,
  receivePurchase,
  setPurchaseContacts,
  spendOnPurchase,
  updatePurchase,
  updatePurchaseSpend,
} from './service'

function refresh() {
  revalidatePath('/purchasing')
  revalidatePath('/assets')
  revalidatePath('/short-term-cash')
}

export async function createPurchaseAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await createPurchase(db, ctx, input)
    refresh()
    return r
  })
}

export async function setPurchaseContactsAction(assetId: string, contactIds: string[]) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await setPurchaseContacts(db, ctx, assetId, contactIds)
    refresh()
    return { assetId }
  })
}

export async function spendOnPurchaseAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await spendOnPurchase(db, ctx, input)
    refresh()
    return { id: r.id }
  })
}

export async function updatePurchaseSpendAction(txId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updatePurchaseSpend(db, ctx, txId, input)
    refresh()
    return { id: txId }
  })
}

export async function deletePurchaseSpendAction(txId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deletePurchaseSpend(db, ctx, txId)
    refresh()
    return { id: txId }
  })
}

export async function receivePurchaseAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await receivePurchase(db, ctx, input)
    refresh()
    return {}
  })
}

export async function allocatePurchaseAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await allocatePurchase(db, ctx, input)
    refresh()
    return {}
  })
}

export async function deletePurchaseAction(assetId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deletePurchase(db, ctx, assetId)
    refresh()
    return { assetId }
  })
}

export async function getPurchaseDetailAction(assetId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getPurchaseDetail(db, ctx, assetId))
}

export async function updatePurchaseAction(assetId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updatePurchase(db, ctx, assetId, input)
    refresh()
    return {}
  })
}
