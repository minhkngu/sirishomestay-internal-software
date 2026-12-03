'use server'
import '@/modules/registrations'
import { revalidatePath } from 'next/cache'
import { db } from '@/db/client'
import { toActionResult } from '@/lib/action-result'
import { getAccessContext } from '@/modules/platform'
import { saveShiftTemplate } from './service'

export async function saveShiftTemplateAction(input: unknown) {
  const ctx = await getAccessContext()
  return toActionResult(async () => {
    const template = await saveShiftTemplate(db, ctx, input)
    revalidatePath('/settings')
    revalidatePath('/hr/timesheet')
    return template
  })
}
