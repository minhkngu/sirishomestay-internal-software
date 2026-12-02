'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult, type ActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { createRole, deleteRole, updateRole } from './service'

export async function createRoleAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const r = await createRole(db, ctx, input)
    revalidatePath('/users')
    return r
  })
}

export async function updateRoleAction(id: string, input: unknown): Promise<ActionResult> {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await updateRole(db, ctx, id, input)
    revalidatePath('/users')
  })
}

export async function deleteRoleAction(id: string): Promise<ActionResult> {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteRole(db, ctx, id)
    revalidatePath('/users')
  })
}
