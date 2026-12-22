'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { listPurchaseAdvancers } from '@/modules/short-term'
import {
  allocatePurchaseAssets,
  createPurchase,
  deletePurchase,
  deletePurchaseSpend,
  getPurchaseDetail,
  getPurchaseForAsset,
  receivePurchase,
  recordPurchasePayment,
  revertPurchaseReceive,
  setPurchaseContacts,
  spendOnPurchase,
  unallocatePurchaseAssets,
  updatePurchase,
  updatePurchaseSpend,
} from './service'

function refresh() {
  revalidatePath('/purchasing')
  revalidatePath('/assets', 'layout')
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

export async function setPurchaseContactsAction(purchaseId: string, contactIds: string[]) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await setPurchaseContacts(db, ctx, purchaseId, contactIds)
    refresh()
    return { purchaseId }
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

export async function listPurchaseAdvancersAction() {
  const ctx = await getAccessContext()
  return toActionResult(() => listPurchaseAdvancers(db, ctx))
}

export async function recordPurchasePaymentAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await recordPurchasePayment(db, ctx, input)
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

export async function revertPurchaseReceiveAction(purchaseId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await revertPurchaseReceive(db, ctx, purchaseId)
    refresh()
    return {}
  })
}

export async function unallocatePurchaseAssetsAction(purchaseId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await unallocatePurchaseAssets(db, ctx, purchaseId)
    refresh()
    return {}
  })
}

export async function allocatePurchaseAssetsAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await allocatePurchaseAssets(db, ctx, input)
    refresh()
    return {}
  })
}

export async function deletePurchaseAction(purchaseId: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deletePurchase(db, ctx, purchaseId)
    refresh()
    return { purchaseId }
  })
}

export async function getPurchaseDetailAction(purchaseId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getPurchaseDetail(db, ctx, purchaseId))
}

export async function getPurchaseForAssetAction(assetId: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getPurchaseForAsset(db, ctx, assetId))
}

export async function updatePurchaseAction(purchaseId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updatePurchase(db, ctx, purchaseId, input)
    refresh()
    return {}
  })
}
