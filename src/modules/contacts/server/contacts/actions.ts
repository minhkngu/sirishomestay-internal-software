'use server'

import '@/modules/registrations'

import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { archiveContact, createContact, deleteContact, listLinksOfContact, updateContact } from './service'

export async function createContactAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await createContact(db, ctx, input)
    revalidatePath('/contacts')
    return { id: row.id }
  })
}

export async function updateContactAction(id: string, input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const row = await updateContact(db, ctx, id, input)
    revalidatePath('/contacts')
    return { id: row.id }
  })
}

export async function archiveContactAction(id: string, archived: boolean) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await archiveContact(db, ctx, id, archived)
    revalidatePath('/contacts')
    return { id }
  })
}

export async function deleteContactAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await deleteContact(db, ctx, id)
    revalidatePath('/contacts')
    return { id }
  })
}

export async function listContactHistoryAction(id: string) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const items = await listLinksOfContact(db, ctx, id, 20)
    return items.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() }))
  })
}
