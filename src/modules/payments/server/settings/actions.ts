'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { saveApprovalSettings } from './service'

export async function saveApprovalSettingsAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    await saveApprovalSettings(db, ctx, input)
    revalidatePath('/settings')
    revalidatePath('/users')
    revalidatePath('/payments')
  })
}
