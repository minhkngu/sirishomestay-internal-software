'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import {
  createAsset,
  createExistingAssetsBatch,
  deleteAsset,
  moveAssets,
  replaceAsset,
  setAssetStatus,
  updateAsset,
  type AssetStatus,
  type Location,
} from './service'

const refresh = () => revalidatePath('/assets', 'layout')

export async function createAssetAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const a = await createAsset(db, ctx, input)
    refresh()
    return { id: a.id }
  })
}
export async function createExistingAssetsAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const rows = await createExistingAssetsBatch(db, ctx, input)
    refresh()
    return { count: rows.length, codes: rows.map((r) => r.code) }
  })
}
export async function updateAssetAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updateAsset(db, ctx, id, input)
    refresh()
    return {}
  })
}
export async function moveAssetsAction(ids: string[], to: Location, reason: string, locationNote?: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await moveAssets(db, ctx, ids, to, reason, locationNote)
    refresh()
    return {}
  })
}
export async function setAssetStatusAction(id: string, status: AssetStatus) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await setAssetStatus(db, ctx, id, status)
    refresh()
    return {}
  })
}
export async function deleteAssetAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteAsset(db, ctx, id)
    refresh()
    return {}
  })
}
export async function replaceAssetAction(oldAssetId: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const res = await replaceAsset(db, ctx, oldAssetId, input)
    refresh()
    return { newAssetId: res.newAsset.id }
  })
}
