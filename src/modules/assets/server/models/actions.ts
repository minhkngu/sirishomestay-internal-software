'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { createAssetModel, deleteAssetModel, getAssetModelUsage, updateAssetModel } from './service'

const refresh = () => {
  revalidatePath('/assets', 'layout')
  revalidatePath('/purchasing', 'layout')
}

export async function createAssetModelAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await createAssetModel(db, ctx, input)
    refresh()
    return { id: row.id }
  })
}

export async function updateAssetModelAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updateAssetModel(db, ctx, id, input)
    refresh()
    return {}
  })
}

export async function getAssetModelUsageAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(() => getAssetModelUsage(db, ctx, id))
}

export async function deleteAssetModelAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteAssetModel(db, ctx, id)
    refresh()
    return {}
  })
}
