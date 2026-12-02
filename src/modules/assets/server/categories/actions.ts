'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { createAssetCategory, deleteAssetCategory, updateAssetCategory } from './service'

const refresh = () => {
  revalidatePath('/settings', 'layout')
  revalidatePath('/assets', 'layout')
  revalidatePath('/purchasing', 'layout')
}

export async function createAssetCategoryAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await createAssetCategory(db, ctx, input)
    refresh()
    return { id: row.id }
  })
}

export async function updateAssetCategoryAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updateAssetCategory(db, ctx, id, input)
    refresh()
    return {}
  })
}

export async function deleteAssetCategoryAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteAssetCategory(db, ctx, id)
    refresh()
    return {}
  })
}
