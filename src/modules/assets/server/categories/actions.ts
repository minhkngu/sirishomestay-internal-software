'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { createAssetCategory, deleteAssetCategory, ensureCategoryByName, updateAssetCategory } from './service'
import { can, ForbiddenError } from '@/domain/access'
import type { AssetGroup } from '@/domain/asset-labels'

const refresh = () => {
  revalidatePath('/settings', 'layout')
  revalidatePath('/catalog', 'layout')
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

export async function quickCreateAssetCategoryAction(name: string, group: AssetGroup = 'asset') {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    if (!can(ctx, 'assets') && !can(ctx, 'catalog') && !can(ctx, 'purchasing')) throw new ForbiddenError()
    const row = await db.transaction((tx) => ensureCategoryByName(tx as unknown as typeof db, ctx, name, group))
    refresh()
    return { id: row.id, name: row.name }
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
